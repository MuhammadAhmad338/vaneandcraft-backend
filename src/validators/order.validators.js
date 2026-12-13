import { z } from "zod";
import { objectId, pkPhone, PROVINCES } from "./common.js";

export const cartLine = z.object({
  productId: objectId,
  size: z.string().trim().min(1).max(10),
  quantity: z.coerce.number().int().min(1).max(20),
});

export const quoteSchema = z.object({
  items: z.array(cartLine).max(50),
  couponCode: z.string().trim().toUpperCase().max(40).optional().or(z.literal("")),
});

export const createOrderSchema = z.object({
  items: z.array(cartLine).min(1, "Your cart is empty").max(50),
  couponCode: z.string().trim().toUpperCase().max(40).optional().or(z.literal("")),
  customer: z.object({
    fullName: z.string().trim().min(3, "Enter your full name").max(100),
    phone: pkPhone,
    email: z.string().trim().toLowerCase().email(),
  }),
  shippingAddress: z.object({
    province: z.enum(PROVINCES),
    city: z.string().trim().min(2).max(80),
    address: z.string().trim().min(10, "Please enter your complete address").max(500),
    postalCode: z
      .string()
      .trim()
      .regex(/^\d{5}$/, "Postal code must be 5 digits")
      .optional()
      .or(z.literal("")),
  }),
  notes: z.string().trim().max(500).optional(),
  paymentMethod: z.enum(["cod", "safepay"]),
  saveAddress: z.boolean().optional(),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(["pending", "confirmed", "processing", "shipped", "delivered", "cancelled", "returned"]),
  note: z.string().trim().max(500).optional(),
  courier: z.string().trim().max(80).optional(),
  trackingNumber: z.string().trim().max(80).optional(),
});

export const updateShippingSchema = z.object({
  courier: z.string().trim().max(80).optional(),
  trackingNumber: z.string().trim().max(80).optional(),
});

export const orderQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  q: z.string().trim().max(100).optional(),
  status: z.enum(["pending", "confirmed", "processing", "shipped", "delivered", "cancelled", "returned"]).optional(),
  paymentStatus: z.enum(["unpaid", "pending", "paid", "failed", "refunded"]).optional(),
  paymentMethod: z.enum(["cod", "safepay"]).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
});

export const trackOrderSchema = z.object({
  orderNumber: z.string().trim().toUpperCase().min(4).max(30),
  phone: pkPhone,
});

export const addressSchema = z.object({
  label: z.string().trim().max(40).optional(),
  fullName: z.string().trim().min(3).max(100),
  phone: pkPhone,
  province: z.enum(PROVINCES),
  city: z.string().trim().min(2).max(80),
  address: z.string().trim().min(10).max(500),
  postalCode: z
    .string()
    .trim()
    .regex(/^\d{5}$/)
    .optional()
    .or(z.literal("")),
  isDefault: z.boolean().optional(),
});
