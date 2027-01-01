import type {Vault} from 'obsidian';

export interface Format<T> {
	key: string;
	parse: (lines: string[]) => T[];
	print: (items: T[]) => string[];
}

function unique(ids: string[]) {
	if (new Set(ids).size !== ids.length) throw new Error('Повторяется идентификатор или связь с темой.');
}

export function decode<T extends {id: string}>(format: Format<T>, raw: string) {
	const start = '<!-- learning-' + format.key + ':v1 -->';
	const end = '<!-- /learning-' + format.key + ' -->';
	const chunks = raw.match(/[^\n]*\n|[^\n]+$/g) ?? [];
	const lines = chunks.map(line => line.replace(/\r?\n$/, ''));
	const a = lines.indexOf(start);
	const b = lines.indexOf(end);
	if (a < 0 || b <= a || a !== lines.lastIndexOf(start) || b !== lines.lastIndexOf(end)) {
		throw new Error('Проверьте границы блока ' + start + ' … ' + end);
	}
	const body = lines.slice(a + 1, b).filter(line => line.trim());
	const items = format.parse(body);
	unique(items.map(item => item.id));
	const newline = chunks[a]!.endsWith('\r\n') ? '\r\n' : '\n';
	const prefix = chunks.slice(0, a + 1).join('');
	const suffix = chunks.slice(b).join('');
	function encode(next: T[]) {
		const output = format.print(next);
		const result = prefix + (output.length ? output.join(newline) + newline : '') + suffix;
		const check = format.parse(output.filter(line => line.trim()));
		unique(check.map(item => item.id));
		if (output.some(line => /[\r\n]/.test(line))) throw new Error('Недопустимый перенос строки.');
		return result;
	}
	return {items, encode};
}

export async function load<T extends {id: string}>(vault: Vault, path: string, format: Format<T>) {
	const file = vault.getFileByPath(path);
	if (!file) throw new Error('Не найден ' + path);
	const raw = await vault.read(file);
	const {items} = decode(format, raw);
	const edit = async (change: (copy: T[]) => void) => {
		await vault.process(file, current => {
			if (current !== raw || file.path !== path) {
				throw new Error('Файл изменился. Откройте форму заново и повторите действие.');
			}
			const fresh = decode(format, current);
			change(fresh.items);
			return fresh.encode(fresh.items);
		});
	};
	return {items, edit};
}

export type Snapshot<T extends {id: string}> = Awaited<ReturnType<typeof load<T>>>;

export async function tryLoad<T extends {id: string}>(vault: Vault, path: string, format: Format<T>) {
	try {
		return await load(vault, path, format);
	} catch (error) {
		return new Error(path.split('/').pop() + ' — ' + (error instanceof Error ? error.message : String(error)));
	}
}
