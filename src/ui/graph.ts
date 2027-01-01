import {edgesOf, graphLayout, GraphTopic, Point} from '../domain/graph';
import {Panel} from './controls';

export function renderGraph(panel: Panel, host: HTMLElement, name: string, items: GraphTopic[],
	onSelect: (id: string) => void) {
	const toolbar = host.createDiv('lp-row lp-graph-tools');
	const caption = toolbar.createSpan('lp-graph-title');
	const canvas = host.createEl('canvas');
	canvas.setAttribute('aria-label', 'Граф тем. Выберите тему в дереве для перехода к узлу.');
	const ctx = canvas.getContext('2d')!;
	const view = host.ownerDocument.defaultView!;
	const positions = graphLayout(items);
	const edges = edgesOf(items);
	const nodes = [{id: '', title: name, level: -1}, ...items];
	const neighbours = new Map(nodes.map(node => [node.id, new Set<string>()]));
	for (const {from, to} of edges) {
		neighbours.get(from)!.add(to);
		neighbours.get(to)!.add(from);
	}
	let extent = 1;
	for (const point of positions.values()) extent = Math.max(extent, Math.abs(point.x), Math.abs(point.y));
	let zoom = 1;
	let offset = {x: 0, y: 0};
	let selected = '';
	let hover: string | undefined;
	let query = '';
	let frame = 0;
	function scale() {
		return Math.min(canvas.clientWidth, canvas.clientHeight) * 0.45 / extent * zoom;
	}
	function screen(id: string) {
		const p = positions.get(id)!;
		return {
			x: canvas.clientWidth / 2 + p.x * scale() + offset.x,
			y: canvas.clientHeight / 2 + p.y * scale() + offset.y,
		};
	}

	function paint() {
		frame = 0;
		const w = canvas.clientWidth;
		const h = canvas.clientHeight;
		if (!w || !h) return;
		const ratio = Math.min(2, view.devicePixelRatio || 1);
		canvas.width = Math.round(w * ratio);
		canvas.height = Math.round(h * ratio);
		ctx.scale(ratio, ratio);
		const style = view.getComputedStyle(host);
		const color = (key: string) => style.getPropertyValue('--' + key).trim() || style.color;
		const accent = color('interactive-accent');
		const text = color('text-normal');
		const muted = color('text-muted');
		const link = color('text-accent');
		const focus = hover ?? selected;
		const adjacent = neighbours.get(focus);
		const points = new Map(nodes.map(node => [node.id, screen(node.id)]));
		const matches = new Set(nodes.filter(n => query && n.title.toLowerCase().includes(query)).map(n => n.id));
		for (const edge of edges) {
			const a = points.get(edge.from)!;
			const b = points.get(edge.to)!;
			const active = !!focus && (edge.from === focus || edge.to === focus);
			ctx.strokeStyle = active || edge.related ? accent : muted;
			ctx.globalAlpha = active ? 0.92 : focus || query ? 0.09 : edge.related ? 0.19 : 0.38;
			ctx.lineWidth = active ? 1.8 : 1;
			ctx.setLineDash(edge.related ? [4, 4] : []);
			ctx.beginPath();
			ctx.moveTo(a.x, a.y);
			ctx.lineTo(b.x, b.y);
			ctx.stroke();
		}
		const labels = [];
		for (const node of nodes) {
			const {x, y} = points.get(node.id)!;
			if (x < -10 || y < -10 || x > w + 10 || y > h + 10) continue;
			const current = !!focus && node.id === focus;
			const highlight = current || matches.has(node.id) || (!!focus && adjacent?.has(node.id));
			const r = current ? 8 : node.level < 0 ? 7 : node.level === 0 ? 5 : highlight ? 4.5 : Math.min(4, 2.2 + zoom / 2);
			ctx.globalAlpha = highlight || (!focus && !query) ? 1 : 0.24;
			ctx.fillStyle = highlight || node.level < 1 ? accent : muted;
			ctx.beginPath();
			ctx.arc(x, y, r, 0, 2 * Math.PI);
			ctx.fill();
			if (highlight || (!focus && !query && node.level <= Math.floor(Math.log2(zoom)))) {
				labels.push({x, y: y + r + 10, node, priority: current ? 3 : highlight ? 2 : node.level < 0 ? 1 : 0});
			}
		}
		ctx.globalAlpha = 1;
		ctx.font = '12px ' + style.fontFamily;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		const used: Point[] = [];
		for (const label of labels.sort((a, b) => b.priority - a.priority)) {
			const max = zoom >= 2 ? 31 : 20;
			const title = label.node.title;
			const short = title.length > max ? title.slice(0, max) + '…' : title;
			const width = ctx.measureText(short).width;
			const x = Math.max(width / 2 + 3, Math.min(w - width / 2 - 3, label.x));
			const y = label.y;
			if (used.some(p => Math.abs(p.x - x) < width / 2 + 75 && Math.abs(p.y - y) < 16)) continue;
			used.push({x, y});
			ctx.fillStyle = color('background-primary');
			ctx.fillRect(x - width / 2 - 2, y - 7, width + 4, 14);
			ctx.fillStyle = label.priority > 1 ? link : text;
			ctx.fillText(short, x, y);
		}
		caption.setText(nodes.find(n => n.id === focus && focus)?.title ?? (query
			? 'Найдено тем: ' + matches.size : items.length + ' тем · ' + edges.filter(e => e.related).length + ' дополнительных связей'));
	}

	function redraw() {
		if (!frame) frame = view.requestAnimationFrame(paint);
	}
	function reset() {
		offset = {x: 0, y: 0};
		zoom = 1;
		hover = undefined;
		redraw();
	}
	function magnify(factor: number, x = 0, y = 0) {
		const next = Math.max(0.45, Math.min(16, zoom * factor));
		offset.x = x + (offset.x - x) * next / zoom;
		offset.y = y + (offset.y - y) * next / zoom;
		zoom = next;
		redraw();
	}
	panel.button(toolbar, 'Уменьшить', () => magnify(0.75), 'minus');
	panel.button(toolbar, 'Увеличить', () => magnify(1.33), 'plus');
	panel.button(toolbar, 'Показать весь граф', () => { reset(); onSelect(''); }, 'maximize-2');
	let drag: Point | undefined;
	let moved = false;
	function hit(event: PointerEvent) {
		let best = 11;
		let id: string | undefined;
		for (const node of nodes) {
			const point = screen(node.id);
			const distance = Math.hypot(event.offsetX - point.x, event.offsetY - point.y);
			if (distance < best) { best = distance; id = node.id; }
		}
		return id;
	}
	panel.registerDomEvent(canvas, 'wheel', event => {
		event.preventDefault();
		magnify(Math.exp(-event.deltaY / 500), event.offsetX - canvas.clientWidth / 2, event.offsetY - canvas.clientHeight / 2);
	}, {passive: false});
	panel.registerDomEvent(canvas, 'pointerdown', event => {
		if (event.button !== 0) return;
		drag = {x: event.clientX - offset.x, y: event.clientY - offset.y};
		moved = false;
		canvas.setPointerCapture(event.pointerId);
	});
	panel.registerDomEvent(canvas, 'pointermove', event => {
		if (drag) {
			const x = event.clientX - drag.x;
			const y = event.clientY - drag.y;
			if (moved || Math.hypot(x - offset.x, y - offset.y) > 4) {
				moved = true;
				offset = {x, y};
				hover = undefined;
			}
		} else {
			hover = hit(event);
			canvas.toggleClass('lp-pointing', hover !== undefined);
		}
		redraw();
	});
	panel.registerDomEvent(canvas, 'pointerup', event => {
		if (drag && !moved) onSelect(hit(event) ?? '');
		drag = undefined;
	});
	panel.registerDomEvent(canvas, 'pointercancel', () => { drag = undefined; });
	panel.registerDomEvent(canvas, 'pointerleave', () => { hover = undefined; redraw(); });
	const observer = new ResizeObserver(redraw);
	observer.observe(canvas);
	panel.register(() => {
		observer.disconnect();
		view.cancelAnimationFrame(frame);
	});
	return (id: string, search: string, center = false) => {
		selected = id;
		query = search.trim().toLowerCase();
		hover = undefined;
		if (center && positions.has(id)) {
			const p = positions.get(id)!;
			zoom = Math.max(zoom, 1.65);
			offset = {x: -p.x * scale(), y: -p.y * scale()};
		}
		redraw();
	};
}
