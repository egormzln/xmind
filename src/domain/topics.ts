export const depths = ['Detailed', 'Brief', 'Mention'] as const;
export interface Source {
	path: string;
	position: string;
	depth: typeof depths[number];
}

export interface Topic {
	id: string;
	title: string;
	level: number;
	sources: Source[];
}

export function newId() {
	return Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2, '0')).join('');
}

export function titleOf(value: string) {
	const title = value.trim();
	if (!title || /[\r\n]/.test(title)) throw new Error('Введите название в одну строку.');
	return title;
}

export function addTopic(items: Topic[], topic: Omit<Topic, 'level'>, parentId?: string) {
	let index = items.length;
	const parent = items.find(item => item.id === parentId);
	if (parentId && !parent) throw new Error('Тема не найдена.');
	if (parent) {
		index = items.indexOf(parent) + 1;
		while (index < items.length && items[index]!.level > parent.level) index++;
	}
	items.splice(index, 0, {...topic, level: parent ? parent.level + 1 : 0});
}

export function removeTopic(items: Topic[], topic: Topic, linked: Set<string>) {
	if (linked.has(topic.id)) throw new Error('Сначала отвяжите тему от задачи на доске.');
	const index = items.indexOf(topic);
	if (index < 0) throw new Error('Тема не найдена.');
	items.splice(index, 1);
	for (let i = index; i < items.length && items[i]!.level > topic.level; i++) items[i]!.level--;
}

export function treeRows(items: Topic[], search: string, collapsed: Set<string>) {
	const query = search.trim().toLowerCase();
	const rows = items.map(topic => ({topic, count: 0, match: topic.title.toLowerCase().includes(query)}));
	for (let i = rows.length - 1; i >= 0; i--) {
		const row = rows[i]!;
		let j = i + 1;
		while (j < rows.length && rows[j]!.topic.level > row.topic.level) {
			const child = rows[j]!;
			if (child.match) row.match = true;
			j += child.count + 1;
		}
		row.count = j - i - 1;
	}
	const visible = [];
	for (let i = 0; i < rows.length; i++) {
		const row = rows[i]!;
		if (row.match) visible.push(row);
		if (!query && collapsed.has(row.topic.id)) i += row.count;
	}
	return visible;
}

export function subpath(position: string) {
	if (position.startsWith('#')) return position;
	const page = /^p\. (\d+)/.exec(position);
	return page ? '#page=' + page[1] : '';
}
