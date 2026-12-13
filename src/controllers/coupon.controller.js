import { CouponModel } from "../models/index.js";
import { CouponError, evaluateCoupon } from "../services/pricing.service.js";
import { ApiError } from "../utils/ApiError.js";

export async function listCoupons(_req, res) {
  res.json(await CouponModel.find().sort({ createdAt: -1 }).lean());
}

export async function createCoupon(req, res) {
  if (await CouponModel.exists({ code: req.body.code })) throw ApiError.conflict("This coupon code already exists");
  res.status(201).json(await CouponModel.create(req.body));
}

export async function updateCoupon(req, res) {
  const c = await CouponModel.findById(req.params.id);
  if (!c) throw ApiError.notFound("Coupon not found");
  c.set(req.body);
  if (c.discountType === "percentage" && c.value > 100)
    throw ApiError.badRequest("Percentage discounts cannot exceed 100%");
  await c.save();
  res.json(c);
}

export async function deleteCoupon(req, res) {
  const c = await CouponModel.findByIdAndDelete(req.params.id);
  if (!c) throw ApiError.notFound("Coupon not found");
  res.json({ ok: true });
}

/** POST /api/coupons/validate { code, subtotal } */
export async function validateCoupon(req, res) {
  const code = String(req.body.code ?? "").trim();
  const subtotal = Number(req.body.subtotal ?? 0);
  if (!code) throw ApiError.badRequest("Enter a coupon code");
  try {
    const { coupon, discount } = await evaluateCoupon(code, subtotal, req.user?.id, req.body.email);
    res.json({ valid: true, code: coupon.code, discountType: coupon.discountType, value: coupon.value, discount });
  } catch (e) {
    if (e instanceof CouponError) {
      res.status(400).json({ valid: false, message: e.message });
      return;
    }
    throw e;
  }
}
