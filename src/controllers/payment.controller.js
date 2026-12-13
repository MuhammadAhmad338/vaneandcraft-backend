import { env } from "../config/env.js";
import { OrderModel, PaymentModel } from "../models/index.js";
import {
  buildCheckoutUrl,
  createSafepayTracker,
  verifyRedirectSignature,
  verifyWebhookSignature,
} from "../services/safepay.service.js";
import { ApiError } from "../utils/ApiError.js";

async function loadOrderForPayer(req, orderRef, token) {
  const query = /^[a-f\d]{24}$/i.test(orderRef) ? { _id: orderRef } : { orderNumber: orderRef.toUpperCase() };
  const order = await OrderModel.findOne(query).select("+accessToken");
  if (!order) throw ApiError.notFound("Order not found");
  const isOwner = req.user && order.user && String(order.user) === req.user.id;
  const isStaff = req.user?.permissions.includes("orders:read");
  if (!isOwner && !isStaff && (!token || token !== order.accessToken)) throw ApiError.notFound("Order not found");
  return order;
}

async function markPaid(order, tracker, source, payload) {
  const payment = await PaymentModel.findOne({ order: order._id, tracker });
  if (!payment) return false;
  if (payment.status !== "paid") {
    payment.status = "paid";
    payment.verifiedAt = new Date();
    payment.reference = tracker;
    payment.events.push({ type: source, payload, at: new Date() });
    await payment.save();
  }
  if (order.paymentStatus !== "paid") {
    order.paymentStatus = "paid";
    order.statusHistory.push({ status: order.status, note: `Online payment verified (${source})`, at: new Date() });
    await order.save();
  }
  return true;
}

/** POST /api/payments/safepay/create { orderId, token } -> { checkoutUrl } */
export async function createSafepayCheckout(req, res) {
  const order = await loadOrderForPayer(req, String(req.body.orderId ?? ""), req.body.token);
  if (order.paymentMethod !== "safepay") throw ApiError.badRequest("This order is Cash on Delivery");
  if (order.paymentStatus === "paid") throw ApiError.badRequest("This order is already paid");
  if (order.status !== "pending") throw ApiError.badRequest("This order can no longer be paid online");

  const tracker = await createSafepayTracker(order.total);
  await PaymentModel.findOneAndUpdate(
    { order: order._id, provider: "safepay", status: { $in: ["created", "pending", "failed"] } },
    { tracker, status: "pending", amount: order.total },
    { upsert: true, setDefaultsOnInsert: true },
  );
  order.paymentStatus = "pending";
  await order.save();

  const q = `order=${order.orderNumber}&token=${order.accessToken}`;
  const checkoutUrl = buildCheckoutUrl({
    tracker,
    orderNumber: order.orderNumber,
    redirectUrl: `${env.CLIENT_URL}/checkout/payment/return?${q}`,
    cancelUrl: `${env.CLIENT_URL}/checkout/payment/return?${q}&cancelled=1`,
  });
  res.json({ checkoutUrl, tracker });
}

/**
 * POST /api/payments/safepay/verify { order, token, tracker, sig }
 * Called by the storefront when Safepay redirects back. Only a valid HMAC signature over a tracker
 * we issued for this order marks it paid.
 */
export async function verifySafepayRedirect(req, res) {
  const { order: orderRef, token, tracker, sig, cancelled } = req.body ?? {};
  const order = await loadOrderForPayer(req, String(orderRef ?? ""), token);
  if (cancelled) {
    if (order.paymentStatus !== "paid") {
      order.paymentStatus = "failed";
      await order.save();
    }
    res.json({ paymentStatus: order.paymentStatus, orderNumber: order.orderNumber });
    return;
  }
  if (typeof tracker === "string" && typeof sig === "string" && verifyRedirectSignature(tracker, sig)) {
    await markPaid(order, tracker, "redirect signature", { tracker });
  }
  res.json({ paymentStatus: order.paymentStatus, orderNumber: order.orderNumber });
}

/** POST /api/payments/safepay/webhook */
export async function safepayWebhook(req, res) {
  const signature = req.headers["x-sfpy-signature"]?.trim();
  if (!verifyWebhookSignature(req.rawBody, req.body, signature)) {
    res.status(401).json({ message: "Invalid signature" });
    return;
  }
  const data = req.body?.data ?? req.body ?? {};
  const notification = data.notification ?? data;
  const type = String(data.type ?? req.body?.type ?? "");
  const tracker = String(notification.tracker ?? data.tracker ?? notification.token ?? "");
  const state = String(notification.state ?? "").toUpperCase();
  const amount = Number(notification.amount ?? data.amount ?? NaN);

  const payment = tracker ? await PaymentModel.findOne({ tracker }) : null;
  if (!payment) {
    // Acknowledge so Safepay doesn't retry forever, but do nothing.
    res.json({ received: true, matched: false });
    return;
  }
  payment.events.push({ type: type || "webhook", payload: req.body, at: new Date() });
  await payment.save();

  const order = await OrderModel.findById(payment.order);
  if (!order) {
    res.json({ received: true, matched: false });
    return;
  }

  const failed = /fail|cancel|declin/i.test(type) || /FAIL|CANCEL/.test(state);
  const succeeded =
    !failed &&
    (/payment[:._]?(created|succeeded|success|paid)/i.test(type) || ["PAID", "TRACKER_ENDED"].includes(state));
  // Amount may be sent in rupees or paisa; it must match the order either way.
  const amountOk = Number.isNaN(amount) || amount === order.total || amount === order.total * 100;

  if (succeeded && amountOk) {
    await markPaid(order, tracker, `webhook ${type}`.trim(), req.body);
  } else if (succeeded && !amountOk) {
    console.error(`Safepay amount mismatch for ${order.orderNumber}: got ${amount}, expected ${order.total}`);
  } else if (failed && order.paymentStatus !== "paid") {
    order.paymentStatus = "failed";
    await order.save();
    payment.status = "failed";
    await payment.save();
  }
  res.json({ received: true });
}

/** GET /api/payments/order/:orderId?token= -> payment status for an order */
export async function getPaymentStatus(req, res) {
  const order = await loadOrderForPayer(req, String(req.params.orderId), req.query.token);
  const payments = await PaymentModel.find({ order: order._id })
    .select("provider amount status verifiedAt createdAt")
    .lean();
  res.json({
    orderNumber: order.orderNumber,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    payments,
  });
}
