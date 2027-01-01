import {App, Setting} from 'obsidian';
import {linkedTasks, move, Status, statuses, Task} from '../domain/tasks';
import {newId, titleOf, Topic} from '../domain/topics';
import type {Snapshot} from '../storage/document';
import {Form, Panel} from './controls';
import {chooseNote, newNote, openFile} from './files';

export function renderBoard(app: App, panel: Panel, parent: HTMLElement, project: string,
	board: Snapshot<Task>, topics: Topic[]) {
	const linked = linkedTasks(board.items);
	const titles = new Map(topics.map(topic => [topic.id, topic.title]));
	const grid = parent.createDiv('lp-board');
	let dragged: string | undefined;

	function edit(status: Status, task?: Task) {
		const dialog = new Form(app, task ? 'Изменить задачу' : 'Новая задача');
		const title = dialog.text('Название', task?.title);
		let topicId = task?.topic ?? '';
		new Setting(dialog.contentEl).setName('Колонка').addDropdown(field => {
			for (const name of statuses) field.addOption(name, name);
			field.setValue(status).onChange(value => { status = value as Status; });
		});
		new Setting(dialog.contentEl).setName('Тема').addDropdown(field => {
			field.addOption('', 'Без темы');
			if (topicId && !titles.has(topicId)) field.addOption(topicId, 'Не найдена · ' + topicId);
			const path: string[] = [];
			for (const topic of topics) {
				path.length = topic.level;
				path.push(topic.title);
				if (!linked.has(topic.id) || topic.id === topicId) {
					field.addOption(topic.id, path.join(' / ') + ' · ' + topic.id.slice(0, 6));
				}
			}
			field.setValue(topicId).onChange(value => { topicId = value; });
		});
		const selectedNote = chooseNote(dialog, app, project, task?.note);
		dialog.submit('Сохранить', () => board.edit(tasks => {
			const updated = {
				id: task?.id ?? newId(),
				title: titleOf(title.value),
				status,
				topic: topicId || undefined,
				note: selectedNote(),
			};
			if (task) tasks[tasks.findIndex(t => t.id === task.id)] = updated;
			else tasks.push(updated);
		}));
	}

	function remove(task: Task) {
		const dialog = new Form(app, 'Удалить задачу «' + task.title + '»?');
		dialog.contentEl.createEl('p', {text: 'Тема и заметка сохранятся.'});
		dialog.submit('Удалить', () => board.edit(tasks => {
			tasks.splice(tasks.findIndex(t => t.id === task.id), 1);
		}), true);
	}

	function place(id: string, status: Status, before?: string) {
		return board.edit(tasks => move(tasks, id, status, before));
	}

	for (const status of statuses) {
		const column = grid.createDiv('lp-column');
		const header = column.createDiv('lp-row');
		const cards = board.items.filter(t => t.status === status);
		header.createEl('strong', {text: status});
		header.createSpan({text: String(cards.length), cls: 'lp-count'});
		panel.button(header, 'Добавить задачу', () => edit(status), 'plus');
		const elements: HTMLElement[] = [];
		function target(y: number) {
			return elements.findIndex(el => {
				const rect = el.getBoundingClientRect();
				return y < rect.top + rect.height / 2;
			});
		}
		function clear() {
			column.removeClass('lp-over');
			for (const el of elements) el.removeClass('lp-before');
		}
		panel.registerDomEvent(column, 'dragover', event => {
			if (!dragged) return;
			event.preventDefault();
			clear();
			column.addClass('lp-over');
			elements[target(event.clientY)]?.addClass('lp-before');
		});
		panel.registerDomEvent(column, 'dragleave', clear);
		panel.registerDomEvent(column, 'drop', event => {
			clear();
			if (!dragged) return;
			event.preventDefault();
			const id = dragged;
			dragged = undefined;
			void panel.run(() => place(id, status, cards[target(event.clientY)]?.id));
		});
		cards.forEach((task, index) => {
			const card = column.createDiv('lp-card');
			elements.push(card);
			card.draggable = true;
			panel.registerDomEvent(card, 'dragstart', event => {
				dragged = task.id;
				event.dataTransfer?.setData('text/plain', task.title);
			});
			panel.registerDomEvent(card, 'dragend', () => {
				dragged = undefined;
				clear();
			});
			card.createDiv({cls: 'lp-title', text: task.title});
			if (task.topic && titles.get(task.topic) !== task.title) {
				card.createDiv({cls: 'lp-muted', text: titles.get(task.topic) ?? 'Тема не найдена · ' + task.topic});
			}
			const note = task.note;
			if (note) {
				panel.button(card, note.split('/').pop()!, () => openFile(app, project, note)).buttonEl.addClass('lp-link');
			} else {
				panel.button(card, 'Создать конспект', () => newNote(app, project, board, task,
					topics.find(topic => topic.id === task.topic))).buttonEl.addClass('lp-link');
			}
			const tools = card.createDiv('lp-row lp-actions');
			panel.button(tools, 'Выше', () => place(task.id, status, cards[index - 1]?.id), 'arrow-up').setDisabled(!index);
			panel.button(tools, 'Ниже', () => place(task.id, status, cards[index + 2]?.id), 'arrow-down').setDisabled(index === cards.length - 1);
			panel.button(tools, 'Изменить задачу', () => edit(status, task), 'pencil');
			panel.button(tools, 'Удалить задачу', () => remove(task), 'trash-2');
		});
	}
}
