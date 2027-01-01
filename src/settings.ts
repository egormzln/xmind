import {App, PluginSettingTab, Setting} from 'obsidian';
import type LearningPlugin from './main';
import {checkedPath, within} from './domain/paths';
import {report} from './ui/controls';

export interface Settings {
	root: string;
	project: string;
}

export function loadSettings(data: Partial<Settings> | null): Settings {
	const root = checkedPath(data?.root || 'xmind');
	const project = data?.project || '';
	return {root, project: within(project, root) ? project : ''};
}

export class LearningSettings extends PluginSettingTab {
	constructor(app: App, private owner: LearningPlugin) {
		super(app, owner);
	}

	display() {
		this.containerEl.empty();
		let root = this.owner.settings.root;
		new Setting(this.containerEl)
			.setName('Папка учебных проектов')
			.setDesc('Путь внутри хранилища. Существующие файлы останутся на месте.')
			.addText(text => text.setValue(root).onChange(value => { root = value.trim(); }))
			.addButton(button => button.setButtonText('Применить').onClick(async () => {
				try {
					checkedPath(root);
					if (this.app.vault.getFileByPath(root)) throw new Error('Этот путь занят файлом.');
					await this.owner.select('', root);
					this.display();
				} catch (error) {
					report(error);
				}
			}));
	}
}
