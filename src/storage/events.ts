import type {Component, Vault} from 'obsidian';
import {within} from '../domain/paths';
import {BOARD, MAP} from './projects';

export function observeVault(owner: Component, vault: Vault, root: () => string,
	refresh: () => void, rename: (before: string, after: string) => void) {
	function changed(path: string) {
		if (within(path, root())) refresh();
	}
	owner.registerEvent(vault.on('create', file => changed(file.path)));
	owner.registerEvent(vault.on('delete', file => changed(file.path)));
	owner.registerEvent(vault.on('modify', file => {
		// Lists display paths only. Editing a note should not interrupt a map search.
		if (file.name === MAP || file.name === BOARD || file.path.includes('/Topics/') || file.path.includes('/Flashcards/')) changed(file.path);
	}));
	owner.registerEvent(vault.on('rename', (file, old) => {
		if (within(old, root()) || within(file.path, root()) || within(root(), old)) {
			rename(old, file.path);
			refresh();
		}
	}));
}
