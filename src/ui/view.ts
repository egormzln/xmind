import {DropdownComponent, ItemView, WorkspaceLeaf} from 'obsidian';
import type LearningPlugin from '../main';
import {boardFormat} from '../storage/board';
import {tryLoad} from '../storage/document';
import {loadCards} from '../storage/flashcards';
import {renderCards, StudySession} from './flashcards';
import {loadMap} from '../storage/topics';
import {projects, createProject, MAP, BOARD} from '../storage/projects';
import {renderBoard} from './board';
import {Panel, Form} from './controls';
import {openFile, renderFiles} from './files';
import {renderMap, TreeState} from './map';

export const VIEW = 'xmind-learning-projects';
const sections = ['Materials', 'Learning Map', 'Board', 'Notes', 'Flashcards'] as const;

export class LearningView extends ItemView {
	private section: typeof sections[number] = 'Learning Map';
	private panel = this.addChild(new Panel());
	private project = '';
	private study = new StudySession();
	private tree: TreeState = {search: '', collapsed: new Set()};

	constructor(leaf: WorkspaceLeaf, private owner: LearningPlugin) {
		super(leaf);
		this.icon = 'graduation-cap';
	}

	getViewType() { return VIEW; }
	getDisplayText() { return 'Учебные проекты'; }

	protected async onOpen() {
		this.contentEl.addClass('lp-view');
		await this.refresh();
	}

	async refresh() {
		const {root, project: last} = this.owner.settings;
		const {vault} = this.app;
		const paths = projects(vault, root);
		const project = paths.includes(last) ? last : paths[0] ?? '';
		const sameProject = this.project === project;
		const scrollTop = sameProject ? this.contentEl.scrollTop : 0;
		const scrollLeft = sameProject ? this.contentEl.querySelector('.lp-board')?.scrollLeft ?? 0 : 0;
		if (!sameProject) {
			this.tree = {search: '', collapsed: new Set()};
			this.study = new StudySession();
		}
		this.project = project;
		this.removeChild(this.panel);
		const panel = this.panel = this.addChild(new Panel());
		this.contentEl.empty();
		const bar = this.contentEl.createDiv('lp-row lp-nav');
		if (project) {
			const select = new DropdownComponent(bar);
			select.selectEl.setAttribute('aria-label', 'Проект');
			for (const path of paths) select.addOption(path, path.slice(root.length + 1));
			select.setValue(project).onChange(value => void panel.run(() => this.owner.select(value)));
		}
		panel.button(bar, 'Создать проект', () => {
			const dialog = new Form(this.app, 'Новый учебный проект');
			const name = dialog.text('Название');
			dialog.submit('Создать', async () => {
				const path = await createProject(vault, root, name.value.trim());
				await this.owner.select(path, root);
			});
		}, project ? 'plus' : undefined);
		if (!project) {
			this.contentEl.createEl('p', {text: 'Нет проектов в папке ' + root});
			return;
		}
		for (const section of sections) {
			const button = panel.button(bar, section, async () => {
				this.contentEl.scrollTop = 0;
				this.section = section;
				await this.refresh();
			});
			button.buttonEl.toggleClass('is-active', section === this.section);
		}

		if (this.section === 'Materials' || this.section === 'Notes') {
			renderFiles(this.app, panel, this.contentEl, project, this.section);
			this.contentEl.scrollTop = scrollTop;
			return;
		}
		if (this.section === 'Flashcards') {
			const [map, {cards, errors}] = await Promise.all([
				this.study.active ? undefined : loadMap(this.app, project),
				loadCards(vault, project),
			]);
			if (panel !== this.panel) return;
			if (map instanceof Error) errors.push(map.message);
			for (const text of errors) this.contentEl.createEl('p', {text, cls: 'lp-error'});
			renderCards(this.app, panel, this.contentEl, project, cards,
				map instanceof Error ? [] : map?.items ?? [], this.study, () => this.refresh());
			this.contentEl.scrollTop = this.study.active ? 0 : scrollTop;
			return;
		}
		const isMap = this.section === 'Learning Map';
		const file = isMap ? MAP : BOARD;
		panel.button(bar, 'Открыть Markdown', () => openFile(this.app, project, file), 'file-text');
		const [map, board] = await Promise.all([
			loadMap(this.app, project),
			tryLoad(vault, project + '/' + BOARD, boardFormat),
		]);
		if (panel !== this.panel) return;
		for (const result of [map, board]) {
			if (result instanceof Error) this.contentEl.createEl('p', {text: result.message, cls: 'lp-error'});
		}
		if (isMap && !(map instanceof Error)) {
			renderMap(this.app, panel, this.contentEl, project, map, this.tree, board instanceof Error ? undefined : board);
		}
		if (!isMap && !(board instanceof Error)) {
			renderBoard(this.app, panel, this.contentEl, project, board, map instanceof Error ? [] : map.items);
			const grid = this.contentEl.querySelector('.lp-board');
			if (grid) grid.scrollLeft = scrollLeft;
		}
		this.contentEl.scrollTop = scrollTop;
	}
}
