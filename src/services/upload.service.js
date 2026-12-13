import { cloudinary } from "../config/cloudinary.js";
import { cloudinaryEnabled, env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

export async function uploadImage(buffer, subfolder) {
  if (!cloudinaryEnabled) {
    throw new ApiError(
      503,
      "Image uploads need Cloudinary credentials in the backend .env. You can paste image URLs instead.",
    );
  }
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: `${env.CLOUDINARY_FOLDER}/${subfolder}`,
        resource_type: "image",
        transformation: [{ width: 2000, height: 2000, crop: "limit", quality: "auto", fetch_format: "auto" }],
      },
      (err, result) => {
        if (err || !result) return reject(err ?? new Error("Upload failed"));
        resolve({ url: result.secure_url, publicId: result.public_id });
      },
    );
    stream.end(buffer);
  });
}

export async function deleteImage(publicId) {
  if (!publicId || !cloudinaryEnabled) return;
  try {
    await cloudinary.uploader.destroy(publicId);
  } catch (e) {
    console.warn("Cloudinary delete failed", publicId, e);
  }
}
