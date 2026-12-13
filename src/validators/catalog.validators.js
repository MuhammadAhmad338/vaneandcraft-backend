import { z } from "zod";
import { boolish, imageAsset, objectId } from "./common.js";

export const categorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]*$/, "Use lowercase letters, numbers and dashes")
    .optional(),
  description: z.string().max(1000).optional(),
  image: imageAsset.nullable().optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.coerce.number().int().optional(),
});

const variant = z.object({
  size: z.string().trim().min(1).max(10),
  stock: z.coerce.number().int().min(0),
  sku: z.string().trim().max(60).optional(),
});

const productBase = z.object({
  name: z.string().trim().min(2).max(200),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]*$/)
    .optional(),
  sku: z.string().trim().min(2).max(60),
  description: z.string().max(10000).default(""),
  shortDescription: z.string().max(300).optional(),
  category: objectId,
  images: z.array(imageAsset).max(12).default([]),
  price: z.coerce.number().min(0),
  salePrice: z.coerce.number().min(0).nullable().optional(),
  variants: z.array(variant).max(30).default([]),
  attributes: z
    .array(z.object({ name: z.string().trim().min(1).max(60), value: z.string().trim().max(200) }))
    .default([]),
  material: z.string().max(200).optional(),
  isPublished: z.boolean().default(false),
  isFeatured: z.boolean().default(false),
  isNewArrival: z.boolean().default(false),
});

const refineProduct = (s) =>
  s
    .refine((p) => p.salePrice == null || p.price == null || p.salePrice < p.price, {
      message: "Sale price must be lower than the regular price",
      path: ["salePrice"],
    })
    .refine((p) => !p.variants || new Set(p.variants.map((v) => v.size)).size === p.variants.length, {
      message: "Each size can only be listed once",
      path: ["variants"],
    });

export const createProductSchema = refineProduct(productBase);
export const updateProductSchema = refineProduct(productBase.partial());

export const productQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(100).optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  size: z.string().trim().max(10).optional(),
  inStock: boolish.optional(),
  featured: boolish.optional(),
  newArrival: boolish.optional(),
  onSale: boolish.optional(),
  sort: z.enum(["newest", "price_asc", "price_desc", "best_selling", "rating", "name"]).optional(),
  // Admin only
  status: z.enum(["all", "published", "draft"]).optional(),
  stock: z.enum(["all", "low", "out"]).optional(),
  ids: z.string().max(3000).optional(),
});

export const reviewSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  title: z.string().trim().max(120).optional(),
  comment: z.string().trim().min(5).max(2000),
});

export const reviewModerationSchema = z.object({ status: z.enum(["approved", "rejected", "pending"]) });
