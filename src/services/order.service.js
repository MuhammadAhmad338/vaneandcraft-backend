import crypto from "node:crypto";

import { AddressModel, CouponModel, OrderModel, PaymentModel, ProductModel, nextSequence } from "../models/index.js";
import { safepayEnabled } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

import { deductStock, restoreStock } from "./inventory.service.js";
import { quoteCart } from "./pricing.service.js";

/** Which status changes the admin may make from each status. */
export const STATUS_TRANSITIONS = {
  pending: ["confirmed", "processing", "cancelled"],
  confirmed: ["processing", "shipped", "cancelled"],
  processing: ["shipped", "cancelled"],
  shipped: ["delivered", "returned"],
  delivered: ["returned"],
  cancelled: [],
  returned: [],
};

async function generateOrderNumber() {
  const seq = await nextSequence("order");
  return `VC${String(100000 + seq)}`;
}

export async function createOrder(input, userId) {
  if (input.paymentMethod === "safepay" && !safepayEnabled)
    throw ApiError.badRequest("Online payment is not available yet. Please choose Cash on Delivery.");
  const couponCode = input.couponCode || undefined;
  const quote = await quoteCart(input.items, couponCode, { userId, email: input.customer.email });

  if (quote.items.length === 0) throw ApiError.badRequest("Your cart is empty");
  const unavailable = quote.items.filter((i) => !i.available);
  if (unavailable.length) {
    const i = unavailable[0];
    throw ApiError.conflict(
      i.stock > 0
        ? `Only ${i.stock} left of ${i.name} in size ${i.size}. Please update your cart.`
        : `${i.name} in size ${i.size} is out of stock. Please remove it from your cart.`,
    );
  }
  if (couponCode && quote.couponError) throw ApiError.badRequest(quote.couponError);

  const orderNumber = await generateOrderNumber();
  const items = quote.items.map((i) => ({
    product: i.productId,
    name: i.name,
    slug: i.slug,
    sku: "",
    size: i.size,
    price: i.price,
    quantity: i.quantity,
    image: i.image,
    lineTotal: i.price * i.quantity,
  }));

  // Fill SKU snapshots (variant SKU if present, else product SKU + size).
  const skuDocs = await ProductModel.find({ _id: { $in: items.map((i) => i.product) } })
    .select("sku variants")
    .lean();
  for (const item of items) {
    const p = skuDocs.find((d) => String(d._id) === item.product);
    const v = p?.variants.find((x) => x.size === item.size);
    item.sku = v?.sku || `${p?.sku ?? "SKU"}-${item.size}`;
  }

  // Reserve stock atomically first; throws 409 if anything sold out meanwhile.
  await deductStock(
    items.map((i) => ({ product: i.product, size: i.size, quantity: i.quantity, name: i.name })),
    { reason: "order_placed", note: orderNumber },
  );

  let couponReserved = false;
  try {
    if (quote.coupon) {
      const r = await CouponModel.updateOne(
        {
          code: quote.coupon.code,
          isActive: true,
          $or: [{ usageLimit: null }, { $expr: { $lt: ["$usedCount", "$usageLimit"] } }],
        },
        { $inc: { usedCount: 1 } },
      );
      if (r.modifiedCount !== 1) throw ApiError.badRequest("This coupon has reached its usage limit");
      couponReserved = true;
    }

    const order = await OrderModel.create({
      orderNumber,
      user: userId ?? null,
      customer: input.customer,
      shippingAddress: { ...input.shippingAddress, postalCode: input.shippingAddress.postalCode || undefined },
      notes: input.notes,
      items,
      subtotal: quote.subtotal,
      discount: quote.discount,
      shippingFee: quote.shippingFee,
      tax: quote.tax,
      total: quote.total,
      couponCode: quote.coupon?.code,
      paymentMethod: input.paymentMethod,
      paymentStatus: input.paymentMethod === "safepay" ? "pending" : "unpaid",
      status: "pending",
      statusHistory: [{ status: "pending", note: "Order placed" }],
      stockDeducted: true,
      accessToken: crypto.randomBytes(24).toString("hex"),
    });

    await PaymentModel.create({
      order: order._id,
      provider: input.paymentMethod,
      amount: order.total,
      status: input.paymentMethod === "cod" ? "pending" : "created",
    });

    if (userId && input.saveAddress) {
      const exists = await AddressModel.exists({ user: userId, address: input.shippingAddress.address });
      if (!exists) {
        const count = await AddressModel.countDocuments({ user: userId });
        await AddressModel.create({
          user: userId,
          fullName: input.customer.fullName,
          phone: input.customer.phone,
          ...input.shippingAddress,
          isDefault: count === 0,
        });
      }
    }

    const withToken = await OrderModel.findById(order._id).select("+accessToken");
    return withToken;
  } catch (err) {
    // Undo stock and coupon reservation if the order could not be written.
    await restoreStock(
      items.map((i) => ({ product: i.product, size: i.size, quantity: i.quantity })),
      { reason: "order_cancelled", note: `Rollback ${orderNumber}` },
    );
    if (couponReserved && quote.coupon)
      await CouponModel.updateOne({ code: quote.coupon.code }, { $inc: { usedCount: -1 } });
    throw err;
  }
}

