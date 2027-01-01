export function checkedPath(value: string): string {
	const parts = value.split('/');
	if (parts.some(part => !part || part.startsWith('.') || part !== part.trim() ||
		part.endsWith('.') || /[\\:*?"<>|\r\n\t]/.test(part))) {
		throw new Error('Укажите путь внутри хранилища без пустых и скрытых папок.');
	}
	return value;
}

export function within(path: string, folder: string): boolean {
	return path === folder || path.startsWith(folder + '/');
}

export function moved(path: string, before: string, after: string): string {
	return within(path, before) ? after + path.slice(before.length) : path;
}
