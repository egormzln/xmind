import {debounce, Plugin} from 'obsidian';
import {moved, within} from './domain/paths';
import {observeVault} from './storage/events';
import {renameReferences} from './storage/rename';
import {LearningSettings, loadSettings, Settings} from './settings';
import {report} from './ui/controls';
import {LearningView, VIEW} from './ui/view';

export default class LearningPlugin extends Plugin {
	settings!: Settings;
	private renames = Promise.resolve();

	async onload() {
		try {
			this.settings = loadSettings(await this.loadData() as Partial<Settings> | null);
		} catch (error) {
			report(error);
			this.settings = loadSettings(null);
		}
		this.registerView(VIEW, leaf => new LearningView(leaf, this));
		const open = () => { void this.openProjects().catch(report); };
		this.addCommand({id: 'open-learning-projects', name: 'Открыть учебные проекты', callback: open});
		this.addRibbonIcon('graduation-cap', 'Учебные проекты', open);
		this.addSettingTab(new LearningSettings(this.app, this));
		this.register(() => this.refresh.cancel());
		observeVault(this, this.app.vault, () => this.settings.root, this.refresh, (before, after) => {
			this.renames = this.renames.then(() => this.rename(before, after)).catch(report);
		});
	}

	private async rename(before: string, after: string) {
		const {root, project} = this.settings;
		if (within(root, before) || within(project, before)) {
			await this.select(moved(project, before, after), moved(root, before, after));
		} else {
			await renameReferences(this.app.vault, root, before, after);
		}
	}

	private refresh = debounce(() => {
		for (const {view} of this.app.workspace.getLeavesOfType(VIEW)) {
			if (view instanceof LearningView) void view.refresh().catch(report);
		}
	}, 120, true);

	async select(project: string, root = this.settings.root) {
		this.settings = {project, root};
		this.refresh();
		await this.saveData(this.settings);
	}

	private async openProjects() {
		const {workspace} = this.app;
		let leaf = workspace.getLeavesOfType(VIEW)[0];
		if (!leaf) {
			leaf = workspace.getLeaf('tab');
			await leaf.setViewState({type: VIEW, active: true});
		}
		await workspace.revealLeaf(leaf);
	}
}
