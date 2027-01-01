import type {Vault} from 'obsidian';
import {checkedPath} from '../domain/paths';
import {titleOf} from '../domain/topics';

export function noteName(title: string) {
	return title.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|\.+$/g, '').trim() || 'Конспект';
}

export function notePath(name: string) {
	const base = name.trim().replace(/\.md$/i, '');
	if (base.includes('/')) throw new Error('Укажите имя файла без папки.');
	return 'Notes/' + checkedPath(base) + '.md';
}

export async function createNote(vault: Vault, project: string, name: string, title: string, links: string[]) {
	const path = notePath(name);
	const full = project + '/' + path;
	if (!vault.getFolderByPath(project + '/Notes')) throw new Error('Восстановите папку Notes.');
	if (vault.getAbstractFileByPath(full)) throw new Error('Имя занято. Выберите другое или свяжите готовую заметку в редакторе задачи.');
	const materials = links.length ? '\n\n' + links.map(link => '- ' + link).join('\n') : '';
	const text = '# ' + titleOf(title) + '\n\n## Materials' + materials + '\n\n## Theory\n\n## Practice\n\n## Questions\n';
	await vault.create(full, text);
	return path;
}
