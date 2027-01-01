import {checkedPath} from '../domain/paths';
import {linkedTasks, statuses, Task} from '../domain/tasks';
import type {Format} from './document';

export const boardFormat: Format<Task> = {
	key: 'board',
	parse(lines) {
		const tasks: Task[] = [];
		let column = -1;
		let task: Task | undefined;
		for (const line of lines) {
			if (line.startsWith('## ') && line.slice(3) === statuses[column + 1]) {
				column++;
				task = undefined;
				continue;
			}
			const status = statuses[column];
			const row = /^- (.+) \^([a-zA-Z0-9-]+)$/.exec(line);
			const topic = /^ {2}- topic: ([a-zA-Z0-9-]+)$/.exec(line);
			const note = /^ {2}- note: (.+\.md)$/.exec(line);
			if (row && status && row[1]!.trim()) {
				task = {title: row[1]!, id: row[2]!, status};
				tasks.push(task);
			} else if (task && topic && !task.topic && !task.note) {
				task.topic = topic[1];
			} else if (task && note && !task.note) {
				task.note = checkedPath(note[1]!);
			} else throw new Error('Проверьте строку доски «' + line + '».');
		}
		if (column !== statuses.length - 1) throw new Error('На доске должны быть все четыре колонки.');
		linkedTasks(tasks);
		return tasks;
	},
	print(tasks) {
		const lines: string[] = [];
		for (const status of statuses) {
			if (lines.length) lines.push('');
			lines.push('## ' + status);
			for (const task of tasks) {
				if (task.status !== status) continue;
				lines.push('- ' + task.title + ' ^' + task.id);
				if (task.topic) lines.push('  - topic: ' + task.topic);
				if (task.note) lines.push('  - note: ' + task.note);
			}
		}
		return lines;
	},
};
