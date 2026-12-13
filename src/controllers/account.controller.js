import { AddressModel, OrderModel } from "../models/index.js";
import { ApiError } from "../utils/ApiError.js";
import { getPagination, paginated } from "../utils/pagination.js";
import { normalisePhone } from "./order.controller.js";

export async function myOrders(req, res) {
  const { page, limit, skip } = getPagination(req.query, 10, 50);
  const filter = { user: req.user.id };
  const [items, total] = await Promise.all([
    OrderModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    OrderModel.countDocuments(filter),
  ]);
  res.json(paginated(items, total, page, limit));
}

export async function listAddresses(req, res) {
  res.json(await AddressModel.find({ user: req.user.id }).sort({ isDefault: -1, createdAt: -1 }).lean());
}

async function clearDefault(userId) {
  await AddressModel.updateMany({ user: userId }, { isDefault: false });
}

export async function createAddress(req, res) {
  const count = await AddressModel.countDocuments({ user: req.user.id });
  if (count >= 10) throw ApiError.badRequest("You can save up to 10 addresses");
  const isDefault = req.body.isDefault || count === 0;
  if (isDefault) await clearDefault(req.user.id);
  const a = await AddressModel.create({
    ...req.body,
    phone: normalisePhone(req.body.phone),
    isDefault,
    user: req.user.id,
  });
  res.status(201).json(a);
}

export async function updateAddress(req, res) {
  const a = await AddressModel.findOne({ _id: req.params.id, user: req.user.id });
  if (!a) throw ApiError.notFound("Address not found");
  if (req.body.isDefault) await clearDefault(req.user.id);
  a.set({ ...req.body, phone: normalisePhone(req.body.phone) });
  await a.save();
  res.json(a);
}

export async function deleteAddress(req, res) {
  const a = await AddressModel.findOneAndDelete({ _id: req.params.id, user: req.user.id });
  if (!a) throw ApiError.notFound("Address not found");
  if (a.isDefault) {
    const next = await AddressModel.findOne({ user: req.user.id }).sort({ createdAt: -1 });
    if (next) {
      next.isDefault = true;
      await next.save();
    }
  }
  res.json({ ok: true });
}
