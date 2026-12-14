import { App, Notice, PluginSettingTab, Setting } from "obsidian";
import type NotePicOssPlugin from "./main";
import { Uploader } from "./core/uploader";
import { PROTOCOL_VERSION } from "./protocol";
import { t } from "./i18n";

export interface NotePicOssSettings {
  accessKeyId: string;
  accessKeySecret: string;
  endpoint: string;
  bucket: string;
  prefix: string;
  customDomain: string;

  uploadOnPaste: boolean;
  compress: boolean;
  quality: number;
  processRemote: boolean;
  concurrency: number;
  /** Preference used exclusively by the right-side panel's batch upload. */
  panelDeleteLocalAfterUpload: boolean;
}

export const DEFAULT_SETTINGS: NotePicOssSettings = {
  accessKeyId: "",
  accessKeySecret: "",
  endpoint: "",
  bucket: "",
  prefix: "",
  customDomain: "",
  uploadOnPaste: false,
  compress: true,
  quality: 85,
  processRemote: false,
  concurrency: 3,
  panelDeleteLocalAfterUpload: false,
};

export function buildUploaderConfig(s: NotePicOssSettings) {
  return {
    accessKeyId: s.accessKeyId.trim(),
    accessKeySecret: s.accessKeySecret.trim(),
    endpoint: s.endpoint.trim(),
    bucket: s.bucket.trim(),
    prefix: s.prefix.trim().replace(/^\/+|\/+$/g, ""),
    customDomain: s.customDomain.trim().replace(/^\/+|\/+$/g, ""),
  };
}

export function validateConfig(s: NotePicOssSettings): string | null {
  const V = t().validation;
  if (!s.accessKeyId.trim()) return V.accessKeyId;
  if (!s.accessKeySecret.trim()) return V.accessKeySecret;
  if (!s.endpoint.trim()) return V.endpoint;
  if (!s.bucket.trim()) return V.bucket;
  return null;
}

// The pinned Obsidian SDK predates the 1.13 declarative settings API.
interface SettingRow {
  name: string;
  desc?: string;
  searchable?: boolean;
  render?: (setting: Setting) => void;
}

interface SettingGroup {
  type: "group";
  heading: string;
  items: SettingRow[];
}

