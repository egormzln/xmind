import {Card, createEmptyCard, fsrs, Rating, State} from 'ts-fsrs';
import type {Topic} from './topics';

export interface Flashcard {
	id: string;
	question: string;
	answer: string;
	topic?: string;
	schedule: Card;
}

export const scheduler = fsrs({
	enable_short_term: true,
	learning_steps: ['1m', '10m'],
	relearning_steps: ['10m'],
	enable_fuzz: false,
});

export const ratings = [
	[Rating.Again, 'Снова'],
	[Rating.Hard, 'Трудно'],
	[Rating.Good, 'Хорошо'],
	[Rating.Easy, 'Легко'],
] as const;

export function readSchedule(value: string): Card {
	const data: unknown = JSON.parse(value);
	if (data === null) return createEmptyCard(new Date(0));
	const card = data as Omit<Card, 'due' | 'last_review'> & {due: string; last_review: string};
	if (!card || typeof card.due !== 'string' || typeof card.last_review !== 'string' ||
		!Number.isFinite(Date.parse(card.due)) || !Number.isFinite(Date.parse(card.last_review)) ||
		![State.Learning, State.Review, State.Relearning].includes(card.state) ||
		![card.learning_steps, card.reps, card.lapses, card.scheduled_days]
			.every(n => Number.isSafeInteger(n) && n >= 0) ||
		!Number.isFinite(card.stability) || card.stability <= 0 ||
		!Number.isFinite(card.difficulty) || card.difficulty < 1 || card.difficulty > 10) {
		throw new Error('Повреждено расписание FSRS.');
	}
	return {...card, due: new Date(card.due), last_review: new Date(card.last_review)};
}

export function coverage(topics: Topic[], cards: Pick<Flashcard, 'topic'>[]) {
	const linked = new Set(cards.map(card => card.topic));
	const covered = topics.filter(topic => linked.has(topic.id)).length;
	const total = topics.length;
	return {covered, total, percent: total ? Math.round(1000 * covered / total) / 10 : 0};
}

// Due reviews precede new cards. Only short learning steps can be shown early.
export function reviewQueue<T extends Flashcard>(cards: T[], now: Date, previous?: string) {
	const ready: T[] = [];
	const fresh: T[] = [];
	const soon: T[] = [];
	for (const card of cards) {
		const {state, due} = card.schedule;
		const delay = due.getTime() - now.getTime();
		if (state === State.New) fresh.push(card);
		else if (delay <= 0) ready.push(card);
		else if (state !== State.Review && delay <= 20 * 60_000) soon.push(card);
	}
	const byDue = (a: T, b: T) => a.schedule.due.getTime() - b.schedule.due.getTime();
	soon.sort(byDue);
	// Avoid immediately repeating the same prompt when another learning card is waiting.
	if (soon.length > 1 && soon[0]!.id === previous) soon.splice(1, 0, soon.shift()!);
	return [...ready.sort(byDue), ...fresh, ...soon];
}
