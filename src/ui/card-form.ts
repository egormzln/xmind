import {App, FuzzySuggestModal, Setting} from 'obsidian';
import {coverage} from '../domain/flashcards';
import type {Topic} from '../domain/topics';
import {assignTopic, CardFile, createCard} from '../storage/flashcards';
import {Form} from './controls';

export function coverageLabel(topics: Topic[], cards: Pick<CardFile, 'topic'>[]) {
	const {covered, total, percent} = coverage(topics, cards);
	return 'Покрытие тем · ' + covered + ' из ' + total + ' (' + percent.toLocaleString('ru-RU') + ' %)';
}

interface Choice {id?: string; label: string}

class TopicPicker extends FuzzySuggestModal<Choice> {
	constructor(app: App, private options: Choice[], private choose: (item: Choice) => void) {
		super(app);
		this.setPlaceholder('Найти тему');
	}
	getItems() { return this.options; }
	getItemText(item: Choice) { return item.label; }
	onChooseItem(item: Choice) { this.choose(item); }
}

export function cardForm(app: App, project: string, topics: Topic[], cards: CardFile[],
	initial?: string, card?: CardFile) {
	const dialog = new Form(app, card ? 'Изменить тему карточки' : 'Новая карточка');
	let question = '';
	let answer = '';
	if (card) dialog.contentEl.createEl('p', {text: card.question});
	else {
		new Setting(dialog.contentEl).setName('Вопрос').addTextArea(field => {
			field.inputEl.rows = 3;
			field.onChange(value => { question = value; });
		}).settingEl.addClass('lp-sources-field');
		new Setting(dialog.contentEl).setName('Ответ').addTextArea(field => {
			field.inputEl.rows = 5;
			field.onChange(value => { answer = value; });
		}).settingEl.addClass('lp-sources-field');
	}

	const others = cards.filter(c => c !== card);
	const linked = new Set(others.map(c => c.topic));
	const options: Choice[] = [{label: 'Без темы'}];
	const path: string[] = [];
	for (const topic of topics) {
		path.length = topic.level;
		path.push(topic.title);
		options.push({id: topic.id, label: path.join(' / ') + (linked.has(topic.id) ? ' · есть карточки' : '')});
	}
	let topic = initial;
	const field = new Setting(dialog.contentEl).setName('Тема');
	const preview = dialog.contentEl.createEl('p');
	function show() {
		field.setDesc(topics.find(t => t.id === topic)?.title ?? (topic ? 'Не найдена · ' + topic : 'Без темы'));
		preview.setText(coverageLabel(topics, [...others, {topic}]));
	}
	field.addButton(button => button.setButtonText('Выбрать').onClick(() => {
		new TopicPicker(app, options, choice => {
			topic = choice.id;
			show();
		}).open();
	}));
	show();
	dialog.submit(card ? 'Сохранить' : 'Создать', async () => {
		if (!card) await createCard(app.vault, project, question, answer, topic);
		else if (card.topic !== topic) await assignTopic(app.vault, card, topic);
	});
}
