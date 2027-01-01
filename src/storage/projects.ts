import type {TFolder, Vault} from 'obsidian';
import {checkedPath} from '../domain/paths';

export const MAP = 'Learning Map.md';
export const BOARD = 'Board.md';
export const emptyMap = '# Learning Map\n\n<!-- learning-map:v1 -->\n<!-- /learning-map -->\n';
export const emptyBoard = '# Board\n\n<!-- learning-board:v1 -->\n## Backlog\n\n## Learning\n\n## Review\n\n## Done\n<!-- /learning-board -->\n';

export function projects(vault: Vault, root: string): string[] {
	const children = vault.getFolderByPath(root)?.children ?? [];
	return children
		.filter(item => vault.getFolderByPath(item.path) &&
			(vault.getFileByPath(item.path + '/' + MAP) || vault.getFileByPath(item.path + '/' + BOARD)))
		.map(item => item.path).sort((a, b) => a.localeCompare(b));
}

export async function createProject(vault: Vault, root: string, name: string) {
	if (name.includes('/')) throw new Error('Имя проекта не должно содержать слеш.');
	const path = checkedPath(root + '/' + name);
	if (vault.getAbstractFileByPath(path)) throw new Error('Этот путь уже занят.');
	if (!vault.getFolderByPath(root)) await vault.createFolder(root);
	await vault.createFolder(path);
	await vault.create(path + '/' + MAP, emptyMap);
	await vault.create(path + '/' + BOARD, emptyBoard);
	await vault.createFolder(path + '/Materials');
	await vault.createFolder(path + '/Notes');
	await vault.createFolder(path + '/Topics');
	await vault.createFolder(path + '/Flashcards');
	return path;
}

export function listFiles(vault: Vault, project: string, folder: 'Materials' | 'Notes' | 'Topics' | 'Flashcards') {
	const start = vault.getFolderByPath(project + '/' + folder);
	if (!start) throw new Error('Не найдена папка ' + folder);
	const folders: TFolder[] = [start];
	const files: string[] = [];
	for (const dir of folders) {
		for (const entry of dir.children) {
			const child = vault.getFolderByPath(entry.path);
			if (child) folders.push(child);
			else if (folder === 'Materials' || entry.path.endsWith('.md')) {
				files.push(entry.path.slice(project.length + 1));
			}
		}
	}
	return files.sort((a, b) => a.localeCompare(b));
}
