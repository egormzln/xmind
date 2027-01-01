import './flashcards';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import type {Component, Vault} from 'obsidian';
import {moved} from '../src/domain/paths';
import {linkedTasks, move, taskFor} from '../src/domain/tasks';
import {addTopic, removeTopic, subpath, treeRows} from '../src/domain/topics';
import {boardFormat} from '../src/storage/board';
import {decode, load, tryLoad} from '../src/storage/document';
import {observeVault} from '../src/storage/events';
import {mapFormat, parseSource} from '../src/storage/map';
import {createNote, noteName} from '../src/storage/notes';
import {createProject, projects, listFiles, emptyMap, emptyBoard} from '../src/storage/projects';
import {renameReferences} from '../src/storage/rename';
import {memoryVault} from './vault';

const root = 'Study/xmind';
const project = root + '/ML';
const mapPath = project + '/Learning Map.md';
const boardPath = project + '/Board.md';

void test('create, discover and reopen nested project without overwriting', async () => {
	const {files, vault} = memoryVault();
	assert.equal(await createProject(vault, root, 'ML'), project);
	assert.deepEqual(projects(vault, root), [project]);
	assert.deepEqual(listFiles(vault, project, 'Notes'), []);
	assert.deepEqual(listFiles(vault, project, 'Flashcards'), []);
	assert.deepEqual(listFiles(vault, project, 'Materials'), []);
	assert.equal(files.get(mapPath), emptyMap);
	assert.equal(files.get(boardPath), emptyBoard);
	await assert.rejects(createProject(vault, root, 'ML'));
	await assert.rejects(createProject(vault, '../outside', 'ML'));
	await assert.rejects(createProject(vault, root, 'A/B'));
	files.delete(mapPath);
	assert.deepEqual(projects(vault, root), [project]);
});

const example = emptyMap.replace('<!-- /learning-map -->', [
	'- ML ^ml',
	'  - @Brief Materials/file.md | #Theory',
	'  - Model ^m1',
	'    - @Detailed Materials/a.pdf | p. 3-5',
	'    - @Mention Materials/b.md | 00:23-03:50',
	'    - Loss ^l',
	'  - Model ^m2',
	'<!-- /learning-map -->',
].join('\n'));

void test('round-trip map with duplicate labels, references and private text', () => {
	for (const sep of ['\n', '\r\n']) {
		const raw = ('---\ntags: [a]\n---\n' + example + 'My own words').replaceAll('\n', sep);
		const {items, encode} = decode(mapFormat, raw);
		assert.equal(encode(items), raw);
		assert.deepEqual(items.map(t => t.level), [0, 1, 2, 1]);
		assert.equal(items[1]?.sources.length, 2);
		assert.equal(subpath(items[1].sources[0]!.position), '#page=3');
		assert.equal(subpath(items[0]!.sources[0]!.position), '#Theory');
		assert.equal(subpath(items[1].sources[1]!.position), '');
		assert.equal(encode(decode(mapFormat, encode(items)).items), raw);
	}
});

void test('arbitrary depth, filtered ancestors, collapse, insertion and safe removal', () => {
	const {items, encode} = decode(mapFormat, emptyMap);
	for (let i = 0; i < 500; i++) {
		addTopic(items, {id: String(i), title: 'Node ' + i, sources: []}, i ? String(i - 1) : undefined);
	}
	assert.deepEqual(decode(mapFormat, encode(items)).items, items);
	const collapsed = new Set(['0']);
	assert.equal(treeRows(items, '', collapsed).length, 1);
	assert.equal(treeRows(items, '499', collapsed).length, 500);
	assert.equal(treeRows(items, '', collapsed)[0]?.count, 499);
	assert.throws(() => removeTopic(items, items[0]!, collapsed));
	removeTopic(items, items[0]!, new Set());
	assert.equal(items[0]?.level, 0);
	assert.equal(items[498]?.level, 498);
});

void test('reject malformed data, duplicate IDs and path traversal', () => {
	for (const raw of ['', example.replace('^m2', '^m1'), example.replace('- ML', '  - ML'),
		example.replace('  - Model', '   - Model'), example + emptyMap, example.replace('^l', 'bad')]) {
		assert.throws(() => decode(mapFormat, raw));
	}
	assert.throws(() => parseSource('@Brief ../a'));
	assert.throws(() => parseSource('@Brief a.pdf | p. 0'));
});

