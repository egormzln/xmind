import type {Vault} from 'obsidian';
import type {Card} from 'ts-fsrs';
import {Flashcard, readSchedule} from '../domain/flashcards';
import {newId} from '../domain/topics';
import {noteName} from './notes';
import {listFiles} from './projects';

export interface CardFile extends Flashcard {
	path: string;
	raw: string;
}

const scheduleLine = /^<!-- fsrs: (.+) -->$/m;
const topicLine = /^topic:[ \t]*([A-Za-z0-9-]+)[ \t]*$/m;
const heading = /^## (Вопрос|Ответ)[ \t]*$/gm;

export function parseCard(path: string, raw: string): CardFile {
	const meta = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(raw);
	const id = /^flashcard:[ \t]*([A-Za-z0-9-]+)[ \t]*$/m.exec(meta?.[1] ?? '')?.[1];
	const topic = topicLine.exec(meta?.[1] ?? '')?.[1];
	const [front, back, extra] = Array.from(raw.matchAll(heading));
	const schedule = scheduleLine.exec(raw);
	if (!meta || !id || !front || !back || extra || front[1] !== 'Вопрос' || back[1] !== 'Ответ' ||
		!schedule || schedule.index < back.index || front.index < meta[0].length ||
		(raw.match(/^<!-- fsrs:/gm)?.length !== 1) ||
		(meta[1]!.match(/^topic:/gm)?.length ?? 0) !== Number(Boolean(topic))) {
		throw new Error('Проверьте свойства, разделы и расписание карточки.');
	}
	const question = raw.slice(front.index + front[0].length, back.index).trim();
	const answer = raw.slice(back.index + back[0].length, schedule.index).trim();
	if (!question || !answer) throw new Error('Заполните вопрос и ответ.');
	return {path, raw, id, topic, question, answer, schedule: readSchedule(schedule[1]!)};
}

export async function loadCards(vault: Vault, project: string) {
	const cards: CardFile[] = [];
	const errors: string[] = [];
	const ids = new Set<string>();
	const paths = vault.getFolderByPath(project + '/Flashcards') ? listFiles(vault, project, 'Flashcards') : [];
	for (let i = 0; i < paths.length; i += 16) {
		const batch = await Promise.all(paths.slice(i, i + 16).map(async relative => {
			const path = project + '/' + relative;
			try {
				const file = vault.getFileByPath(path);
				if (!file) throw new Error('Файл перемещён.');
				return parseCard(path, await vault.cachedRead(file));
			} catch (error) {
				errors.push(relative + ' · ' + String(error));
				return undefined;
			}
		}));
		for (const card of batch) {
			if (!card) continue;
			if (ids.has(card.id)) errors.push(card.path + ' · Повторяется ID ' + card.id);
			else cards.push(card);
			ids.add(card.id);
		}
	}
	return {cards, errors};
}

export async function createCard(vault: Vault, project: string, question: string, answer: string, topic?: string) {
	const id = newId();
	const folder = project + '/Flashcards';
	const title = Array.from(noteName(question.split(/\r?\n/)[0]!).replaceAll('$', '')).slice(0, 70).join('').trim();
	const path = folder + '/' + (title || 'Карточка') + ' (' + id.slice(0, 8) + ').md';
	const raw = [
		'---', 'flashcard: ' + id, ...(topic ? ['topic: ' + topic] : []), '---', '',
		'## Вопрос', '', question.trim(), '', '## Ответ', '', answer.trim(), '', '<!-- fsrs: null -->', '',
	].join('\n');
	const card = parseCard(path, raw);
	if (!vault.getFolderByPath(folder)) await vault.createFolder(folder);
	await vault.create(path, raw);
	return card;
}

async function update(vault: Vault, card: CardFile, raw: string) {
	const next = parseCard(card.path, raw);
	const file = vault.getFileByPath(card.path);
	if (!file) throw new Error('Карточка перемещена или удалена.');
	await vault.process(file, current => {
		if (current !== card.raw || file.path !== card.path) throw new Error('Карточка изменилась. Откройте её заново.');
		return raw;
	});
	return next;
}

export function saveReview(vault: Vault, card: CardFile, schedule: Card) {
	return update(vault, card, card.raw.replace(scheduleLine, '<!-- fsrs: ' + JSON.stringify(schedule) + ' -->'));
}

export function assignTopic(vault: Vault, card: CardFile, topic?: string) {
	if (topic && !/^[A-Za-z0-9-]+$/.test(topic)) throw new Error('Проверьте ID темы.');
	const line = topic ? 'topic: ' + topic : '';
	const raw = card.raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, meta => {
		if (card.topic) return line ? meta.replace(topicLine, line) : meta.replace(/^topic:.*\r?\n/m, '');
		return meta.replace(/^(---\r?\n)/, '$1' + line + (meta.includes('\r\n') ? '\r\n' : '\n'));
	});
	return update(vault, card, raw);
}