export class NotePicOssSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    private readonly plugin: NotePicOssPlugin,
  ) {
    super(app, plugin);
  }

  getSettingDefinitions(): SettingGroup[] {
    const S = t().settings;
    const save = async <K extends keyof NotePicOssSettings>(key: K, value: NotePicOssSettings[K]) => {
      this.plugin.settings[key] = value;
      await this.plugin.saveSettings();
    };

    const text = (
      key: "accessKeyId" | "accessKeySecret" | "endpoint" | "bucket" | "prefix" | "customDomain",
      name: string,
      desc: string,
      placeholder: string,
      { required = false, masked = false } = {},
    ): SettingRow => ({
      name,
      desc,
      render: (setting) => {
        if (required) setting.nameEl.createSpan({ text: "*", cls: "mdoss-required" });
        setting.addText((input) => {
          if (masked) input.inputEl.type = "password";
          input
            .setPlaceholder(placeholder)
            .setValue(this.plugin.settings[key])
            .onChange((value) => save(key, value));
        });
      },
    });

    const toggle = (key: "uploadOnPaste" | "compress" | "processRemote", name: string, desc: string): SettingRow => ({
      name,
      desc,
      render: (setting) => {
        setting.addToggle((input) => input
          .setValue(this.plugin.settings[key])
          .onChange((value) => save(key, value)));
      },
    });

    const slider = (key: "quality" | "concurrency", name: string, desc: string, max: number): SettingRow => ({
      name,
      desc,
      render: (setting) => {
        setting.addSlider((input) => input
          .setLimits(1, max, 1)
          .setValue(this.plugin.settings[key])
          .setDynamicTooltip()
          .onChange((value) => save(key, value)));
      },
    });

    return [
      {
        type: "group",
        heading: S.section_credentials,
        items: [
          {
            name: "",
            searchable: false,
            render: ({ descEl }) => {
              const hint = descEl.createDiv({ cls: "mdoss-required-hint" });
              hint.appendText(S.required_hint_prefix);
              hint.createSpan({ text: "*", cls: "mdoss-required" });
              hint.appendText(S.required_hint);
            },
          },
          text("accessKeyId", S.accessKeyId_name, S.accessKeyId_desc, S.accessKeyId_name, {
            required: true, masked: true,
          }),
          text("accessKeySecret", S.accessKeySecret_name, S.accessKeySecret_desc, S.accessKeySecret_name, {
            required: true, masked: true,
          }),
          text("endpoint", S.endpoint_name, S.endpoint_desc, "https://oss-cn-hangzhou.aliyuncs.com", { required: true }),
          text("bucket", S.bucket_name, S.bucket_desc, "my-bucket", { required: true }),
          text("prefix", S.prefix_name, S.prefix_desc, "markdown"),
          text("customDomain", S.customDomain_name, S.customDomain_desc, "cdn.example.com"),
        ],
      },
      {
        type: "group",
        heading: S.section_upload,
        items: [
          toggle("uploadOnPaste", S.uploadOnPaste_name, S.uploadOnPaste_desc),
          toggle("compress", S.compress_name, S.compress_desc),
          slider("quality", S.quality_name, S.quality_desc, 100),
          toggle("processRemote", S.processRemote_name, S.processRemote_desc),
          slider("concurrency", S.concurrency_name, S.concurrency_desc, 8),
        ],
      },
      {
        type: "group",
        heading: S.section_connection,
        items: [
          {
            name: S.test_name,
            desc: S.test_desc,
            render: (setting) => this.renderConnectionTest(setting),
          },
        ],
      },
      {
        type: "group",
        heading: S.section_safety,
        items: [
          {
            name: "",
            searchable: false,
            render: ({ descEl }) => this.renderSafetyNotes(descEl),
          },
        ],
      },
    ];
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    for (const group of this.getSettingDefinitions()) {
      new Setting(containerEl).setName(group.heading).setHeading();
      for (const row of group.items) {
        const setting = new Setting(containerEl).setName(row.name).setDesc(row.desc ?? "");
        row.render?.(setting);
      }
    }
  }

  private renderConnectionTest(setting: Setting): void {
    const { settings: S, notice: N } = t();
    setting.addButton((button) =>
      button.setButtonText(S.test_button).onClick(async () => {
        const err = validateConfig(this.plugin.settings);
        if (err) {
          new Notice(N.validationFailed(err));
          return;
        }
        button.setDisabled(true).setButtonText(S.test_running);
        try {
          const uploader = new Uploader(buildUploaderConfig(this.plugin.settings));
          await uploader.probe();
          new Notice(N.connectionOk);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          new Notice(N.connectionFailed(msg), 12000);
        } finally {
          button.setDisabled(false).setButtonText(S.test_button);
        }
      }),
    );
  }

  private renderSafetyNotes(container: HTMLElement): void {
    const S = t().settings;
    container.createEl("p", { text: S.safety_ram });
    container.createEl("p", { text: S.safety_storage });
    const cors = container.createEl("p");
    cors.appendText(S.safety_cors_prefix);
    cors.createEl("code", { text: "app://obsidian.md" });
    cors.appendText(S.safety_cors_origin_and);
    cors.createEl("code", { text: "*" });
    cors.appendText(S.safety_cors_methods);
    cors.createEl("code", { text: "PUT, GET, HEAD, DELETE" });
    cors.appendText(S.safety_cors_headers);
    cors.createEl("code", { text: "*" });
    cors.appendText(S.safety_cors_suffix);
    container.createDiv({ text: S.protocolVersion(PROTOCOL_VERSION) });
  }
}
