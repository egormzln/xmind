import type {Vault} from 'obsidian';

export function memoryVault() {
	const files = new Map<string, string>();
	const folders = new Set<string>();
	function lookup(path: string) {
		return folders.has(path) || files.has(path) ? {path} : null;
	}
	async function read(file: {path: string}) {
		const text = files.get(file.path);
		if (text === undefined) throw new Error('Missing file');
		return text;
	}
	const vault = {
		getAbstractFileByPath: lookup,
		getFileByPath: (path: string) => files.has(path) ? {path} : null,
		getFolderByPath(path: string) {
			if (!folders.has(path)) return null;
			const children = [...folders, ...files.keys()].filter(p => p.slice(0, p.lastIndexOf('/')) === path);
			return {path, children: children.map(lookup)};
		},
		async createFolder(path: string) {
			if (lookup(path)) throw new Error('Already exists');
			const parts = path.split('/');
			while (parts.length) {
				folders.add(parts.join('/'));
				parts.pop();
			}
		},
		async create(path: string, text: string) {
			if (lookup(path)) throw new Error('Already exists');
			files.set(path, text);
			return {path};
		},
		read,
		cachedRead: read,
		async process(file: {path: string}, transform: (input: string) => string) {
			const result = transform(await read(file));
			files.set(file.path, result);
			return result;
		},
	} as unknown as Vault;
	return {files, folders, vault};
}
