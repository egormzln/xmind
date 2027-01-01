import type {App, Vault} from 'obsidian';
import {GraphTopic, parentsOf} from '../domain/graph';
import type {Snapshot} from './document';
import {tryLoad} from './document';
import {mapFormat} from './map';
import {listFiles, MAP} from './projects';
import {newTopicFile, parseTopicFile, reviseTopic, TopicFile, topicName, wiki} from './topic-file';
import {topicTree} from './topic-tree';

export async function readTopics(vault: Vault, project: string) {
	const paths = listFiles(vault, project, 'Topics');
	const files: TopicFile[] = [];
	for (let i = 0; i < paths.length; i += 16) {
		const batch = await Promise.all(paths.slice(i, i + 16).map(async relative => {
			const path = project + '/' + relative;
			const file = vault.getFileByPath(path);
			if (!file) throw new Error('Не найден ' + path);
			const raw = await vault.cachedRead(file);
			return parseTopicFile(project, path, raw);
		}));
		files.push(...batch);
	}
	return files;
}

export async function saveTopic(vault: Vault, file: TopicFile, text: string) {
	if (text === file.raw) return;
	const target = vault.getFileByPath(file.path);
	if (!target) throw new Error('Не найден ' + file.path);
	await vault.process(target, current => {
		if (current !== file.raw || target.path !== file.path) throw new Error('Тема уже изменена. Откройте её заново.');
		return text;
	});
}

export async function loadMap(app: App, project: string): Promise<Snapshot<GraphTopic> | Error> {
	const {vault} = app;
	if (!vault.getFolderByPath(project + '/Topics')) return tryLoad(vault, project + '/' + MAP, mapFormat);
	try {
		const files = await readTopics(vault, project);
		const byId = new Map(files.map(file => [file.id, file]));
		const items = topicTree(files);
		const parents = parentsOf(items);
		return {items, async edit(change) {
			const next = items.map(topic => ({...topic, sources: topic.sources.map(s => ({...s}))}));
			change(next);
			const newParents = parentsOf(next);
			const removed = items.find(t => !next.some(item => item.id === t.id));
			if (removed && items.some(t => t.related?.includes(removed.id))) {
				throw new Error('Сначала удалите ссылки на тему в разделе «Связи» других тем.');
			}
			for (const topic of next) {
				const file = byId.get(topic.id);
				const parent = byId.get(newParents.get(topic.id) ?? '');
				const link = parent ? wiki(parent.path, parent.title) : wiki(project + '/' + MAP, project.split('/').pop()!);
				if (!file) {
					const folder = parent ? parent.path.slice(0, parent.path.lastIndexOf('/')) : project + '/Topics';
					const base = folder + '/' + topicName(topic.title);
					const path = vault.getAbstractFileByPath(base + '.md') ? base + ' (' + topic.id + ').md' : base + '.md';
					const order = files.reduce((max, f) => Math.max(max, f.order), 0) + 10;
					await vault.create(path, newTopicFile(project, topic, order, link));
				} else {
					const moved = parents.get(topic.id) !== newParents.get(topic.id);
					await saveTopic(vault, file, reviseTopic(file, project, topic, moved ? link : undefined));
				}
			}
			if (removed) {
				const file = byId.get(removed.id)!;
				const target = vault.getFileByPath(file.path);
				if (!target || await vault.read(target) !== file.raw) throw new Error('Тема уже изменена. Повторите действие.');
				await app.fileManager.trashFile(target);
			}
		}};
	} catch (error) {
		return error instanceof Error ? error : new Error(String(error));
	}
}
