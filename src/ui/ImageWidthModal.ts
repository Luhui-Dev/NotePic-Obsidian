import { App, Modal, Setting } from "obsidian";
import { t } from "../i18n";

export class ImageWidthModal extends Modal {
  constructor(app: App, private readonly width: number, private readonly apply: (width: number) => void) {
    super(app);
  }

  onOpen(): void {
    const texts = t().imageSize;
    this.setTitle(texts.custom);
    const form = this.contentEl.createEl("form");
    let input!: HTMLInputElement;
    new Setting(form).setName(texts.width).addText((text) => {
      input = text.inputEl;
      input.type = "number";
      input.min = "1";
      input.step = "1";
      input.required = true;
      input.setAttribute("aria-label", texts.width);
      text.setValue(String(Math.round(this.width)));
    });
    const submit = () => {
      if (!input.reportValidity()) return;
      const width = input.valueAsNumber;
      if (!Number.isSafeInteger(width) || width <= 0) return;
      this.close();
      this.apply(width);
    };
    new Setting(form)
      .addButton((button) => button.setButtonText(texts.cancel).onClick(() => this.close()))
      .addButton((button) => button.setButtonText(texts.apply).setCta().onClick(submit));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submit();
    });
    this.scope.register([], "Enter", () => {
      if (input.ownerDocument.activeElement !== input) return;
      submit();
      return false;
    });
    input.focus();
    input.select();
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
