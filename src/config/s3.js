import { S3Client } from "@aws-sdk/client-s3";
import { env, s3Enabled } from "./env.js";

/**
 * S3 client for image uploads. With AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY set, those keys are used;
 * otherwise the SDK's default chain applies (e.g. an IAM role when running on AWS).
 */
export const s3 = s3Enabled
  ? new S3Client({
      region: env.AWS_REGION,
      ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT, forcePathStyle: true } : {}),
      credentials:
        env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY
          ? { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY }
          : undefined,
    })
  : null;

/** Base URL that uploaded images are served from (no trailing slash). */
export const s3PublicBase = (
  env.S3_PUBLIC_URL ??
  (env.S3_ENDPOINT
    ? `${env.S3_ENDPOINT.replace(/\/+$/, "")}/${env.S3_BUCKET}`
    : `https://${env.S3_BUCKET}.s3.${env.AWS_REGION}.amazonaws.com`)
).replace(/\/+$/, "");
