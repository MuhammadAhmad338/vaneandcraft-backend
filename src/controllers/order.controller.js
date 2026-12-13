import { CartModel, OrderModel, PaymentModel } from "../models/index.js";
import { notifyNewOrder } from "../services/notification.service.js";
import { createOrder, updateOrderStatus } from "../services/order.service.js";
import { ApiError } from "../utils/ApiError.js";
import { toCsv } from "../utils/csv.js";
import { getPagination, paginated } from "../utils/pagination.js";
import { escapeRegex } from "../utils/slugify.js";

/** Normalise a PK number to 03XXXXXXXXX for comparisons. */
export function normalisePhone(p) {
  const d = p.replace(/\D/g, "");
  if (d.startsWith("0092")) return `0${d.slice(4)}`;
  if (d.startsWith("92")) return `0${d.slice(2)}`;
  return d;
}

export async function placeOrder(req, res) {
  const body = { ...req.body, customer: { ...req.body.customer, phone: normalisePhone(req.body.customer.phone) } };
  const order = await createOrder(body, req.user?.id);
  if (req.user) await CartModel.updateOne({ user: req.user.id }, { $set: { items: [], couponCode: null } });
  res.status(201).json({
    order: order.toJSON(),
    // Lets guests (and the confirmation page) view this order without logging in.
    accessToken: order.accessToken,
  });
  // After responding, so the customer never waits on (or fails because of) the alert email.
  void notifyNewOrder(order);
}

function buildAdminFilter(q) {
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.paymentStatus) filter.paymentStatus = q.paymentStatus;
  if (q.paymentMethod) filter.paymentMethod = q.paymentMethod;
  if (q.from || q.to) {
    const range = {};
    if (q.from) range.$gte = new Date(String(q.from));
    if (q.to) {
      const to = new Date(String(q.to));
      to.setHours(23, 59, 59, 999);
      range.$lte = to;
    }
    filter.createdAt = range;
  }
  if (q.q) {
    const raw = String(q.q).trim();
    const rx = new RegExp(escapeRegex(raw), "i");
    const digits = raw.replace(/\D/g, "");
    const or = [{ orderNumber: rx }, { "customer.fullName": rx }, { "customer.email": rx }];
    if (digits.length >= 4) or.push({ "customer.phone": new RegExp(escapeRegex(normalisePhone(digits).slice(-10))) });
    filter.$or = or;
  }
  return filter;
}

export async function listOrders(req, res) {
  const q = req.validatedQuery ?? {};
  const { page, limit, skip } = getPagination(q, 20);
  const filter = buildAdminFilter(q);
  const [items, total] = await Promise.all([
    OrderModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    OrderModel.countDocuments(filter),
  ]);
  res.json(paginated(items, total, page, limit));
}

export async function exportOrdersCsv(req, res) {
  const filter = buildAdminFilter(req.validatedQuery ?? {});
  const orders = await OrderModel.find(filter).sort({ createdAt: -1 }).limit(10_000).lean();
  const rows = orders.map((o) => ({
    orderNumber: o.orderNumber,
    date: o.createdAt,
    status: o.status,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    name: o.customer.fullName,
    phone: o.customer.phone,
    email: o.customer.email,
    province: o.shippingAddress.province,
    city: o.shippingAddress.city,
    address: o.shippingAddress.address,
    items: o.items.map((i) => `${i.name} (${i.size}) x${i.quantity}`).join("; "),
    subtotal: o.subtotal,
    discount: o.discount,
    shipping: o.shippingFee,
    tax: o.tax,
    total: o.total,
    coupon: o.couponCode ?? "",
    courier: o.courier ?? "",
    tracking: o.trackingNumber ?? "",
  }));
  const csv = toCsv(rows, [
    { key: "orderNumber", label: "Order #" },
    { key: "date", label: "Date" },
    { key: "status", label: "Status" },
    { key: "paymentMethod", label: "Payment Method" },
    { key: "paymentStatus", label: "Payment Status" },
    { key: "name", label: "Customer" },
    { key: "phone", label: "Phone" },
    { key: "email", label: "Email" },
    { key: "province", label: "Province" },
    { key: "city", label: "City" },
    { key: "address", label: "Address" },
    { key: "items", label: "Items" },
    { key: "subtotal", label: "Subtotal (PKR)" },
    { key: "discount", label: "Discount (PKR)" },
    { key: "shipping", label: "Shipping (PKR)" },
    { key: "tax", label: "Tax (PKR)" },
    { key: "total", label: "Total (PKR)" },
    { key: "coupon", label: "Coupon" },
    { key: "courier", label: "Courier" },
    { key: "tracking", label: "Tracking #" },
  ]);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="orders-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(`﻿${csv}`);
}

