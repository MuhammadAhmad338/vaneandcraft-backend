import { z } from "zod";

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
export const idParam = z.object({ id: objectId });

/** Pakistani mobile: 03XXXXXXXXX or +923XXXXXXXXX (spaces/dashes allowed). */
export const pkPhone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .refine((v) => /^(\+92|0092|92|0)3\d{9}$/.test(v), "Enter a valid Pakistani mobile number, e.g. 03001234567");

export const PROVINCES = [
  "Punjab",
  "Sindh",
  "Khyber Pakhtunkhwa",
  "Balochistan",
  "Islamabad Capital Territory",
  "Gilgit-Baltistan",
  "Azad Jammu & Kashmir",
];

export const imageAsset = z.object({
  url: z.string().url(),
  publicId: z.string().optional(),
  alt: z.string().max(200).optional(),
});

export const boolish = z
  .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
  .transform((v) => v === true || v === "true" || v === "1");
