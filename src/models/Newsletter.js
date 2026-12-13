import { Schema, model } from "mongoose";

const newsletterSchema = new Schema(
  { email: { type: String, required: true, unique: true, lowercase: true, trim: true } },
  { timestamps: true },
);

export const NewsletterModel = model("NewsletterSubscriber", newsletterSchema);
