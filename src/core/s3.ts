export type S3Addressing = "virtual" | "path";

export interface S3SigningConfig {
  accessKeyId: string;
  accessKeySecret: string;
  region: string;
  sessionToken: string;
}

const encoder = new TextEncoder();

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256(bytes: BufferSource): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", bytes));
}

async function hmac(key: BufferSource, message: string): Promise<ArrayBuffer> {
  const imported = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", imported, encoder.encode(message));
}

export function encodeS3Path(path: string): string {
  return path.split("/").map((segment) => encodeURIComponent(segment)
    .replace(/[!'()*]/g, (char) => "%" + char.charCodeAt(0).toString(16).toUpperCase())).join("/");
}

export async function signS3Request(
  config: S3SigningConfig,
  method: string,
  url: URL,
  headers: Record<string, string>,
  body?: ArrayBuffer,
  now = new Date(),
): Promise<Record<string, string>> {
  const timestamp = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = timestamp.slice(0, 8);
  const payloadHash = await sha256(body ?? new ArrayBuffer(0));
  const signed: Record<string, string> = {
    ...headers,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": timestamp,
  };
  if (config.sessionToken) signed["x-amz-security-token"] = config.sessionToken;

  // Host is signed here and supplied by Obsidian's HTTP transport.
  const canonicalHeaders: Record<string, string> = { ...signed, host: url.host };
  const names = Object.keys(canonicalHeaders).sort();
  const signedNames = names.join(";");
  const canonicalRequest = [
    method,
    url.pathname,
    "", // Object requests constructed by the uploader have no query string.
    names.map((name) => name + ":" + canonicalHeaders[name].trim().replace(/\s+/g, " ") + "\n").join(""),
    signedNames,
    payloadHash,
  ].join("\n");

  const scope = [date, config.region, "s3", "aws4_request"].join("/");
  const stringToSign = [
    "AWS4-HMAC-SHA256", timestamp, scope, await sha256(encoder.encode(canonicalRequest)),
  ].join("\n");

  const dateKey = await hmac(encoder.encode("AWS4" + config.accessKeySecret), date);
  const regionKey = await hmac(dateKey, config.region);
  const serviceKey = await hmac(regionKey, "s3");
  const signingKey = await hmac(serviceKey, "aws4_request");
  const signature = hex(await hmac(signingKey, stringToSign));
  signed.Authorization = "AWS4-HMAC-SHA256 Credential=" + config.accessKeyId + "/" + scope
    + ",SignedHeaders=" + signedNames + ",Signature=" + signature;
  return signed;
}
