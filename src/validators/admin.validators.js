import { z } from "zod";
import { imageAsset, objectId } from "./common.js";
import { newPassword, withPasswordPolicy } from "./password.js";

export const couponSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{3,40}$/, "3–40 characters: letters, numbers, - or _"),
    description: z.string().max(300).optional(),
    discountType: z.enum(["percentage", "fixed"]),
    value: z.coerce.number().positive(),
    minOrderAmount: z.coerce.number().min(0).default(0),
    maxDiscount: z.coerce.number().min(0).nullable().optional(),
    expiresAt: z.coerce.date().nullable().optional(),
    usageLimit: z.coerce.number().int().min(1).nullable().optional(),
    perUserLimit: z.coerce.number().int().min(1).nullable().optional(),
    isActive: z.boolean().default(true),
  })
  .refine((c) => c.discountType !== "percentage" || c.value <= 100, {
    message: "Percentage discounts cannot exceed 100%",
    path: ["value"],
  });

export const couponUpdateSchema = z.object({
  description: z.string().max(300).optional(),
  discountType: z.enum(["percentage", "fixed"]).optional(),
  value: z.coerce.number().positive().optional(),
  minOrderAmount: z.coerce.number().min(0).optional(),
  maxDiscount: z.coerce.number().min(0).nullable().optional(),
  expiresAt: z.coerce.date().nullable().optional(),
  usageLimit: z.coerce.number().int().min(1).nullable().optional(),
  perUserLimit: z.coerce.number().int().min(1).nullable().optional(),
  isActive: z.boolean().optional(),
});

export const inventoryAdjustSchema = z.object({
  productId: objectId,
  size: z.string().trim().min(1).max(10),
  mode: z.enum(["set", "adjust"]),
  quantity: z.coerce.number().int(),
  reason: z.enum(["manual_adjustment", "restock"]).default("manual_adjustment"),
  note: z.string().trim().max(300).optional(),
});

export const settingsSchema = z
  .object({
    storeName: z.string().trim().min(2).max(80),
    tagline: z.string().max(200),
    logo: imageAsset.nullable(),
    contactEmail: z.string().email().or(z.literal("")),
    contactPhone: z.string().max(30),
    whatsappNumber: z
      .string()
      .regex(/^\d{10,15}$/, "Digits only, with country code, e.g. 923001234567")
      .or(z.literal("")),
    address: z.string().max(300),
    social: z.object({
      instagram: z.string().url().or(z.literal("")).optional(),
      facebook: z.string().url().or(z.literal("")).optional(),
      tiktok: z.string().url().or(z.literal("")).optional(),
      youtube: z.string().url().or(z.literal("")).optional(),
    }),
    shippingFee: z.coerce.number().min(0),
    freeShippingThreshold: z.coerce.number().min(0),
    returnPolicy: z.string().max(5000),
    exchangePolicy: z.string().max(5000),
    deliveryInfo: z.string().max(2000),
    taxEnabled: z.boolean(),
    taxRate: z.coerce.number().min(0).max(100),
    announcement: z.object({
      enabled: z.boolean(),
      text: z.string().max(200),
      link: z.string().max(300).optional(),
    }),
    lowStockThreshold: z.coerce.number().int().min(0).max(1000),
  })
  .partial();

export const staffSchema = withPasswordPolicy(
  z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().toLowerCase().email(),
    password: newPassword,
    role: z.enum(["super_admin", "admin", "order_manager", "inventory_manager"]),
  }),
);

export const staffUpdateSchema = z.object({
  role: z.enum(["super_admin", "admin", "order_manager", "inventory_manager"]).optional(),
  isBlocked: z.boolean().optional(),
});

export const blockSchema = z.object({ isBlocked: z.boolean() });

export const analyticsQuerySchema = z.object({
  range: z.enum(["today", "7d", "30d", "year", "custom"]).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
});
