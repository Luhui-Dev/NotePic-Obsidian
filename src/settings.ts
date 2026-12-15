import { App, Notice, PluginSettingTab, Setting } from "obsidian";
import type NotePicOssPlugin from "./main";
import { parseStorageUrl, Uploader, type UploaderConfig } from "./core/uploader";
import { getS3Preset, getS3Profile, S3_PRESETS, type S3Profile, type S3Provider } from "./storagePresets";
import { PROTOCOL_VERSION } from "./protocol";
import { t } from "./i18n";

export interface NotePicOssSettings {
  storageBackend: "aliyun" | "s3";
  s3Provider: S3Provider;
  s3Profiles: Partial<Record<S3Provider, S3Profile>>;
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
  storageBackend: "s3",
  s3Provider: "aws",
  s3Profiles: {},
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

export function restoreSettings(data: Partial<NotePicOssSettings> | null): NotePicOssSettings {
  const settings = { ...DEFAULT_SETTINGS, ...data };
  // Before storageBackend was saved, these fields belonged to Alibaba Cloud OSS.
  if (data?.storageBackend === undefined && [
    settings.accessKeyId, settings.accessKeySecret, settings.endpoint,
    settings.bucket, settings.prefix, settings.customDomain,
  ].some((value) => value?.trim())) {
    settings.storageBackend = "aliyun";
  }
  return settings;
}

export function buildUploaderConfig(s: NotePicOssSettings): UploaderConfig {
  const provider = s.s3Provider;
  const profile = s.storageBackend === "s3" ? getS3Profile(provider, s.s3Profiles[provider]) : null;
  const storage = profile ?? s;
  const config: UploaderConfig = {
    accessKeyId: (storage.accessKeyId ?? "").trim(),
    accessKeySecret: (storage.accessKeySecret ?? "").trim(),
    endpoint: (storage.endpoint ?? "").trim(),
    bucket: (storage.bucket ?? "").trim(),
    prefix: (storage.prefix ?? "").trim().replace(/^\/+|\/+$/g, ""),
    customDomain: (storage.customDomain ?? "").trim().replace(/^\/+|\/+$/g, ""),
  };
  if (profile) {
    const region = profile.region.trim();
    if (!config.endpoint && /^[a-z0-9-]+$/.test(region)) {
      config.endpoint = getS3Preset(provider).endpoint?.(region) ?? "";
    }
    if (profile.addressing) {
      config.s3 = { region, addressing: profile.addressing, sessionToken: profile.sessionToken.trim() };
    }
  }
  return config;
}

export function validateConfig(s: NotePicOssSettings): string | null {
  const V = t().validation;
  const config = buildUploaderConfig(s);
  if (!config.accessKeyId) return V.accessKeyId;
  if (!config.accessKeySecret) return V.accessKeySecret;
  if (s.storageBackend === "s3") {
    const profile = getS3Profile(s.s3Provider, s.s3Profiles[s.s3Provider]);
    if (!/^[a-z0-9-]+$/.test(profile.region.trim())) return V.s3Region;
    if (!config.s3 || (s.s3Provider === "aliyun" && config.s3.addressing !== "virtual")) {
      return V.s3Addressing;
    }
    if (s.s3Provider === "cloudflare" && !config.customDomain) return V.s3PublicBase;
    if (config.prefix.split("/").some((segment) => segment === "." || segment === "..")) return V.s3Prefix;
  }
  if (!config.endpoint) return V.endpoint;
  if (!config.bucket) return V.bucket;
  if (config.s3) {
    let endpoint: URL;
    try { endpoint = parseStorageUrl(config.endpoint); } catch { return V.s3Endpoint; }
    if (!/^[a-z0-9][a-z0-9.-]*[a-z0-9]$|^[a-z0-9]$/.test(config.bucket)) return V.s3Bucket;
    if (config.s3.addressing === "virtual" && (endpoint.hostname.includes(":") || /^\d+\.\d+\.\d+\.\d+$/.test(endpoint.hostname))) {
      return V.s3Addressing;
    }
    if (config.customDomain) {
      try { parseStorageUrl(config.customDomain); } catch { return V.s3PublicBase; }
    }
  }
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
    const s3 = this.plugin.settings.storageBackend === "s3";
    const provider = this.plugin.settings.s3Provider;
    const preset = getS3Preset(provider);
    const profile = getS3Profile(provider, this.plugin.settings.s3Profiles[provider]);
    const publicBaseDescriptions: Partial<Record<S3Provider, string>> = {
      aliyun: S.s3AliyunPublicBase,
      cloudflare: S.s3R2PublicBase,
    };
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

    const saveProfile = <K extends keyof S3Profile>(key: K, value: S3Profile[K]) => {
      const profiles = this.plugin.settings.s3Profiles;
      const current = getS3Profile(provider, profiles[provider]);
      return save("s3Profiles", { ...profiles, [provider]: { ...current, [key]: value } });
    };

    const s3Text = (
      key: Exclude<keyof S3Profile, "addressing">,
      name: string, desc: string, placeholder = "",
      { required = false, masked = false } = {},
    ): SettingRow => ({
      name,
      desc,
      render: (setting) => {
        if (required) setting.nameEl.createSpan({ text: "*", cls: "mdoss-required" });
        setting.addText((input) => {
          if (masked) input.inputEl.type = "password";
          input.setPlaceholder(placeholder).setValue(profile[key]).onChange((value) => saveProfile(key, value));
        });
      },
    });

    let qualitySetting: Setting | undefined;
    const updateQualitySetting = (compress: boolean) => {
      qualitySetting?.setDisabled(!compress).setDesc(compress ? S.quality_desc : S.quality_disabled);
    };

    const toggle = (key: "uploadOnPaste" | "compress" | "processRemote", name: string, desc: string): SettingRow => ({
      name,
      desc,
      render: (setting) => {
        setting.addToggle((input) => input
          .setValue(this.plugin.settings[key])
          .onChange((value) => {
            if (key === "compress") updateQualitySetting(value);
            return save(key, value);
          }));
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
        if (key === "quality") {
          qualitySetting = setting;
          updateQualitySetting(this.plugin.settings.compress);
        }
      },
    });

    return [
      {
        type: "group",
        heading: S.section_upload,
        items: [
          toggle("uploadOnPaste", S.uploadOnPaste_name, S.uploadOnPaste_desc),
          toggle("processRemote", S.processRemote_name, S.processRemote_desc),
          slider("concurrency", S.concurrency_name, S.concurrency_desc, 8),
          toggle("compress", S.compress_name, S.compress_desc),
          slider("quality", S.quality_name, S.quality_desc, 100),
        ],
      },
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
          {
            name: S.storageBackend,
            render: (setting) => {
              setting.addDropdown((input) => input
                .addOption("s3", S.s3Storage)
                .addOption("aliyun", S.aliyunStorage)
                .setValue(this.plugin.settings.storageBackend)
                .onChange(async (value) => {
                  const saved = save("storageBackend", value as NotePicOssSettings["storageBackend"]);
                  this.display();
                  await saved;
                }));
            },
          },
          ...(s3 ? [
            {
              name: S.s3Provider,
              render: (setting: Setting) => setting.addDropdown((input) => {
                for (const id of Object.keys(S3_PRESETS) as S3Provider[]) {
                  input.addOption(id, id === "custom" ? S.s3Custom : S.s3ProviderNames[id]);
                }
                input.setValue(provider).onChange(async (value) => {
                  const saved = save("s3Provider", value as S3Provider);
                  this.display();
                  await saved;
                });
              }),
            },
            s3Text("accessKeyId", S.accessKeyId_name, S.s3AccessKeyDesc, "", { required: true, masked: true }),
            s3Text("accessKeySecret", S.accessKeySecret_name, "", "", { required: true, masked: true }),
            s3Text("sessionToken", S.s3SessionToken, S.s3SessionTokenDesc, "", { masked: true }),
            s3Text("region", S.s3Region, S.s3RegionDesc, preset.regionExample, { required: true }),
            s3Text("endpoint", S.endpoint_name, preset.endpoint ? S.s3AutoEndpoint : S.s3Endpoint,
              preset.endpointExample ?? preset.endpoint?.(preset.regionExample), { required: !preset.endpoint }),
            s3Text("bucket", S.bucket_name, provider === "tencent" ? S.s3TencentBucket : S.s3Bucket,
              provider === "custom" ? "" : "my-bucket", { required: true }),
            {
              name: S.s3Addressing,
              render: (setting: Setting) => {
                setting.nameEl.createSpan({ text: "*", cls: "mdoss-required" });
                setting.addDropdown((input) => {
                  if (provider === "aliyun") {
                    input.addOption("virtual", S.s3VirtualAddressing).setValue("virtual").setDisabled(true);
                    return;
                  }
                  input.addOption("", S.s3SelectAddressing)
                    .addOption("virtual", S.s3VirtualAddressing)
                    .addOption("path", S.s3PathAddressing)
                    .setValue(profile.addressing)
                    .onChange((value) => saveProfile("addressing", value as S3Profile["addressing"]));
                });
              },
            },
            s3Text("prefix", S.prefix_name, S.prefix_desc),
            s3Text("customDomain", S.s3PublicBase, publicBaseDescriptions[provider] ?? S.s3PublicBaseDesc,
              "", { required: provider === "cloudflare" }),
          ] : [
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
          ]),
        ],
      },
      {
        type: "group",
        heading: S.section_connection,
        items: [
          {
            name: S.test_name,
            desc: s3 ? S.s3TestDesc : S.test_desc,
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

  hide(): void {
    this.plugin.refreshImagePanels();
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
    const s3 = this.plugin.settings.storageBackend === "s3";
    container.createEl("p", { text: s3 ? S.s3Permissions : S.safety_ram });
    container.createEl("p", { text: S.safety_storage });
    const cors = container.createEl("p");
    cors.appendText(s3 ? S.s3CorsPrefix : S.safety_cors_prefix);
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
