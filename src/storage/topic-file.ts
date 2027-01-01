import type {GraphTopic} from '../domain/graph';
import {Source, subpath, titleOf} from '../domain/topics';
import {sourceLine, parseSource} from './map';
import {noteName} from './notes';

export interface TopicFile {
	id: string;
	title: string;
	order: number;
	path: string;
	parent: string;
	links: string[];
	sources: Source[];
	raw: string;
}

export function topicName(title: string) {
	const name = noteName(title.replaceAll('/', '∕'));
	return Array.from(name).slice(0, 100).join('').replace(/[. ]+$/, '');
}

export function wiki(path: string, label: string) {
	return '[[' + path.replace(/\.md$/, '') + '|' + label.replace(/[[\]|]/g, ' ') + ']]';
}

function material(project: string, source: Source) {
	if (!/\.(pdf|md)$/i.test(source.path) || /[[\]#]/.test(source.path)) return sourceLine(source);
	const path = project + '/' + source.path.replace(/\.md$/, '') + subpath(source.position);
	return sourceLine({...source, path: wiki(path, source.path)});
}

function readMaterial(line: string, project: string) {
	return parseSource(line.replace(/\[\[([^|#\]]+)(?:#[^|\]]*)?(?:\|[^\]]*)?\]\]/, (_, path: string) => {
		const relative = path.startsWith(project + '/') ? path.slice(project.length + 1) : path;
		return /\.[^/]+$/.test(relative) ? relative : relative + '.md';
	}));
}

export function newTopicFile(project: string, topic: GraphTopic, order: number, parent = '', links: string[] = []) {
	return [
		'---', 'topic: ' + topic.id, 'order: ' + order, '---', '', '# ' + topic.title, '',
		'Родитель: ' + (parent || wiki(project + '/Learning Map', project.split('/').pop()!)), '',
		'## Связи', ...links.map(link => '- ' + link), '',
		'## Материалы', ...topic.sources.map(s => '- ' + material(project, s)), '',
	].join('\n');
}

const parentLine = /^Родитель:[ \t]*(.*)$/m;
const sourceRow = /^- @(?:Detailed|Brief|Mention) /;
const wikiTarget = /\[\[([^#|\]]+)(?:[^\]]*)\]\]/g;

export function parseTopicFile(project: string, path: string, raw: string): TopicFile {
	const meta = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw)?.[1] ?? '';
	const id = /^topic: *([a-zA-Z0-9-]+) *$/m.exec(meta)?.[1];
	const order = Number(/^order: *(\d+) *$/m.exec(meta)?.[1] ?? 0);
	const title = /^# (.+)$/m.exec(raw)?.[1];
	const parent = parentLine.exec(raw)?.[1]?.trim() ?? '';
	const target = Array.from(parent.matchAll(wikiTarget))[0]?.[1] ?? '';
	if (!id || !title || (parent && !target)) throw new Error('Проверьте ID, название и родителя в ' + path);
	const links: string[] = [];
	const sources: Source[] = [];
	let section = '';
	for (const line of raw.split(/\r?\n/)) {
		if (line.startsWith('## ')) section = line.trim();
		else if (section === '## Связи') {
			for (const match of line.matchAll(wikiTarget)) links.push(match[1]!);
		} else if (section === '## Материалы' && line.startsWith('- @')) {
			sources.push(readMaterial(line.slice(2), project));
		}
	}
	return {id, order, path, title: titleOf(title), raw, links, sources,
		parent: /(^|\/)Learning Map(\.md)?$/.test(target) && !target.includes('/Topics/') ? '' : target};
}

export function reviseTopic(file: TopicFile, project: string, topic: GraphTopic, parent?: string) {
	const newline = file.raw.includes('\r\n') ? '\r\n' : '\n';
	let raw = file.raw;
	if (file.title !== topic.title) raw = raw.replace(/^# .+$/m, () => '# ' + topic.title);
	if (parent !== undefined) raw = raw.replace(parentLine, () => 'Родитель: ' + parent);
	if (JSON.stringify(topic.sources) === JSON.stringify(file.sources)) return raw;
	const lines = raw.split(newline);
	let start = lines.findIndex(line => line.trim() === '## Материалы');
	if (start === -1) start = lines.push('', '## Материалы') - 1;
	for (let i = start + 1; i < lines.length && !lines[i]!.startsWith('## ');) {
		if (sourceRow.test(lines[i]!)) lines.splice(i, 1);
		else i++;
	}
	lines.splice(start + 1, 0, ...topic.sources.map(s => '- ' + material(project, s)));
	return lines.join(newline);
}
