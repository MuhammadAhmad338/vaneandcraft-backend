import multer from "multer";
import { ApiError } from "../utils/ApiError.js";

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => {
    if (/^image\/(jpeg|png|webp|avif|gif)$/.test(file.mimetype)) cb(null, true);
    else cb(ApiError.badRequest("Only JPEG, PNG, WebP, AVIF or GIF images are allowed"));
  },
});
