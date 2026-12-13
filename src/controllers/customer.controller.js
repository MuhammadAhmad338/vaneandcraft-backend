import { Types } from "mongoose";
import { AddressModel, OrderModel, UserModel } from "../models/index.js";
import { ApiError } from "../utils/ApiError.js";
import { getPagination, paginated } from "../utils/pagination.js";
import { escapeRegex } from "../utils/slugify.js";

export async function listCustomers(req, res) {
  const { page, limit, skip } = getPagination(req.query, 20);
  const filter = { role: "customer" };
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ name: rx }, { email: rx }, { phone: rx }];
  }
  if (req.query.blocked === "true") filter.isBlocked = true;

  const [users, total] = await Promise.all([
    UserModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    UserModel.countDocuments(filter),
  ]);
  const stats = await OrderModel.aggregate([
    { $match: { user: { $in: users.map((u) => u._id) } } },
    {
      $group: {
        _id: "$user",
        orders: { $sum: 1 },
        spent: {
          $sum: { $cond: [{ $in: ["$status", ["cancelled", "returned"]] }, 0, "$total"] },
        },
        lastOrderAt: { $max: "$createdAt" },
      },
    },
  ]);
  const byUser = new Map(stats.map((s) => [String(s._id), s]));
  const items = users.map((u) => {
    const { password: _p, tokenVersion: _v, ...rest } = u;
    void _p;
    void _v;
    const s = byUser.get(String(u._id));
    return { ...rest, orderCount: s?.orders ?? 0, totalSpent: s?.spent ?? 0, lastOrderAt: s?.lastOrderAt ?? null };
  });
  res.json(paginated(items, total, page, limit));
}

export async function getCustomer(req, res) {
  const user = await UserModel.findOne({ _id: req.params.id, role: "customer" }).lean();
  if (!user) throw ApiError.notFound("Customer not found");
  const [orders, addresses, totals] = await Promise.all([
    OrderModel.find({ user: user._id }).sort({ createdAt: -1 }).limit(100).lean(),
    AddressModel.find({ user: user._id }).lean(),
    OrderModel.aggregate([
      { $match: { user: new Types.ObjectId(String(user._id)), status: { $nin: ["cancelled", "returned"] } } },
      { $group: { _id: null, spent: { $sum: "$total" }, count: { $sum: 1 } } },
    ]),
  ]);
  const { password: _p, tokenVersion: _v, ...safe } = user;
  void _p;
  void _v;
  res.json({ ...safe, orders, addresses, totalSpent: totals[0]?.spent ?? 0, completedOrders: totals[0]?.count ?? 0 });
}

export async function setCustomerBlocked(req, res) {
  const user = await UserModel.findOne({ _id: req.params.id, role: "customer" });
  if (!user) throw ApiError.notFound("Customer not found");
  user.isBlocked = req.body.isBlocked;
  if (user.isBlocked) user.tokenVersion += 1; // kill active sessions
  await user.save();
  res.json({ ok: true, isBlocked: user.isBlocked });
}
