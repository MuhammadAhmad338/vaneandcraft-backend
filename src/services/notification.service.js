import { env } from "../config/env.js";
import { getSettings } from "../models/index.js";
import { newOrderEmail, sendEmail } from "./email.service.js";

const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

/** ORDER_NOTIFICATION_EMAILS (comma-separated), else the store's contact email from Settings. */
function recipients(settings) {
  const list = (env.ORDER_NOTIFICATION_EMAILS || settings?.contactEmail || "")
    .split(",")
    .map((s) => s.trim())
    .filter(isEmail);
  return [...new Set(list)];
}

/**
 * Emails the store team about a new order. Never throws: a failed alert is logged and the
 * customer's order is unaffected.
 */
export async function notifyNewOrder(order) {
  try {
    const settings = await getSettings();
    const to = recipients(settings);
    if (!to.length) {
      console.warn(`[notify] Order ${order.orderNumber}: no recipient. Set ORDER_NOTIFICATION_EMAILS or the contact email in Settings.`);
      return;
    }
    const email = newOrderEmail({
      storeName: settings?.storeName || "Vane & Craft",
      order,
      adminLink: `${env.CLIENT_URL}/admin/orders/${order._id}`,
    });
    await sendEmail({
      to,
      ...email,
      replyTo: order.customer.email,
      idempotencyKey: `new-order/${order._id}`,
    });
  } catch (e) {
    console.error(`[notify] New-order email for ${order.orderNumber} failed:`, e.message);
  }
}
