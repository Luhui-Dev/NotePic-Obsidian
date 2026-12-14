import { webcrypto } from "node:crypto";
import { requestUrl } from "obsidian";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signS3Request } from "../src/core/s3";
import { Uploader } from "../src/core/uploader";
import { buildUploaderConfig, DEFAULT_SETTINGS, restoreSettings, validateConfig } from "../src/settings";
import { getS3Profile, S3_PRESETS } from "../src/storagePresets";

vi.mock("obsidian", async (load) => ({
  ...(await load<typeof import("obsidian")>()),
  requestUrl: vi.fn(),
}));

beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
  vi.mocked(requestUrl).mockReset();
});

afterEach(() => { vi.unstubAllGlobals(); });

function response(status: number) {
  return { status, text: "", headers: {}, json: null, arrayBuffer: new ArrayBuffer(0) };
}

describe("S3-compatible storage", () => {
  const credentials = { accessKeyId: "example-id", accessKeySecret: "example-secret" };
  const profile = getS3Profile("custom", {
    ...credentials,
    endpoint: "http://127.0.0.1:9000/s3",
    region: "us-east-1",
    bucket: "photos",
    prefix: "测试 /a!'",
    addressing: "path",
    sessionToken: "example-token",
    customDomain: "https://cdn.example.test/images",
  });
  const settings = {
    ...DEFAULT_SETTINGS,
    storageBackend: "s3" as const,
    s3Provider: "custom" as const,
    s3Profiles: { custom: profile },
  };

  it("matches the published AWS header-authentication example", async () => {
    const result = await signS3Request({
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
      accessKeySecret: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      region: "us-east-1",
      sessionToken: "",
    }, "GET", new URL("https://examplebucket.s3.amazonaws.com/test.txt"), { range: "bytes=0-9" },
    undefined, new Date("2013-05-24T00:00:00.000Z"));

    expect(result.Authorization).toMatch(/Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/);
  });

  it("orders the presets and keeps a new custom profile blank", () => {
    expect(Object.keys(S3_PRESETS)).toEqual(["aws", "aliyun", "tencent", "cloudflare", "volcengine", "backblaze", "custom"]);
    expect(Object.values(getS3Profile("custom"))).toEqual(Array(9).fill(""));
    expect(getS3Profile("cloudflare")).toMatchObject({ region: "auto", addressing: "path" });
    expect(buildUploaderConfig({
      ...settings, s3Provider: "aws", s3Profiles: { aws: { ...getS3Profile("aws"), region: "cn-north-1" } },
    }).endpoint).toBe("https://s3.cn-north-1.amazonaws.com.cn");
    expect(buildUploaderConfig({
      ...settings, s3Provider: "aws",
    })).toMatchObject({ accessKeyId: "", accessKeySecret: "", endpoint: "" });
  });

  it("defaults to S3 and honors an explicitly saved backend", () => {
    expect(restoreSettings(null).storageBackend).toBe("s3");
    expect(restoreSettings({ quality: 70 }).storageBackend).toBe("s3");
    expect(restoreSettings({ ...credentials, storageBackend: "s3" }).storageBackend).toBe("s3");
    expect(restoreSettings({ storageBackend: "aliyun" }).storageBackend).toBe("aliyun");
  });

  it("preserves the legacy backend and link format for existing settings", () => {
    const config = buildUploaderConfig(restoreSettings({
      ...credentials, endpoint: "https://oss-cn-hangzhou.aliyuncs.com", bucket: "images",
    }));
    expect(config.s3).toBeUndefined();
    expect(new Uploader(config).buildUrl("a.png")).toBe("https://images.oss-cn-hangzhou.aliyuncs.com/a.png");
  });

  it("signs HEAD and PUT and separates the gateway path from the public CDN URL", async () => {
    vi.mocked(requestUrl).mockResolvedValueOnce(response(404)).mockResolvedValue(response(200));
    expect(validateConfig(settings)).toBeNull();
    const uploader = new Uploader(buildUploaderConfig(settings));
    const bytes = new Uint8Array([1, 2, 3]);
    const uploaded = await uploader.upload(bytes, ".png");
    const calls = vi.mocked(requestUrl).mock.calls.map(([request]) => request);
    const path = "%E6%B5%8B%E8%AF%95%20/a%21%27/039058c6f2c0cb492c533b0a.png";
    expect(uploaded).toBe("https://cdn.example.test/images/" + path);
    expect(calls).toMatchObject([
      { url: "http://127.0.0.1:9000/s3/photos/" + path, method: "HEAD" },
      { url: "http://127.0.0.1:9000/s3/photos/" + path, method: "PUT", headers: {
        "content-type": "image/png",
        "x-amz-security-token": "example-token",
        Authorization: expect.stringContaining("/us-east-1/s3/aws4_request"),
      } },
    ]);
    expect(uploader.isOwnUrl(uploaded)).toBe(true);
    expect(uploader.isOwnUrl("http://127.0.0.1:9000/s3/photos/" + path)).toBe(true);
    expect(uploader.isOwnUrl("https://cdn.example.test/images-other/" + path)).toBe(false);
    expect(uploader.isOwnUrl("https://cdn.example.test.other/images/" + path)).toBe(false);
    expect(await uploader.upload(bytes, "png")).toBe(uploaded);
    expect(requestUrl).toHaveBeenCalledTimes(3);
  });

  it("uploads an Alibaba Cloud OSS object through its S3-compatible endpoint", async () => {
    const aliyun = getS3Profile("aliyun", {
      ...credentials,
      bucket: "images",
      region: "cn-hangzhou",
      customDomain: "https://oss-cdn.example.test/images",
    });
    const ossSettings = {
      ...settings,
      s3Provider: "aliyun" as const,
      s3Profiles: { aliyun },
      accessKeyId: "native-oss-key",
    };
    expect(validateConfig(ossSettings)).toBeNull();
    expect(validateConfig({ ...ossSettings, s3Profiles: { aliyun: { ...aliyun, addressing: "path" } } }))
      .not.toBeNull();
    const uploader = new Uploader(buildUploaderConfig(ossSettings));
    vi.mocked(requestUrl).mockResolvedValueOnce(response(404)).mockResolvedValueOnce(response(200));
    const key = "039058c6f2c0cb492c533b0a.png";
    expect(await uploader.upload(new Uint8Array([1, 2, 3]), "png"))
      .toBe("https://oss-cdn.example.test/images/" + key);
    const url = "https://images.s3.oss-cn-hangzhou.aliyuncs.com/" + key;
    expect(vi.mocked(requestUrl).mock.calls).toMatchObject([
      [{ url, method: "HEAD", headers: {
        Authorization: expect.stringMatching(/^AWS4-HMAC-SHA256 Credential=example-id\/\d{8}\/cn-hangzhou\/s3\/aws4_request/),
      } }],
      [{ url, method: "PUT", headers: {
        "x-amz-content-sha256": "039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81",
      } }],
    ]);
  });

  it("uses virtual-hosted addressing and deletes a probe if its read check fails", async () => {
    const config = buildUploaderConfig({
      ...settings,
      s3Provider: "tencent",
      s3Profiles: { tencent: getS3Profile("tencent", { ...credentials, bucket: "images-1250000000", region: "ap-guangzhou" }) },
    });
    const uploader = new Uploader(config);
    expect(uploader.buildUrl("a.png")).toBe("https://images-1250000000.cos.ap-guangzhou.myqcloud.com/a.png");
    vi.mocked(requestUrl)
      .mockResolvedValueOnce(response(404))
      .mockResolvedValueOnce(response(200))
      .mockResolvedValueOnce(response(500))
      .mockResolvedValueOnce(response(204));
    await expect(uploader.probe()).rejects.toThrow("500");
    expect(vi.mocked(requestUrl).mock.calls.map(([request]) => typeof request === "string" ? "" : request.method))
      .toEqual(["HEAD", "PUT", "HEAD", "DELETE"]);
  });
});
