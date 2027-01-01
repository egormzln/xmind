import {App, MarkdownRenderer, SearchComponent} from 'obsidian';
import {State} from 'ts-fsrs';
import {ratings, reviewQueue, scheduler} from '../domain/flashcards';
import type {Topic} from '../domain/topics';
import {CardFile, saveReview} from '../storage/flashcards';
import {cardForm, coverageLabel} from './card-form';
import {Action, Panel} from './controls';
import {openFile} from './files';

export class StudySession {
	active = false;
	count = 0;
	current?: CardFile;
	previous?: string;
	revealed = false;
	saving = false;
	search = '';
	unlinked = false;
}

function interval(due: Date, now: Date) {
	const minutes = Math.round((due.getTime() - now.getTime()) / 60_000);
	return minutes < 1440 ? minutes + ' мин' : Math.round(minutes / 1440) + ' дн.';
}

export function renderCards(app: App, panel: Panel, parent: HTMLElement, project: string, cards: CardFile[],
	topics: Topic[], session: StudySession, refresh: Action) {
	const queue = reviewQueue(cards, new Date(), session.previous);
	if (cards.length && !queue.length) {
		const due = Math.min(...cards.map(c => c.schedule.due.getTime()));
		const timer = window.setTimeout(() => void panel.run(refresh), Math.min(2_000_000_000, due - Date.now() + 100));
		panel.register(() => window.clearTimeout(timer));
		parent.createEl('p', {text: 'Следующее повторение · ' + new Date(due).toLocaleString()});
	}
	if (session.active) {
		renderReview(app, panel, parent, queue, session, refresh);
		return;
	}
	const titles = new Map(topics.map(t => [t.id, t.title]));
	const bar = parent.createDiv('lp-row lp-tools');
	bar.createSpan({text: coverageLabel(topics, cards)});
	panel.button(bar, 'Создать карточку', () => cardForm(app, project, topics, cards));
	const start = panel.button(bar, 'Повторить · ' + queue.length, () => {
		session.active = true;
		session.count = 0;
		session.current = undefined;
		return refresh();
	}).setCta();
	start.setDisabled(!queue.length);
	if (!cards.length) {
		parent.createEl('p', {text: 'Создайте первую карточку здесь или выберите тему на карте.'});
		return;
	}
	const tools = parent.createDiv('lp-row lp-tools');
	const search = new SearchComponent(tools);
	search.setPlaceholder('Найти вопрос или тему').setValue(session.search).onChange(value => {
		session.search = value;
		draw();
	});
	const missing = cards.filter(c => !titles.has(c.topic ?? '')).length;
	const filter = panel.button(tools, 'Без темы · ' + missing, () => {
		session.unlinked = !session.unlinked;
		draw();
	});
	tools.createSpan({text: 'Всего · ' + cards.length, cls: 'lp-muted'});
	const list = parent.createDiv();
	let rows = panel.addChild(new Panel());
	function draw() {
		filter.buttonEl.toggleClass('mod-cta', session.unlinked);
		filter.buttonEl.setAttribute('aria-pressed', String(session.unlinked));
		panel.removeChild(rows);
		rows = panel.addChild(new Panel());
		list.empty();
		const query = session.search.toLowerCase().trim();
		for (const card of cards) {
			const title = titles.get(card.topic ?? '');
			if (session.unlinked && title) continue;
			if (!(card.question + ' ' + (title ?? '')).toLowerCase().includes(query)) continue;
			const row = list.createDiv('lp-row lp-card-row');
			const content = row.createDiv('lp-card-summary');
			rows.button(content, card.question, () => openFile(app, project, card.path.slice(project.length + 1)))
				.buttonEl.addClass('lp-link');
			content.createDiv({text: title ?? (card.topic ? 'Не найдена · ' + card.topic : 'Без темы'), cls: 'lp-muted'});
			row.createSpan({cls: 'lp-muted', text: card.schedule.state === State.New ? 'Новая' : card.schedule.due.toLocaleString()});
			rows.button(row, 'Изменить тему карточки', () => cardForm(app, project, topics, cards, card.topic, card), 'link');
		}
		if (!list.childElementCount) list.createEl('p', {text: 'Ничего не найдено.'});
	}
	draw();
}

function renderReview(app: App, panel: Panel, parent: HTMLElement, queue: CardFile[],
	session: StudySession, refresh: Action) {
	const bar = parent.createDiv('lp-row lp-tools');
	bar.createSpan({cls: 'lp-muted', text: 'Ответов · ' + session.count + '   Осталось карточек · ' + queue.length});
	panel.button(bar, 'К списку', () => {
		session.active = false;
		return refresh();
	});
	const card = queue.find(c => c.id === session.current?.id) ?? queue[0];
	if (!card) {
		parent.createEl('h3', {text: 'Сессия завершена.'});
		return;
	}
	if (session.current?.raw !== card.raw) session.revealed = false;
	session.current = card;
	const box = parent.createDiv('lp-review');
	const question = box.createDiv('lp-question');
	const answer = box.createDiv('lp-answer');
	const actions = box.createDiv('lp-row lp-ratings');
	const render = (text: string, target: HTMLElement) =>
		MarkdownRenderer.render(app, text, target, card.path, panel);
	void panel.run(() => render(card.question, question));
	const reveal = () => {
		session.revealed = true;
		actions.empty();
		answer.createEl('hr');
		void panel.run(() => render(card.answer === '-' ? '\\-' : card.answer, answer));
		const now = new Date();
		const preview = scheduler.repeat(card.schedule, now);
		for (const [rating, label] of ratings) {
			const button = panel.button(actions, label, async () => {
				if (session.saving || session.current !== card) return;
				session.saving = true;
				try {
					const next = scheduler.next(card.schedule, new Date(), rating).card;
					await saveReview(app.vault, card, next);
					session.count++;
					session.previous = card.id;
					session.current = undefined;
					session.revealed = false;
					// The vault modify event refreshes the queue in every open view.
				} finally {
					session.saving = false;
				}
			});
			button.buttonEl.createSpan({text: interval(preview[rating].card.due, now), cls: 'lp-muted'});
		}
	};
	if (session.revealed) reveal();
	else panel.button(actions, 'Показать ответ', reveal).setCta();
}
