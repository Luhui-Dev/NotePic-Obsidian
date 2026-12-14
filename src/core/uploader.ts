// Aliyun OSS and S3-compatible uploads share the NotePic object-key convention:
//   key = `${prefix}/${sha256(data)[:24]}${ext}`  (prefix is optional)
//   short-circuit via headObject(key)

import { requestUrl } from "obsidian";
import { sha256Hex24 } from "../util/hash";
import { t } from "../i18n";
import { encodeS3Path, signS3Request, type S3Addressing } from "./s3";

export interface UploaderConfig {
  accessKeyId: string;
  accessKeySecret: string;
  endpoint: string;
  bucket: string;
  prefix: string;       // may be empty; never starts/ends with "/"
  customDomain: string; // may be empty
  s3?: {
    region: string;
    sessionToken: string;
    addressing: S3Addressing;
  };
}

const MIME: Record<string, string> = {
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".tif": "image/tiff", ".tiff": "image/tiff",
  ".ico": "image/x-icon",
};

function hostFromEndpoint(endpoint: string): string {
  return endpoint.replace(/^https?:\/\//, "").replace(/\/+$/, "");
}

// A base URL may include a path for an S3 gateway or a public CDN.
export function parseStorageUrl(value: string): URL {
  const url = new URL(/^https?:\/\//i.test(value) ? value : "https://" + value);
  if (!url.hostname || url.username || url.password || /[?#\\]/.test(value)
      || (/^[a-z][a-z0-9+.-]*:\/\//i.test(value) && !/^https?:\/\//i.test(value))) {
    throw new Error("Invalid storage URL");
  }
  // Keep any existing escaped path segments, but normalize their hex case for SigV4.
  url.pathname = url.pathname.replace(/%[0-9a-f]{2}/gi, (escape) => escape.toUpperCase()).replace(/\/+$/, "");
  return url;
}

export class Uploader {
  constructor(public readonly config: UploaderConfig) {}

  private buildKey(hash: string, ext: string): string {
    const e = ext.startsWith(".") ? ext.toLowerCase() : "." + ext.toLowerCase();
    const filename = `${hash}${e}`;
    return this.config.prefix ? `${this.config.prefix}/${filename}` : filename;
  }

  buildUrl(key: string): string {
    if (this.config.s3) {
      return this.s3ObjectUrl(key, this.config.customDomain).href;
    }
    if (this.config.customDomain) {
      let d = this.config.customDomain;
      if (!/^https?:\/\//.test(d)) d = "https://" + d;
      return `${d}/${key}`;
    }
    const host = hostFromEndpoint(this.config.endpoint);
    return `https://${this.config.bucket}.${host}/${key}`;
  }

  private requestUrlForKey(key: string): string {
    const host = hostFromEndpoint(this.config.endpoint);
    return `https://${this.config.bucket}.${host}/${encodeObjectKey(key)}`;
  }

  private s3ObjectUrl(key: string, publicBase = ""): URL {
    const { bucket, endpoint, s3 } = this.config;
    const url = parseStorageUrl(publicBase || endpoint);
    const path = url.pathname.replace(/\/+$/, "");
    if (!publicBase && s3?.addressing === "virtual") {
      const hostname = bucket + "." + url.hostname;
      url.hostname = hostname;
      if (url.hostname !== hostname) throw new Error("Invalid virtual-hosted S3 bucket or endpoint");
    }
    const bucketPath = !publicBase && s3?.addressing === "path" ? "/" + encodeS3Path(bucket) : "";
    url.pathname = path + bucketPath + "/" + encodeS3Path(key);
    return url;
  }

  isOwnUrl(url: string): boolean {
    if (!url) return false;
    if (this.config.s3) {
      try {
        const target = new URL(url);
        const matches = (base: URL) => target.origin === base.origin && target.pathname.startsWith(base.pathname);
        return matches(this.s3ObjectUrl("", this.config.customDomain)) || matches(this.s3ObjectUrl(""));
      } catch {
        return false;
      }
    }
    if (this.config.customDomain && url.includes(this.config.customDomain)) return true;
    const host = hostFromEndpoint(this.config.endpoint);
    return url.includes(`${this.config.bucket}.`) && url.includes(host);
  }

  /** Upload bytes; returns the public URL. Idempotent — headObject short-circuits. */
  async upload(bytes: Uint8Array, ext: string): Promise<string> {
    const hash = await sha256Hex24(bytes);
    const key = this.buildKey(hash, ext);

    if (!(await this.exists(key))) {
      const normalised = ext.startsWith(".") ? ext.toLowerCase() : "." + ext.toLowerCase();
      const headers: Record<string, string> = {};
      const mime = MIME[normalised];
      if (mime) headers["Content-Type"] = mime;
      await this.request("PUT", key, headers, toArrayBuffer(bytes));
    }

    return this.buildUrl(key);
  }

  private async exists(key: string): Promise<boolean> {
    try {
      await this.request("HEAD", key);
      return true;
    } catch (error) {
      const { status, code } = error as { status?: number; code?: string };
      if (status === 404 || code === "NoSuchKey") return false;
      if (this.config.s3 && status === 403) {
        throw new Error(t().reason.s3HeadForbidden);
      }
      throw error;
    }
  }

  /** Verify object access and clean up even if the read check fails. */
  async probe(): Promise<void> {
    const nonce = crypto.getRandomValues(new Uint32Array(4)).join("-");
    const prefix = this.config.prefix ? this.config.prefix + "/" : "";
    const key = prefix + ".notepic-probe-" + nonce;
    if (this.config.s3) {
      // S3 must report a missing object as 404 for the upload deduplication check.
      if (await this.exists(key)) throw new Error(t().reason.s3ProbeExists);
    }
    await this.request("PUT", key, { "Content-Type": "text/plain" }, new Uint8Array([0x4f]).buffer);
    try {
      await this.request("HEAD", key);
    } finally {
      await this.request("DELETE", key);
    }
  }

  private async request(
    method: "HEAD" | "PUT" | "DELETE",
    key: string,
    headers: Record<string, string> = {},
    body?: ArrayBuffer,
  ): Promise<void> {
    const { s3, accessKeyId, accessKeySecret } = this.config;
    let url: string;
    let signedHeaders: Record<string, string>;
    if (s3) {
      const target = this.s3ObjectUrl(key);
      const lowerCaseHeaders = Object.fromEntries(Object.entries(headers)
        .map(([name, value]) => [name.toLowerCase(), value]));
      signedHeaders = await signS3Request({ ...s3, accessKeyId, accessKeySecret },
        method, target, lowerCaseHeaders, body);
      url = target.href;
    } else {
      signedHeaders = { ...headers, Date: new Date().toUTCString() };
      signedHeaders.Authorization = await this.authorization(method, key, signedHeaders);
      url = this.requestUrlForKey(key);
    }
    const response = await requestUrl({
      url,
      method,
      headers: signedHeaders,
      body,
      throw: false,
    });

    if (response.status >= 200 && response.status < 300) return;
    throw ossError(response.status, response.text);
  }

  private async authorization(
    method: "HEAD" | "PUT" | "DELETE",
    key: string,
    headers: Record<string, string>,
  ): Promise<string> {
    const contentType = headers["Content-Type"] ?? "";
    const canonicalResource = `/${this.config.bucket}/${key}`;
    const stringToSign = [
      method,
      "",
      contentType,
      headers.Date,
      canonicalResource,
    ].join("\n");
    const signature = await hmacSha1Base64(this.config.accessKeySecret, stringToSign);
    return `OSS ${this.config.accessKeyId}:${signature}`;
  }
}

function encodeObjectKey(key: string): string {
  return key.split("/").map(encodeURIComponent).join("/");
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  return buf;
}

async function hmacSha1Base64(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return base64(new Uint8Array(signature));
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function ossError(status: number, body: string): Error & { status?: number; code?: string } {
  const code = extractXmlTag(body, "Code");
  const message = extractXmlTag(body, "Message") || t().reason.ossRequestFailed(status);
  const error = new Error(message) as Error & { status?: number; code?: string };
  error.status = status;
  if (code) error.code = code;
  return error;
}

function extractXmlTag(xml: string, tag: string): string {
  const match = new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(xml);
  return match?.[1] ?? "";
}
