import type {Vault} from 'obsidian';
import {moved, within} from '../domain/paths';
import {BOARD, MAP} from './projects';
import {mapFormat} from './map';
import {boardFormat} from './board';
import {decode, Format} from './document';

async function update<T extends {id: string}>(vault: Vault, path: string, format: Format<T>,
	before: string, change: (items: T[]) => void) {
	const file = vault.getFileByPath(path);
	if (!file || !(await vault.cachedRead(file)).includes(before)) return;
	await vault.process(file, raw => {
		const {items, encode} = decode(format, raw);
		const original = encode(items);
		change(items);
		const result = encode(items);
		return original === result ? raw : result;
	});
}

export async function renameReferences(vault: Vault, root: string, before: string, after: string) {
	if (!within(before, root)) return;
	const slash = before.indexOf('/', root.length + 1);
	if (slash === -1) return;
	const project = before.slice(0, slash);
	if (!after.startsWith(project + '/')) return;
	const from = before.slice(slash + 1);
	const to = after.slice(slash + 1);
	if ([MAP, BOARD].includes(from)) return;
	await Promise.all([
		update(vault, project + '/' + MAP, mapFormat, from, topics => {
			for (const topic of topics) {
				for (const source of topic.sources) source.path = moved(source.path, from, to);
			}
		}),
		update(vault, project + '/' + BOARD, boardFormat, from, tasks => {
			for (const task of tasks) {
				if (task.note) task.note = moved(task.note, from, to);
			}
		}),
	]);
}