void test('reload external edits and reject stale form or missing documents', async () => {
	const {vault, files} = memoryVault();
	await createProject(vault, root, 'ML');
	const snapshot = await load(vault, mapPath, mapFormat);
	files.set(mapPath, example);
	await assert.rejects(snapshot.edit(items => { items.length = 0; }));
	assert.equal(files.get(mapPath), example);
	const fresh = await load(vault, mapPath, mapFormat);
	assert.equal(fresh.items.length, 4);
	await fresh.edit(items => addTopic(items, {id: 'new', title: 'Extra', sources: []}, 'm1'));
	assert.deepEqual((await load(vault, mapPath, mapFormat)).items.map(t => t.id), ['ml', 'm1', 'l', 'new', 'm2']);
	files.delete(mapPath);
	await assert.rejects(load(vault, mapPath, mapFormat));
	files.set(mapPath, 'corrupt');
	await assert.rejects(load(vault, mapPath, mapFormat));
	assert.equal(files.get(mapPath), 'corrupt');
});

const boardSample = emptyBoard
	.replace('## Backlog', '## Backlog\n- First ^a\n  - topic: m1\n  - note: Notes/A.md\n- Second ^b')
	.replace('## Done', '## Done\n- Previous ^c');

void test('board round-trip, reorder within and across columns, derive map status', () => {
	const raw = 'User intro\n' + boardSample + 'User footer';
	const {items, encode} = decode(boardFormat, raw);
	assert.equal(encode(items), raw);
	move(items, 'b', 'Backlog', 'a');
	assert.deepEqual(items.map(t => t.id), ['b', 'a', 'c']);
	move(items, 'a', 'Done', 'c');
	assert.equal(linkedTasks(items).get('m1')?.status, 'Done');
	assert.equal(linkedTasks(items).get('m1')?.note, 'Notes/A.md');
	move(items, 'a', 'Review');
	assert.deepEqual(decode(boardFormat, encode(items)).items.map(t => t.status), ['Backlog', 'Review', 'Done']);
	assert.ok(encode(items).endsWith('User footer'));
});

void test('prevent duplicate links and invalid board syntax', () => {
	const {items, encode} = decode(boardFormat, boardSample);
	const topic = decode(mapFormat, example).items[1]!;
	assert.throws(() => encode([...items, taskFor(topic, 'second')]));
	for (const invalid of [boardSample.replace('## Done', ''), boardSample.replace('^b', '^c'),
		boardSample.replace('Notes/', '../'), boardSample.replace('topic:', 'unknown:')]) {
		assert.throws(() => decode(boardFormat, invalid));
	}
});

void test('persist links over restart and incremental topic update', async () => {
	const {files, vault} = memoryVault();
	await createProject(vault, root, 'ML');
	files.set(mapPath, example);
	const map = await load(vault, mapPath, mapFormat);
	const board = await load(vault, boardPath, boardFormat);
	await board.edit(tasks => {
		tasks.push(taskFor(map.items[1]!, 'task'));
		move(tasks, 'task', 'Learning');
	});
	await map.edit(items => {
		items[1]!.title = 'Model updated';
		items[1]!.sources.push(parseSource('@Brief Materials/new.pdf'));
	});
	const reopened = memoryVault();
	for (const [path, data] of files) reopened.files.set(path, data);
	const topic = (await load(reopened.vault, mapPath, mapFormat)).items[1]!;
	assert.equal(topic.sources.length, 3);
	assert.equal(linkedTasks((await load(reopened.vault, boardPath, boardFormat)).items).get(topic.id)?.status, 'Learning');
	assert.ok(!files.get(mapPath)!.includes('## Learning'));
});

