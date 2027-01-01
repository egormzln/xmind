import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Rating, State} from 'ts-fsrs';
import {coverage, reviewQueue, scheduler} from '../src/domain/flashcards';
import {assignTopic, createCard, loadCards, parseCard, saveReview} from '../src/storage/flashcards';
import {memoryVault} from './vault';

const project = 'xmind/ML';
const now = new Date('2026-01-01T12:00:00Z');
const topics = ['a', 'b', 'c'].map(id => ({id, title: id, level: 0, sources: []}));

void test('cards survive reload, topic reassignment and a rating without rewriting content', async () => {
	const {vault, files} = memoryVault();
	const question = 'Формула $R^2$?';
	const answer = '$$\nx^2\n$$\n\n![[media/img.png]]';
	const initial = await createCard(vault, project, question, answer);
	const text = initial.raw.replace('---', '---\ntags: [ml]').replaceAll('\n', '\r\n') + 'Личные заметки';
	files.set(initial.path, text);
	const card = parseCard(initial.path, text);
	const linked = await assignTopic(vault, card, 'a');
	assert.equal(linked.topic, 'a');
	const changed = await assignTopic(vault, linked, 'b');
	assert.equal(changed.topic, 'b');
	const unlinked = await assignTopic(vault, changed);
	assert.equal(unlinked.raw, text);
	const next = scheduler.next(card.schedule, now, Rating.Good).card;
	await saveReview(vault, unlinked, next);
	const {cards, errors} = await loadCards(vault, project);
	assert.deepEqual(errors, []);
	assert.equal(cards.length, 1);
	assert.equal(cards[0]!.question, question);
	assert.equal(cards[0]!.answer, answer.replaceAll('\n', '\r\n'));
	assert.deepEqual(cards[0]!.schedule, next);
	assert.equal(cards[0]!.raw.replace(/<!-- fsrs: .* -->/, '<!-- fsrs: null -->'), text);
});

void test('FSRS returns harder cards to the session, reserves later reviews and relearns lapses', async () => {
	const {vault} = memoryVault();
	const card = await createCard(vault, project, 'Q', 'A');
	const rated = (rating: Rating.Again | Rating.Hard | Rating.Good | Rating.Easy) =>
		({...card, schedule: scheduler.next(card.schedule, now, rating).card});
	const again = rated(Rating.Again);
	const hard = rated(Rating.Hard);
	const good = rated(Rating.Good);
	const easy = rated(Rating.Easy);
	const set = [easy, good, hard, again, card];
	assert.equal(easy.schedule.state, State.Review);
	assert.equal(again.schedule.due.getTime() - now.getTime(), 60_000);
	assert.deepEqual(reviewQueue(set, now), [card, again, hard, good]);
	const other = {...hard, id: 'other'};
	assert.deepEqual(reviewQueue([again, other], now, again.id), [other, again]);
	assert.deepEqual(reviewQueue(set, again.schedule.due), [again, card, hard, good]);
	assert.deepEqual(reviewQueue([easy], easy.schedule.due), [easy]);
	const graduate = scheduler.next(good.schedule, good.schedule.due, Rating.Good).card;
	assert.equal(graduate.state, State.Review);
	const lapse = scheduler.next(graduate, graduate.due, Rating.Again).card;
	assert.equal(lapse.state, State.Relearning);
	assert.equal(lapse.lapses, 1);
	assert.equal(reviewQueue([{...card, schedule: lapse}], graduate.due).length, 1);
});

void test('coverage counts each present topic once, including after reassignment', () => {
	const cards = [{topic: 'a'}, {topic: 'a'}, {topic: 'deleted'}, {}];
	assert.deepEqual(coverage(topics, cards), {covered: 1, total: 3, percent: 33.3});
	assert.equal(coverage(topics, [...cards, {topic: 'b'}]).percent, 66.7);
	assert.equal(coverage([], cards).percent, 0);
});

void test('reject stale answers, missing files, duplicate IDs and corrupt schedules independently', async () => {
	const {vault, files} = memoryVault();
	await assert.rejects(createCard(vault, project, ' ', 'A'));
	await assert.rejects(createCard(vault, project, 'Q', 'A\n## Ответ'));
	const card = await createCard(vault, project, 'Q', 'A', 'a');
	const changed = card.raw.replace('## Ответ', '## Ответ\n\nИзменено');
	files.set(card.path, changed);
	await assert.rejects(saveReview(vault, card, scheduler.next(card.schedule, now, Rating.Hard).card));
	assert.equal(files.get(card.path), changed);
	files.set(project + '/Flashcards/copy.md', changed);
	files.set(project + '/Flashcards/bad.md', changed.replace('fsrs: null', 'fsrs: {}'));
	const loaded = await loadCards(vault, project);
	assert.equal(loaded.errors.length, 2);
	assert.equal(loaded.cards.length, 1);
	files.delete(card.path);
	await assert.rejects(assignTopic(vault, card, 'b'));
});
