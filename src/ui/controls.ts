import {App, ButtonComponent, Component, Modal, Notice, Setting} from 'obsidian';

export function report(error: unknown) {
	new Notice(error instanceof Error ? error.message : String(error));
}

export type Action = () => void | Promise<void>;

export class Panel extends Component {
	button(parent: HTMLElement, label: string, action: Action, icon?: string) {
		const button = new ButtonComponent(parent);
		if (icon) {
			button.setIcon(icon).setTooltip(label);
			button.buttonEl.setAttribute('aria-label', label);
			button.buttonEl.addClass('lp-icon');
		} else button.setButtonText(label);
		this.registerDomEvent(button.buttonEl, 'click', () => {
			void this.run(action);
		});
		return button;
	}

	async run(action: Action) {
		try {
			await action();
		} catch (error) {
			report(error);
		}
	}
}

export class Form extends Modal {
	constructor(app: App, title: string) {
		super(app);
		this.setTitle(title);
	}

	text(label: string, initial = '') {
		const field = new Setting(this.contentEl).setName(label);
		const input = field.controlEl.createEl('input', {type: 'text'});
		input.value = initial;
		input.setAttribute('aria-label', label);
		return input;
	}

	submit(label: string, save: Action, danger = false) {
		new Setting(this.contentEl).addButton(button => {
			if (danger) button.setWarning();
			else button.setCta();
			button.setButtonText(label).onClick(async () => {
				button.setDisabled(true);
				try {
					await save();
					this.close();
				} catch (error) {
					report(error);
				} finally {
					button.setDisabled(false);
				}
			});
		});
		this.open();
	}

	onClose() {
		this.contentEl.empty();
	}
}
