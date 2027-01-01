import type {GraphTopic} from '../domain/graph';
import type {TopicFile} from './topic-file';

export function topicTree(files: TopicFile[]) {
	const paths = new Map<string, string>();
	const names = new Map<string, string>();
	const ids = new Set<string>();
	const key = (value: string) => value.replace(/\.md$/i, '').normalize().toLowerCase();
	for (const file of files) {
		if (ids.has(file.id)) throw new Error('Повторяется ID темы ' + file.id);
		ids.add(file.id);
		const path = key(file.path);
		paths.set(path, file.id);
		const name = path.split('/').pop()!;
		names.set(name, names.has(name) ? '' : file.id);
	}
	function resolve(link: string) {
		const path = key(link);
		return paths.get(path) || names.get(path.split('/').pop()!);
	}
	const groups = new Map<string, TopicFile[]>();
	for (const file of files) {
		const parent = file.parent ? resolve(file.parent) : '';
		if (parent === undefined) throw new Error('Не найден родитель темы «' + file.title + '».');
		if (!groups.has(parent)) groups.set(parent, []);
		groups.get(parent)!.push(file);
	}
	for (const group of groups.values()) group.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
	const items: GraphTopic[] = [];
	const stack = (groups.get('') ?? []).map(file => ({file, level: 0})).reverse();
	while (stack.length) {
		const {file, level} = stack.pop()!;
		const {id, title, sources, path} = file;
		const related = file.links.map(resolve).filter((value): value is string => Boolean(value));
		items.push({id, title, level, sources, path, related});
		const children = groups.get(id) ?? [];
		for (let i = children.length - 1; i >= 0; i--) stack.push({file: children[i]!, level: level + 1});
	}
	if (items.length !== files.length) throw new Error('Цикл в родительских ссылках Topics. Проверьте поле «Родитель».');
	return items;
}
