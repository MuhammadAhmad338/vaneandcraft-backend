import mongoose from "mongoose";
import { MulterError } from "multer";
import { isProd } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

export function notFound(req, _res, next) {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof ApiError) {
    res.status(err.statusCode).json({ message: err.message, errors: err.errors });
    return;
  }
  if (err instanceof mongoose.Error.ValidationError) {
    const errors = {};
    for (const [k, v] of Object.entries(err.errors)) errors[k] = [v.message];
    res.status(400).json({ message: "Validation failed", errors });
    return;
  }
  if (err instanceof mongoose.Error.CastError) {
    res.status(400).json({ message: `Invalid ${err.path}` });
    return;
  }
  if (err instanceof MulterError) {
    res.status(400).json({ message: err.message });
    return;
  }
  if (typeof err === "object" && err && "code" in err && err.code === 11000) {
    const keyValue = err.keyValue ?? {};
    const field = Object.keys(keyValue)[0] ?? "field";
    res.status(409).json({ message: `A record with this ${field} already exists` });
    return;
  }
  if (err instanceof SyntaxError && "body" in err) {
    res.status(400).json({ message: "Malformed JSON body" });
    return;
  }
  console.error(err);
  res.status(500).json({ message: isProd ? "Something went wrong" : String(err?.message ?? err) });
}
