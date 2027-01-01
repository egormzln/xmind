import {App, Setting} from 'obsidian';
import {checkedPath} from '../domain/paths';
import type {Task} from '../domain/tasks';
import {subpath, Topic} from '../domain/topics';
import type {Snapshot} from '../storage/document';
import {createNote, noteName, notePath} from '../storage/notes';
import {MAP, listFiles} from '../storage/projects';
import {Form, Panel} from './controls';

export async function openFile(app: App, project: string, relative: string, position = '') {
	const file = app.vault.getFileByPath(project + '/' + checkedPath(relative));
	if (!file) throw new Error('Не найден файл ' + relative);
	const anchor = subpath(position);
	if (anchor && !file.path.includes('#')) {
		await app.workspace.openLinkText(file.path + anchor, project + '/' + MAP, 'tab');
	} else {
		await app.workspace.getLeaf('tab').openFile(file);
	}
}

export function renderFiles(app: App, panel: Panel, parent: HTMLElement, project: string, section: 'Materials' | 'Notes') {
	const folder = project + '/' + section;
	if (!app.vault.getFolderByPath(folder)) {
		parent.createEl('p', {text: 'Не найдена папка ' + folder, cls: 'lp-error'});
		return;
	}
	const files = listFiles(app.vault, project, section);
	parent.createEl('p', {text: folder + ' · ' + files.length, cls: 'lp-muted'});
	if (!files.length) parent.createEl('p', {text: section === 'Materials'
		? 'Добавьте файлы в эту папку через проводник Obsidian.'
		: 'Создайте конспект из карточки на доске.'});
	for (const file of files) {
		const row = parent.createDiv('lp-file');
		panel.button(row, file.slice(section.length + 1), () => openFile(app, project, file)).buttonEl.addClass('lp-link');
	}
}

export function chooseNote(dialog: Form, app: App, project: string, initial?: string) {
	let note = initial;
	const files = app.vault.getFolderByPath(project + '/Notes') ? listFiles(app.vault, project, 'Notes') : [];
	new Setting(dialog.contentEl).setName('Конспект').addDropdown(field => {
		field.addOption('', 'Без конспекта');
		if (initial && !files.includes(initial)) field.addOption(initial, initial);
		for (const file of files) field.addOption(file, file.slice('Notes/'.length));
		field.setValue(initial ?? '').onChange(value => { note = value || undefined; });
	});
	return () => note;
}

export function newNote(app: App, project: string, board: Snapshot<Task>, task: Task, topic?: Topic) {
	const dialog = new Form(app, 'Новый конспект');
	const title = topic?.title ?? task.title;
	const name = dialog.text('Имя файла', noteName(title));
	dialog.submit('Создать', async () => {
		const path = project + '/' + notePath(name.value);
		const links = (topic?.sources ?? []).map(source => {
			const file = app.vault.getFileByPath(project + '/' + source.path);
			const link = file ? app.fileManager.generateMarkdownLink(file, path, subpath(source.position)) : source.path;
			return [link, source.position].filter(Boolean).join(' · ');
		});
		const note = await createNote(app.vault, project, name.value, title, links);
		try {
			await board.edit(tasks => { tasks.find(t => t.id === task.id)!.note = note; });
		} catch {
			throw new Error('Конспект создан в ' + note + '. Свяжите его в редакторе задачи после обновления доски.');
		}
		await openFile(app, project, note);
	});
}
