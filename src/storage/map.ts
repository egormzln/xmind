import {checkedPath} from '../domain/paths';
import {Source, Topic, depths} from '../domain/topics';
import type {Format} from './document';

export function sourceLine(source: Source) {
	return '@' + source.depth + ' ' + source.path + (source.position ? ' | ' + source.position : '');
}

export function parseSource(line: string): Source {
	const [head, position = '', extra] = line.split(' | ');
	const depth = depths.find(d => head?.startsWith('@' + d + ' '));
	if (!depth || !head || extra !== undefined || line.endsWith(' | ')) {
		throw new Error('Проверьте источник «' + line + '».');
	}
	const path = checkedPath(head.slice(depth.length + 2));
	const time = /^(?:\d+:)?\d+:[0-5]\d(?:[-–](?:\d+:)?\d+:[0-5]\d)?$/;
	if (position && !/^#\S.*$/.test(position) && !/^p\. [1-9]\d*(?:[-–][1-9]\d*)?$/.test(position) && !time.test(position)) {
		throw new Error('Укажите страницу, таймкод или заголовок с #.');
	}
	return {depth, path, position};
}

export const mapFormat: Format<Topic> = {
	key: 'map',
	parse(lines) {
		const topics: Topic[] = [];
		for (const line of lines) {
			const bullet = /^( *)- (.+)$/.exec(line);
			if (!bullet) throw new Error('Ожидается пункт списка «' + line + '».');
			const level = bullet[1]!.length / 2;
			const value = bullet[2]!;
			const last = topics[topics.length - 1];
			if (!Number.isInteger(level) || level > (last ? last.level + 1 : 0)) {
				throw new Error('Проверьте отступ «' + line + '».');
			}
			if (/^@(Detailed|Brief|Mention) /.test(value)) {
				if (!last || level !== last.level + 1) throw new Error('Источник должен идти сразу под темой.');
				last.sources.push(parseSource(value));
				continue;
			}
			const match = /^(.+) \^([a-zA-Z0-9-]+)$/.exec(value);
			if (!match || !match[1]!.trim()) throw new Error('Проверьте название и ID «' + line + '».');
			topics.push({title: match[1]!, id: match[2]!, level, sources: []});
		}
		return topics;
	},
	print(items) {
		return items.flatMap(topic => {
			if (/^@(Detailed|Brief|Mention) /.test(topic.title)) throw new Error('Это начало строки зарезервировано для источника.');
			const indent = '  '.repeat(topic.level);
			return [indent + '- ' + topic.title + ' ^' + topic.id,
				...topic.sources.map(source => indent + '  - ' + sourceLine(source))];
		});
	},
};