void test('create notes safely, enumerate subfolders, leave originals untouched', async () => {
	const {vault, files} = memoryVault();
	await createProject(vault, root, 'ML');
	await vault.createFolder(project + '/Materials/Part 1');
	files.set(project + '/Materials/Part 1/book.pdf', 'PDF');
	assert.deepEqual(listFiles(vault, project, 'Materials'), ['Materials/Part 1/book.pdf']);
	assert.equal(noteName('A: B / C?'), 'A B C');
	const path = await createNote(vault, project, 'A', 'Model', ['[[book.pdf#page=2]]']);
	assert.equal(path, 'Notes/A.md');
	const text = files.get(project + '/' + path);
	assert.equal(text, '# Model\n\n## Materials\n\n- [[book.pdf#page=2]]\n\n## Theory\n\n## Practice\n\n## Questions\n');
	await assert.rejects(createNote(vault, project, 'A.md', 'Overwritten', []));
	await assert.rejects(createNote(vault, project, '../Materials/book', 'Bad', []));
	assert.equal(files.get(project + '/' + path), text);
	assert.equal(files.get(project + '/Materials/Part 1/book.pdf'), 'PDF');
});

void test('rename file or folder only at matching path boundaries', async () => {
	const {vault, files} = memoryVault();
	await createProject(vault, root, 'ML');
	files.set(mapPath, example + 'Materials/a.pdf');
	files.set(boardPath, boardSample);
	await renameReferences(vault, root, project + '/Materials/a.pdf', project + '/Materials/chapter.pdf');
	assert.equal(files.get(mapPath), example.replace('Materials/a.pdf', 'Materials/chapter.pdf') + 'Materials/a.pdf');
	await renameReferences(vault, root, project + '/Notes', project + '/Notes2');
	assert.equal(files.get(boardPath), boardSample.replace('Notes/', 'Notes2/'));
	assert.equal(moved('Notes2/a', 'Notes', 'New'), 'Notes2/a');
	assert.equal(moved(project, root, 'New'), 'New/ML');
	await renameReferences(vault, root, project + '/Notes2', root + '/Other/Notes');
	assert.equal(files.get(boardPath), boardSample.replace('Notes/', 'Notes2/'));
});

void test('fault in one document leaves the other usable', async () => {
	const {vault, files} = memoryVault();
	await createProject(vault, root, 'ML');
	files.set(boardPath, 'unrecognized');
	assert.ok(await tryLoad(vault, boardPath, boardFormat) instanceof Error);
	assert.ok(!((await tryLoad(vault, mapPath, mapFormat)) instanceof Error));
	assert.equal(files.get(boardPath), 'unrecognized');
});

void test('skill examples are valid and incremental edits preserve the task link', () => {
	const skill = readFileSync('SKILL.md', 'utf8');
	const [before, after, board] = [...skill.matchAll(/```markdown\n([\s\S]*?)```/g)].map(match => match[1]!);
	const original = decode(mapFormat, before!).items;
	const result = decode(mapFormat, after!);
	const tasks = decode(boardFormat, board!);
	assert.equal(result.encode(result.items), after);
	assert.equal(tasks.encode(tasks.items), board);
	assert.deepEqual(result.items[1]?.sources[0], original[1]?.sources[0]);
	assert.equal(original[1]?.id, result.items[1]?.id);
	assert.equal(linkedTasks(tasks.items).get(result.items[1]!.id)?.status, 'Learning');
});

void test('vault events refresh the project, filter out unrelated changes and track renames', () => {
	type Handler = (file: {path: string; name: string}, old?: string) => void;
	const listeners = new Map<string, Handler>();
	const vault = {on: (name: string, handler: Handler) => {
		listeners.set(name, handler);
		return name;
	}} as unknown as Vault;
	const registered: string[] = [];
	const owner = {registerEvent: (name: string) => registered.push(name)} as unknown as Component;
	let refreshes = 0;
	let rename = '';
	observeVault(owner, vault, () => root, () => refreshes++, (a, b) => { rename = a + ' -> ' + b; });
	assert.equal(registered.length, 4);
	function emit(name: string, path: string, old?: string) {
		listeners.get(name)!({path, name: path.split('/').pop()!}, old);
	}
	emit('modify', root + '2/ML/Board.md');
	emit('modify', project + '/Notes/A.md');
	assert.equal(refreshes, 0);
	emit('modify', mapPath);
	emit('modify', boardPath);
	emit('modify', project + '/Flashcards/Q.md');
	emit('create', project + '/Materials/Lecture.pdf');
	emit('delete', boardPath);
	emit('rename', project + '/Notes/B.md', project + '/Notes/A.md');
	assert.equal(refreshes, 6);
	assert.equal(rename, project + '/Notes/A.md -> ' + project + '/Notes/B.md');
});
