import { z } from "zod";

// An empty `KEY=` line in .env means "not set".
const optional = (type) => z.preprocess((v) => (v === "" ? undefined : v), type.optional());

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  // Interface to listen on. Use 127.0.0.1 on a server so only the local proxy can reach the API.
  HOST: optional(z.string()),
  CLIENT_URL: z.string().url().default("http://localhost:3000"),
  API_URL: z.string().url().default("http://localhost:4000"),
  MONGODB_URI: z.string().min(1).default("mongodb://127.0.0.1:27017/vaneandcraft"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  JWT_EXPIRES_IN: z.string().default("7d"),
  COOKIE_NAME: z.string().default("vc_token"),
  // Image uploads go to an S3 bucket. Access keys are optional on AWS hosts that provide an IAM role.
  AWS_REGION: optional(z.string()),
  AWS_ACCESS_KEY_ID: optional(z.string()),
  AWS_SECRET_ACCESS_KEY: optional(z.string()),
  S3_BUCKET: optional(z.string()),
  S3_PREFIX: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z
      .string()
      .regex(/^[a-z0-9][a-z0-9-]*$/, "Lowercase letters, numbers and dashes")
      .default("vaneandcraft"),
  ),
  // Optional public base URL for images, e.g. a CloudFront domain. Defaults to the bucket's own URL.
  S3_PUBLIC_URL: optional(z.string().url()),
  // Optional: an S3-compatible service instead of AWS (Cloudflare R2, DigitalOcean Spaces, MinIO).
  S3_ENDPOINT: optional(z.string().url()),
  SAFEPAY_ENV: z.enum(["sandbox", "production"]).default("sandbox"),
  SAFEPAY_API_KEY: z.string().optional(),
  SAFEPAY_SECRET_KEY: z.string().optional(),
  SAFEPAY_WEBHOOK_SECRET: z.string().optional(),
  // Outgoing email (password reset, new-order alerts). Resend is used when RESEND_API_KEY is set;
  // otherwise any SMTP account works (Gmail app password, Brevo, your host).
  RESEND_API_KEY: optional(z.string()),
  // Who gets an email for every new order: comma-separated list. Falls back to the store's contact email.
  ORDER_NOTIFICATION_EMAILS: optional(z.string()),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  SEED_ADMIN_EMAIL: z.string().email().default("admin@vaneandcraft.pk"),
  SEED_ADMIN_PASSWORD: z.string().min(8).default("ChangeMe!2026"),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment configuration:");
  for (const issue of parsed.error.issues) console.error(`  ${issue.path.join(".")}: ${issue.message}`);
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";
export const s3Enabled = Boolean(env.S3_BUCKET && env.AWS_REGION);
export const safepayEnabled = Boolean(env.SAFEPAY_API_KEY && env.SAFEPAY_SECRET_KEY);
export const emailProvider = env.RESEND_API_KEY ? "resend" : env.SMTP_HOST ? "smtp" : null;
export const emailEnabled = Boolean(emailProvider && env.EMAIL_FROM);
