import {GraphTopic, parentsOf} from '../domain/graph';
import {loadCards} from '../storage/flashcards';
import {cardForm} from './card-form';
import {renderGraph} from './graph';
import {App, SearchComponent, Setting} from 'obsidian';
import {linkedTasks, Task, taskFor} from '../domain/tasks';
import {addTopic, depths, newId, removeTopic, titleOf, Topic, treeRows} from '../domain/topics';
import {boardFormat} from '../storage/board';
import {load, Snapshot} from '../storage/document';
import {parseSource, sourceLine} from '../storage/map';
import {BOARD} from '../storage/projects';
import {Form, Panel} from './controls';
import {openFile} from './files';

export interface TreeState {
	search: string;
	collapsed: Set<string>;
	selected?: string;
	initialized?: boolean;
}

export function renderMap(app: App, panel: Panel, parent: HTMLElement, project: string,
	map: Snapshot<GraphTopic>, state: TreeState, board?: Snapshot<Task>) {
	const linked = linkedTasks(board?.items ?? []);
	const tools = parent.createDiv('lp-row lp-tools');
	const split = parent.createDiv('lp-map');
	const tree = split.createDiv('lp-tree');
	const graph = split.createDiv('lp-graph');
	const parents = parentsOf(map.items);
	const topics = new Map(map.items.map(t => [t.id, t]));
	if (!state.initialized && map.items.length > 60) {
		for (const topic of map.items) if (!topic.level) state.collapsed.add(topic.id);
	}
	state.initialized = true;
	const highlight = renderGraph(panel, graph, project.split('/').pop()!, map.items, id => select(id, false));
	let rows = panel.addChild(new Panel());
	const search = new SearchComponent(tools);
	search.setPlaceholder('Найти тему').setValue(state.search).onChange(value => {
		state.search = value;
		state.selected = undefined;
		draw();
	});
	panel.button(tools, 'Добавить тему', () => edit()).setCta();

	function select(id: string, center: boolean) {
		state.selected = id;
		if (!center && state.search) {
			state.search = '';
			search.setValue('');
		}
		for (let ancestor = parents.get(id); ancestor; ancestor = parents.get(ancestor)) {
			state.collapsed.delete(ancestor);
		}
		draw();
		highlight(id, state.search, center);
		tree.querySelector('.is-selected')?.scrollIntoView({block: 'nearest'});
	}

	function edit(topic?: Topic, parentId?: string) {
		const dialog = new Form(app, topic ? 'Изменить тему' : 'Новая тема');
		const title = dialog.text('Название', topic?.title);
		let refs = topic?.sources.map(sourceLine).join('\n') ?? '';
		new Setting(dialog.contentEl).setName('Источники').setDesc(
			'По одному на строку. Укажите глубину (' + depths.map(d => '@' + d).join(', ') + '), путь и при необходимости позицию.'
		).addTextArea(field => {
			field.inputEl.rows = 5;
			field.setPlaceholder('@Detailed Materials/Курс.pdf | p. 2-5\n@Brief Materials/Доклад.md | #Метод')
				.setValue(refs).onChange(value => { refs = value; });
		}).settingEl.addClass('lp-sources-field');
		dialog.submit('Сохранить', async () => {
			const value = titleOf(title.value);
			const sources = refs.split('\n').map(line => line.trim()).filter(Boolean).map(parseSource);
			await map.edit(items => {
				if (topic) {
					const current = items.find(t => t.id === topic.id)!;
					current.title = value;
					current.sources = sources;
				} else addTopic(items, {title: value, id: newId(), sources}, parentId);
			});
			if (parentId) state.collapsed.delete(parentId);
		});
	}

	function remove(topic: Topic) {
		const dialog = new Form(app, 'Удалить тему «' + topic.title + '»?');
		dialog.contentEl.createEl('p', {text: 'Подтемы останутся на уровень выше. Файл темы из Topics будет перемещён в корзину.'});
		dialog.submit('Удалить', async () => {
			const latest = await load(app.vault, project + '/' + BOARD, boardFormat);
			await map.edit(items => {
				removeTopic(items, items.find(t => t.id === topic.id)!, new Set(linkedTasks(latest.items).keys()));
			});
		}, true);
	}

	function draw() {
		panel.removeChild(rows);
		rows = panel.addChild(new Panel());
		const top = tree.scrollTop;
		tree.empty();
		highlight(state.selected ?? '', state.search);
		const containers = [tree];
		const visible = treeRows(map.items, state.search, state.collapsed);
		if (!visible.length) tree.createEl('p', {text: map.items.length ? 'Ничего не найдено.' : 'Добавьте первую тему или заполните карту с помощью агента.'});
		for (const {topic, count} of visible) {
			const branch = containers[topic.level]!.createDiv('lp-branch');
			const row = branch.createDiv('lp-row lp-topic');
			const folded = !state.search.trim() && state.collapsed.has(topic.id);
			if (count) {
				const toggle = rows.button(row, folded ? 'Развернуть' : 'Свернуть', () => {
					if (folded) state.collapsed.delete(topic.id);
					else state.collapsed.add(topic.id);
					draw();
				}, folded ? 'chevron-right' : 'chevron-down');
				toggle.setDisabled(Boolean(state.search.trim()));
				toggle.buttonEl.setAttribute('aria-expanded', String(!folded));
			} else row.createSpan('lp-spacer');
			const active = state.selected === topic.id;
			row.toggleClass('is-selected', active);
			const button = rows.button(row, topic.title, () => select(topic.id, true));
			button.buttonEl.addClass('lp-title');
			button.buttonEl.setAttribute('aria-pressed', String(active));
			if (count) row.createSpan({cls: 'lp-count', text: String(count)});
			const task = linked.get(topic.id);
			if (task) row.createSpan({cls: 'lp-status', text: task.status});
			containers[topic.level + 1] = branch;
			if (!active) continue;
			const actions = branch.createDiv('lp-row lp-actions');
			const path = topics.get(topic.id)?.path;
			if (path) rows.button(actions, 'Открыть тему', () => openFile(app, project, path.slice(project.length + 1)), 'file-text');
			if (board && !task) {
				rows.button(actions, 'Добавить в Backlog', () => board.edit(tasks => {
					tasks.push(taskFor(topic, newId()));
				}), 'list-plus');
			}
			rows.button(actions, 'Создать карточку', async () => {
				const {cards} = await loadCards(app.vault, project);
				cardForm(app, project, map.items, cards, topic.id);
			}, 'layers');
			rows.button(actions, 'Добавить подтему', () => edit(undefined, topic.id), 'plus');
			rows.button(actions, 'Изменить тему', () => edit(topic), 'pencil');
			rows.button(actions, 'Удалить тему', () => remove(topic), 'trash-2').setDisabled(!board || Boolean(task));
		}
		tree.scrollTop = top;
	}
	draw();
}
