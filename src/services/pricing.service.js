import { Types } from "mongoose";

import { CouponModel, OrderModel, ProductModel, getSettings } from "../models/index.js";

export function effectivePrice(p) {
  return p.salePrice != null && p.salePrice > 0 && p.salePrice < p.price ? p.salePrice : p.price;
}

const round = (n) => Math.round(n);

/** Merge duplicate lines (same product + size). */
export function normaliseLines(lines) {
  const map = new Map();
  for (const l of lines) {
    const key = `${l.productId}:${l.size}`;
    const prev = map.get(key);
    map.set(key, prev ? { ...prev, quantity: Math.min(20, prev.quantity + l.quantity) } : { ...l });
  }
  return [...map.values()];
}

export class CouponError extends Error {}

export async function evaluateCoupon(code, subtotal, userId, email) {
  const coupon = await CouponModel.findOne({ code: code.toUpperCase() });
  if (!coupon || !coupon.isActive) throw new CouponError("This coupon code is not valid");
  if (coupon.expiresAt && coupon.expiresAt.getTime() < Date.now()) throw new CouponError("This coupon has expired");
  if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit)
    throw new CouponError("This coupon has reached its usage limit");
  if (subtotal < coupon.minOrderAmount)
    throw new CouponError(
      `Add Rs ${(coupon.minOrderAmount - subtotal).toLocaleString("en-PK")} more to use this coupon`,
    );
  if (coupon.perUserLimit != null && (userId || email)) {
    const or = [];
    if (userId) or.push({ user: new Types.ObjectId(userId) });
    if (email) or.push({ "customer.email": email.toLowerCase() });
    const used = await OrderModel.countDocuments({ couponCode: coupon.code, status: { $ne: "cancelled" }, $or: or });
    if (used >= coupon.perUserLimit) throw new CouponError("You have already used this coupon");
  }
  let discount = coupon.discountType === "percentage" ? (subtotal * coupon.value) / 100 : coupon.value;
  if (coupon.maxDiscount != null && coupon.maxDiscount > 0) discount = Math.min(discount, coupon.maxDiscount);
  discount = round(Math.min(discount, subtotal));
  return { coupon, discount };
}

/**
 * Prices a cart entirely on the server. Never trust client-side prices.
 */
export async function quoteCart(rawLines, couponCode, ctx = {}) {
  const lines = normaliseLines(rawLines);
  const ids = [...new Set(lines.map((l) => l.productId))].filter((id) => Types.ObjectId.isValid(id));
  const products = await ProductModel.find({ _id: { $in: ids } })
    .select("name slug images price salePrice variants isPublished sku")
    .lean();
  const byId = new Map(products.map((p) => [String(p._id), p]));

  const items = [];
  for (const line of lines) {
    const p = byId.get(line.productId);
    if (!p) continue; // product deleted: silently drop from cart
    const variant = p.variants.find((v) => v.size === line.size);
    const stock = variant?.stock ?? 0;
    items.push({
      productId: line.productId,
      size: line.size,
      quantity: line.quantity,
      name: p.name,
      slug: p.slug,
      image: p.images[0]?.url,
      price: effectivePrice(p),
      originalPrice: p.price,
      stock,
      available: p.isPublished && !!variant && stock >= line.quantity,
    });
  }

  const settings = await getSettings();
  const subtotal = items.filter((i) => i.available).reduce((s, i) => s + i.price * i.quantity, 0);

  let discount = 0;
  let coupon = null;
  let couponError = null;
  if (couponCode) {
    try {
      const r = await evaluateCoupon(couponCode, subtotal, ctx.userId, ctx.email);
      discount = r.discount;
      coupon = { code: r.coupon.code, discountType: r.coupon.discountType, value: r.coupon.value };
    } catch (e) {
      if (!(e instanceof CouponError)) throw e;
      couponError = e.message;
    }
  }

  const afterDiscount = subtotal - discount;
  const shippingFee =
    subtotal === 0 || (settings.freeShippingThreshold > 0 && afterDiscount >= settings.freeShippingThreshold)
      ? 0
      : settings.shippingFee;
  const tax = settings.taxEnabled ? round((afterDiscount * settings.taxRate) / 100) : 0;
  const total = afterDiscount + shippingFee + tax;

  return {
    items,
    subtotal,
    discount,
    shippingFee,
    tax,
    total,
    coupon,
    couponError,
    freeShippingThreshold: settings.freeShippingThreshold,
  };
}
