import { z } from "zod";
import { NewsletterModel } from "../models/index.js";
import { ApiError } from "../utils/ApiError.js";

export async function subscribe(req, res) {
  const parsed = z.object({ email: z.string().trim().toLowerCase().email() }).safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest("Please enter a valid email address");
  await NewsletterModel.updateOne({ email: parsed.data.email }, { $setOnInsert: parsed.data }, { upsert: true });
  res.status(201).json({ ok: true, message: "You're subscribed. Welcome to the club!" });
}
