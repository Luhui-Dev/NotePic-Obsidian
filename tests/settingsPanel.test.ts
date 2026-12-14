import { App, type Setting } from "obsidian";
import { expect, it, vi } from "vitest";
import { t } from "../src/i18n";
import type NotePicOssPlugin from "../src/main";
import { DEFAULT_SETTINGS, NotePicOssSettingTab } from "../src/settings";

it("orders upload settings and enables quality only while compression is on", async () => {
  const settings = { ...DEFAULT_SETTINGS, compress: false, quality: 84 };
  const plugin = { settings, saveSettings: vi.fn() } as unknown as NotePicOssPlugin;
  const [uploads] = new NotePicOssSettingTab(new App(), plugin).getSettingDefinitions();
  const S = t().settings;
  expect(uploads.items.map((item) => item.name)).toEqual([
    S.uploadOnPaste_name, S.processRemote_name, S.concurrency_name, S.compress_name, S.quality_name,
  ]);

  let changeCompression: ((enabled: boolean) => Promise<void>) | undefined;
  const toggle = {
    setValue: vi.fn().mockReturnThis(),
    onChange: (change: typeof changeCompression) => { changeCompression = change; },
  };
  uploads.items[3].render?.({
    addToggle: (configure: (input: typeof toggle) => void) => configure(toggle),
  } as unknown as Setting);

  const slider = {
    setLimits: vi.fn().mockReturnThis(),
    setValue: vi.fn().mockReturnThis(),
    setDynamicTooltip: vi.fn().mockReturnThis(),
    onChange: vi.fn(),
  };
  const qualityRow = {
    addSlider: (configure: (input: typeof slider) => void) => configure(slider),
    setDisabled: vi.fn().mockReturnThis(),
    setDesc: vi.fn(),
  };
  uploads.items[4].render?.(qualityRow as unknown as Setting);
  expect(qualityRow.setDisabled).toHaveBeenLastCalledWith(true);
  expect(qualityRow.setDesc).toHaveBeenLastCalledWith(S.quality_disabled);

  await changeCompression!(true);
  expect(settings.compress).toBe(true);
  expect(qualityRow.setDisabled).toHaveBeenLastCalledWith(false);
  expect(qualityRow.setDesc).toHaveBeenLastCalledWith(S.quality_desc);

  await changeCompression!(false);
  expect(qualityRow.setDisabled).toHaveBeenLastCalledWith(true);
  expect(settings.quality).toBe(84);
  expect(slider.setValue).toHaveBeenCalledOnce();
});
