import { App, Modal, Setting } from "obsidian";
import { t } from "../i18n";

export class DeleteAssetsModal extends Modal {
  private confirmed = false;
  private resolveConfirmation: ((confirmed: boolean) => void) | null = null;

  constructor(app: App, private readonly count: number, private readonly size: string) {
    super(app);
  }

  confirm(): Promise<boolean> {
    return new Promise((resolve) => {
      this.resolveConfirmation = resolve;
      this.open();
    });
  }

  onOpen(): void {
    const T = t().panel.assets;
    this.setTitle(T.deleteTitle);
    this.contentEl.createEl("p", { text: T.confirm(this.count, this.size) });
    new Setting(this.contentEl)
      .addButton((button) => button.setButtonText(T.cancel).onClick(() => this.close()))
      .addButton((button) => button.setButtonText(T.delete).setWarning().onClick(() => {
        this.confirmed = true;
        this.close();
      }));
  }

  onClose(): void {
    this.contentEl.empty();
    this.resolveConfirmation?.(this.confirmed);
    this.resolveConfirmation = null;
    this.confirmed = false;
  }
}