/**
 * GET /api/orders/:id
 * Staff with orders:read see any order; customers see their own; guests need ?token=<accessToken>.
 * :id may be the Mongo id or the order number.
 */
export async function getOrder(req, res) {
  const idOrNumber = String(req.params.id);
  const query = /^[a-f\d]{24}$/i.test(idOrNumber) ? { _id: idOrNumber } : { orderNumber: idOrNumber.toUpperCase() };
  const order = await OrderModel.findOne(query).select("+accessToken").populate("statusHistory.by", "name").lean();
  if (!order) throw ApiError.notFound("Order not found");

  const isStaff = !!req.user?.permissions.includes("orders:read");
  const isOwner = !!req.user && order.user && String(order.user) === req.user.id;
  const token = typeof req.query.token === "string" ? req.query.token : undefined;
  const hasToken = !!token && !!order.accessToken && token === order.accessToken;
  if (!isStaff && !isOwner && !hasToken) throw ApiError.notFound("Order not found");

  const { accessToken: _t, stockDeducted: _s, ...safe } = order;
  void _t;
  void _s;
  const payment = isStaff ? await PaymentModel.find({ order: order._id }).sort({ createdAt: -1 }).lean() : undefined;
  res.json({ ...safe, payments: payment });
}

export async function patchOrderStatus(req, res) {
  const order = await updateOrderStatus(String(req.params.id), req.body.status, {
    note: req.body.note,
    courier: req.body.courier,
    trackingNumber: req.body.trackingNumber,
    by: req.user.id,
  });
  res.json(order);
}

export async function patchOrderShipping(req, res) {
  const order = await OrderModel.findById(req.params.id);
  if (!order) throw ApiError.notFound("Order not found");
  if (req.body.courier !== undefined) order.courier = req.body.courier;
  if (req.body.trackingNumber !== undefined) order.trackingNumber = req.body.trackingNumber;
  await order.save();
  res.json(order);
}

/**
 * Manually record that cash was collected for a COD order. Online payments can only become
 * "paid" through a verified Safepay webhook, never from here.
 */
export async function markCodCollected(req, res) {
  const order = await OrderModel.findById(req.params.id);
  if (!order) throw ApiError.notFound("Order not found");
  if (order.paymentMethod !== "cod")
    throw ApiError.badRequest("Online payments are confirmed automatically by Safepay");
  if (order.status !== "delivered")
    throw ApiError.badRequest("Mark the order as delivered before recording cash collection");
  order.paymentStatus = "paid";
  order.statusHistory.push({
    status: order.status,
    note: "Cash on delivery collected",
    at: new Date(),
    by: req.user.id,
  });
  await order.save();
  await PaymentModel.updateOne(
    { order: order._id, provider: "cod" },
    { status: "paid", verifiedAt: new Date(), reference: `Recorded by ${req.user.email}` },
  );
  res.json(order);
}

/** Public order tracking: requires the order number AND the phone used at checkout. */
export async function trackOrder(req, res) {
  const { orderNumber, phone } = req.body;
  const order = await OrderModel.findOne({ orderNumber }).lean();
  if (!order || normalisePhone(order.customer.phone) !== normalisePhone(phone))
    throw ApiError.notFound("We couldn't find an order with those details");
  res.json({
    orderNumber: order.orderNumber,
    status: order.status,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    statusHistory: order.statusHistory.map((h) => ({ status: h.status, note: h.note, at: h.at })),
    courier: order.courier,
    trackingNumber: order.trackingNumber,
    total: order.total,
    createdAt: order.createdAt,
    city: order.shippingAddress.city,
    items: order.items.map((i) => ({ name: i.name, size: i.size, quantity: i.quantity, image: i.image })),
  });
}