/** Cancels/returns release stock and coupon usage exactly once. */
async function releaseOrder(order, reason, by) {
  if (order.stockDeducted) {
    await restoreStock(
      order.items.map((i) => ({ product: i.product, size: i.size, quantity: i.quantity })),
      { reason, order: order._id, by, note: order.orderNumber },
    );
    order.stockDeducted = false;
  }
  if (order.couponCode && reason !== "order_returned") {
    await CouponModel.updateOne({ code: order.couponCode, usedCount: { $gt: 0 } }, { $inc: { usedCount: -1 } });
  }
}

export async function updateOrderStatus(orderId, next, opts) {
  const order = await OrderModel.findById(orderId);
  if (!order) throw ApiError.notFound("Order not found");
  const current = order.status;

  if (current !== next) {
    if (!opts.force && !STATUS_TRANSITIONS[current].includes(next)) {
      throw ApiError.badRequest(`An order cannot move from "${current}" to "${next}"`);
    }
    if (next === "cancelled") await releaseOrder(order, "order_cancelled", opts.by);
    if (next === "returned") await releaseOrder(order, "order_returned", opts.by);
    order.status = next;
    order.statusHistory.push({ status: next, note: opts.note, at: new Date(), by: opts.by });
  } else if (opts.note) {
    order.statusHistory.push({ status: next, note: opts.note, at: new Date(), by: opts.by });
  }

  if (opts.courier !== undefined) order.courier = opts.courier;
  if (opts.trackingNumber !== undefined) order.trackingNumber = opts.trackingNumber;
  await order.save();
  return order;
}

/**
 * Cancels Safepay orders whose payment never completed, returning their stock.
 * Runs on an interval from server.js.
 */
export async function expireUnpaidOnlineOrders(maxAgeMinutes = 60) {
  const cutoff = new Date(Date.now() - maxAgeMinutes * 60_000);
  const stale = await OrderModel.find({
    paymentMethod: "safepay",
    paymentStatus: { $in: ["pending", "failed"] },
    status: "pending",
    createdAt: { $lt: cutoff },
  });
  for (const order of stale) {
    await releaseOrder(order, "payment_failed");
    order.status = "cancelled";
    if (order.paymentStatus === "pending") order.paymentStatus = "failed";
    order.statusHistory.push({ status: "cancelled", note: "Online payment not completed", at: new Date() });
    await order.save();
    await PaymentModel.updateOne({ order: order._id, status: { $in: ["created", "pending"] } }, { status: "failed" });
  }
  return stale.length;
}
