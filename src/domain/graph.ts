import type {Topic} from './topics';

export interface GraphTopic extends Topic {
	path?: string;
	related?: string[];
}

export function parentsOf(items: Topic[]) {
	const stack: string[] = [];
	const parents = new Map<string, string>();
	for (const topic of items) {
		stack.length = topic.level;
		if (topic.level) parents.set(topic.id, stack[topic.level - 1]!);
		stack.push(topic.id);
	}
	return parents;
}

export interface Edge {
	from: string;
	to: string;
	related: boolean;
}

// An empty ID represents the project. Cross-links are undirected and may form cycles.
export function edgesOf(items: GraphTopic[]) {
	const parents = parentsOf(items);
	const ids = new Set(items.map(t => t.id));
	const edges: Edge[] = [];
	const seen = new Set<string>();
	function connect(from: string, to: string, related: boolean) {
		const key = [from, to].sort().join('/');
		if (from === to || seen.has(key) || !ids.has(to)) return;
		seen.add(key);
		edges.push({from, to, related});
	}
	for (const t of items) connect(parents.get(t.id) ?? '', t.id, false);
	for (const t of items) {
		for (const other of t.related ?? []) connect(t.id, other, true);
	}
	return edges;
}

export interface Point {x: number; y: number}

// Allocate each branch an angular sector, then separate neighbours locally.
export function graphLayout(items: GraphTopic[]) {
	const origin = {x: 0, y: 0};
	const positions = new Map<string, Point>([['', origin]]);
	const sizes = new Map<string, number>();
	const parents = parentsOf(items);
	for (let i = items.length - 1; i >= 0; i--) {
		const id = items[i]!.id;
		const parent = parents.get(id) ?? '';
		sizes.set(parent, (sizes.get(parent) ?? 0) + (sizes.get(id) ?? 1));
	}
	const angle = Math.PI * 2 / (sizes.get('') ?? 1);
	const cursors = new Map([['', -Math.PI / 2]]);
	const points: Point[] = [];
	for (const item of items) {
		const parent = parents.get(item.id) ?? '';
		const start = cursors.get(parent)!;
		const span = (sizes.get(item.id) ?? 1) * angle;
		const middle = start + span / 2;
		cursors.set(parent, start + span);
		cursors.set(item.id, start);
		const radius = 95 + 76 * item.level;
		const point = {x: Math.cos(middle) * radius, y: Math.sin(middle) * radius};
		positions.set(item.id, point);
		points.push(point);
	}
	const spacing = 23;
	for (let pass = 0; pass < 24; pass++) {
		const grid = new Map<string, Point[]>();
		for (const p of points) {
			const col = Math.floor(p.x / spacing);
			const row = Math.floor(p.y / spacing);
			for (let x = col - 1; x <= col + 1; x++) {
				for (let y = row - 1; y <= row + 1; y++) {
					for (const other of grid.get(x + ',' + y) ?? []) {
						const dx = p.x - other.x;
						const dy = p.y - other.y;
						const d = Math.hypot(dx, dy);
						if (d >= spacing || d === 0) continue;
						const push = (spacing - d) / (2 * d);
						p.x += dx * push;
						p.y += dy * push;
						other.x -= dx * push;
						other.y -= dy * push;
					}
				}
			}
			const key = col + ',' + row;
			if (!grid.has(key)) grid.set(key, []);
			grid.get(key)!.push(p);
		}
	}
	return positions;
}
