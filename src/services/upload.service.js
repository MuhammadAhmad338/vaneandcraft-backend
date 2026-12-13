import crypto from "node:crypto";
import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { s3, s3PublicBase } from "../config/s3.js";
import { env, s3Enabled } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

export const UPLOAD_FOLDERS = ["products", "categories", "branding"];

/**
 * Identifies an image from its first bytes rather than trusting the browser's MIME type,
 * so only real JPEG, PNG, WebP, AVIF or GIF files reach the public bucket.
 */
function sniffImage(buf) {
  const ascii = (start, end) => buf.subarray(start, end).toString("latin1");
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: "jpg", type: "image/jpeg" };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return { ext: "png", type: "image/png" };
  if (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a") return { ext: "gif", type: "image/gif" };
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { ext: "webp", type: "image/webp" };
  if (ascii(4, 8) === "ftyp" && ["avif", "avis"].includes(ascii(8, 12))) return { ext: "avif", type: "image/avif" };
  return null;
}

/** Uploads one image to S3 and returns the asset stored on products, categories and settings. */
export async function uploadImage(buffer, folder) {
  if (!s3Enabled || !s3) {
    throw new ApiError(
      503,
      "Image uploads need S3 settings (S3_BUCKET, AWS_REGION and AWS keys) in the backend .env. You can paste image URLs instead.",
    );
  }
  if (!UPLOAD_FOLDERS.includes(folder)) throw ApiError.badRequest("Unknown upload folder");
  const kind = sniffImage(buffer);
  if (!kind) throw ApiError.badRequest("That file isn't a JPEG, PNG, WebP, AVIF or GIF image");

  const now = new Date();
  const month = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const key = `${env.S3_PREFIX}/${folder}/${month}/${crypto.randomUUID()}.${kind.ext}`;

  try {
    await s3.send(
      new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: key,
        Body: buffer,
        ContentType: kind.type,
        // Keys are unique per upload, so browsers and CDNs may cache them forever.
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );
  } catch (e) {
    console.error("[s3] upload failed:", e.name, e.message);
    throw new ApiError(502, "The image couldn't be uploaded to storage. Please try again.");
  }
  return { url: `${s3PublicBase}/${key}`, publicId: key };
}

// Only objects this store uploaded may be deleted: <prefix>/<folder>/<yyyy>/<mm>/<uuid>.<ext>
const OWN_KEY = () =>
  new RegExp(`^${env.S3_PREFIX}/(${UPLOAD_FOLDERS.join("|")})/\\d{4}/\\d{2}/[0-9a-f-]{36}\\.(jpg|png|gif|webp|avif)$`);

/** Deletes an uploaded image. Ignores pasted URLs and anything outside the store's own upload folders. */
export async function deleteImage(publicId) {
  if (!publicId || !s3Enabled || !s3 || !OWN_KEY().test(publicId)) return;
  try {
    await s3.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: publicId }));
  } catch (e) {
    console.warn("[s3] delete failed:", publicId, e.name, e.message);
  }
}
