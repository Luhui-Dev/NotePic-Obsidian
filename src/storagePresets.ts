import type { S3Addressing } from "./core/s3";

interface Preset {
  regionExample: string;
  region?: string;
  endpointExample?: string;
  endpoint?: (region: string) => string;
  addressing?: S3Addressing;
}

export const S3_PRESETS = {
  aws: {
    regionExample: "us-east-1",
    addressing: "virtual",
    endpoint: (region) => "https://s3." + region + (region.startsWith("cn-") ? ".amazonaws.com.cn" : ".amazonaws.com"),
  },
  aliyun: {
    regionExample: "cn-hangzhou",
    addressing: "virtual",
    endpoint: (region) => "https://s3.oss-" + region + ".aliyuncs.com",
  },
  tencent: {
    regionExample: "ap-guangzhou",
    addressing: "virtual",
    endpoint: (region) => "https://cos." + region + ".myqcloud.com",
  },
  cloudflare: {
    regionExample: "auto",
    region: "auto",
    addressing: "path",
    endpointExample: "https://<account-id>.r2.cloudflarestorage.com",
  },
  volcengine: {
    regionExample: "cn-beijing",
    addressing: "virtual",
    endpoint: (region) => "https://tos-s3-" + region + ".volces.com",
  },
  backblaze: {
    regionExample: "us-west-004",
    addressing: "path",
    endpoint: (region) => "https://s3." + region + ".backblazeb2.com",
  },
  custom: {
    regionExample: "",
  },
} satisfies Record<string, Preset>;

export type S3Provider = keyof typeof S3_PRESETS;

export interface S3Profile {
  accessKeyId: string;
  accessKeySecret: string;
  sessionToken: string;
  endpoint: string;
  region: string;
  bucket: string;
  prefix: string;
  customDomain: string;
  addressing: S3Addressing | "";
}

export function getS3Preset(provider: S3Provider): Preset {
  return S3_PRESETS[provider];
}

export function getS3Profile(provider: S3Provider, profile?: Partial<S3Profile>): S3Profile {
  const preset = getS3Preset(provider);
  return {
    accessKeyId: "",
    accessKeySecret: "",
    sessionToken: "",
    endpoint: "",
    region: preset.region ?? "",
    bucket: "",
    prefix: "",
    customDomain: "",
    addressing: preset.addressing ?? "",
    ...profile,
  };
}
