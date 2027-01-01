import type {Topic} from './topics';

export const statuses = ['Backlog', 'Learning', 'Review', 'Done'] as const;
export type Status = typeof statuses[number];

export interface Task {
	id: string;
	title: string;
	status: Status;
	topic?: string;
	note?: string;
}

export function linkedTasks(tasks: Task[]) {
	const byTopic = new Map<string, Task>();
	for (const task of tasks) {
		if (!task.topic) continue;
		if (byTopic.has(task.topic)) throw new Error('У темы уже есть задача.');
		byTopic.set(task.topic, task);
	}
	return byTopic;
}

export function taskFor(topic: Topic, id: string): Task {
	return {id, title: topic.title, topic: topic.id, status: 'Backlog'};
}

export function move(tasks: Task[], id: string, status: Status, before?: string) {
	if (before === id) return;
	const from = tasks.findIndex(task => task.id === id);
	if (from < 0) throw new Error('Задача не найдена.');
	const [task] = tasks.splice(from, 1);
	const target = before ? tasks.findIndex(t => t.status === status && t.id === before) : tasks.length;
	if (target < 0) throw new Error('Место на доске изменилось.');
	tasks.splice(target, 0, {...task!, status});
}
