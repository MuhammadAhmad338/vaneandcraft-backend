import nodemailer from "nodemailer";
import { Resend } from "resend";
import { emailEnabled, emailProvider, env, isProd } from "../config/env.js";

const resend = emailEnabled && emailProvider === "resend" ? new Resend(env.RESEND_API_KEY) : null;

const smtp =
  emailEnabled && emailProvider === "smtp"
    ? nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      })
    : null;

const escape = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * Sends an email through Resend (when RESEND_API_KEY is set) or SMTP. Without either, development
 * prints it to the console so flows can be tested; production only logs that email isn't
 * configured (it never prints the contents). Throws if the provider rejects the email.
 *
 * `idempotencyKey` (Resend only) stops a retried request from sending the same email twice.
 */
export async function sendEmail({ to, subject, text, html, replyTo, idempotencyKey }) {
  if (!resend && !smtp) {
    if (isProd) console.error(`[email] Not sent ("${subject}"): email is not configured. Set RESEND_API_KEY and EMAIL_FROM.`);
    else console.log(`\n[email] Email not configured, so here is the email instead:\nTo: ${[].concat(to).join(", ")}\nSubject: ${subject}\n\n${text}\n`);
    return;
  }
  if (resend) {
    const { error } = await resend.emails.send(
      { from: env.EMAIL_FROM, to, subject, text, html, ...(replyTo ? { replyTo } : {}) },
      idempotencyKey ? { idempotencyKey } : undefined,
    );
    if (error) throw new Error(`Resend rejected "${subject}": ${error.name ?? ""} ${error.message}`.trim());
    return;
  }
  await smtp.sendMail({ from: env.EMAIL_FROM, to, subject, text, html, ...(replyTo ? { replyTo } : {}) });
}

export function passwordResetEmail({ storeName, name, link, minutes }) {
  const subject = `Reset your ${storeName} password`;
  const text = [
    `Hi ${name},`,
    "",
    `We received a request to reset the password for your ${storeName} account.`,
    `Open this link to choose a new password. It works once and expires in ${minutes} minutes:`,
    "",
    link,
    "",
    "If you didn't ask for this, you can ignore this email. Your password won't change.",
  ].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#f6f4f0;font-family:Arial,Helvetica,sans-serif;color:#1f1a16">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;padding:32px">
<tr><td style="font-size:20px;font-weight:bold;padding-bottom:20px">${escape(storeName)}</td></tr>
<tr><td style="font-size:15px;line-height:1.6">
<p style="margin:0 0 12px">Hi ${escape(name)},</p>
<p style="margin:0 0 20px">We received a request to reset the password for your account. This link works once and expires in ${minutes} minutes.</p>
<p style="margin:0 0 24px"><a href="${escape(link)}" style="display:inline-block;background:#1f1a16;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:bold">Choose a new password</a></p>
<p style="margin:0 0 8px;font-size:13px;color:#6b635b">If the button doesn't work, copy this link into your browser:<br><span style="word-break:break-all">${escape(link)}</span></p>
<p style="margin:16px 0 0;font-size:13px;color:#6b635b">If you didn't ask for this, ignore this email. Your password won't change.</p>
</td></tr></table></td></tr></table></body></html>`;
  return { subject, text, html };
}

const rs = (n) => `Rs ${Number(n).toLocaleString("en-PK")}`;

/** Alert for the store team: one email per new order, with a link to it in the admin. */
export function newOrderEmail({ storeName, order, adminLink }) {
  const pay = order.paymentMethod === "cod" ? "Cash on Delivery" : "Online (Safepay)";
  const a = order.shippingAddress;
  const subject = `New order ${order.orderNumber}: ${rs(order.total)} (${order.paymentMethod === "cod" ? "COD" : "Online"})`;
  const itemLines = order.items.map((i) => `- ${i.name} (size ${i.size}) x${i.quantity}: ${rs(i.lineTotal)}`);
  const text = [
    `New order ${order.orderNumber} on ${storeName}`,
    "",
    `Customer: ${order.customer.fullName}`,
    `Phone: ${order.customer.phone}`,
    `Email: ${order.customer.email}`,
    `Address: ${a.address}, ${a.city}, ${a.province}${a.postalCode ? ` ${a.postalCode}` : ""}`,
    ...(order.notes ? [`Notes: ${order.notes}`] : []),
    "",
    "Items:",
    ...itemLines,
    "",
    `Subtotal: ${rs(order.subtotal)}`,
    ...(order.discount ? [`Discount${order.couponCode ? ` (${order.couponCode})` : ""}: -${rs(order.discount)}`] : []),
    `Delivery: ${order.shippingFee ? rs(order.shippingFee) : "Free"}`,
    ...(order.tax ? [`Tax: ${rs(order.tax)}`] : []),
    `Total: ${rs(order.total)}`,
    `Payment: ${pay}`,
    "",
    `Open in admin: ${adminLink}`,
  ].join("\n");

  const row = (label, value, bold = false) =>
    `<tr><td style="padding:4px 0;color:#6b635b">${escape(label)}</td><td style="padding:4px 0;text-align:right${bold ? ";font-weight:bold" : ""}">${escape(value)}</td></tr>`;
  const items = order.items
    .map(
      (i) => `<tr><td style="padding:8px 0;border-bottom:1px solid #eee">${escape(i.name)}<br><span style="font-size:12px;color:#6b635b">Size ${escape(i.size)} &middot; Qty ${i.quantity} &middot; SKU ${escape(i.sku)}</span></td>
<td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;white-space:nowrap">${rs(i.lineTotal)}</td></tr>`,
    )
    .join("");
  const html = `<!doctype html><html><body style="margin:0;background:#f6f4f0;font-family:Arial,Helvetica,sans-serif;color:#1f1a16">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;padding:28px">
<tr><td style="font-size:13px;color:#6b635b">${escape(storeName)} &middot; New order</td></tr>
<tr><td style="font-size:22px;font-weight:bold;padding:6px 0 4px">${escape(order.orderNumber)} &middot; ${rs(order.total)}</td></tr>
<tr><td style="font-size:14px;padding-bottom:18px"><span style="display:inline-block;background:${order.paymentMethod === "cod" ? "#fdf3e7;color:#8a5a1f" : "#e8f3ec;color:#1f6b3a"};border-radius:999px;padding:3px 10px;font-size:12px;font-weight:bold">${escape(pay)}</span></td></tr>
<tr><td style="font-size:14px;line-height:1.55;padding-bottom:16px">
<strong>${escape(order.customer.fullName)}</strong><br>
<a href="tel:${escape(order.customer.phone)}" style="color:#1f1a16">${escape(order.customer.phone)}</a> &middot; <a href="mailto:${escape(order.customer.email)}" style="color:#1f1a16">${escape(order.customer.email)}</a><br>
${escape(a.address)}, ${escape(a.city)}, ${escape(a.province)}${a.postalCode ? ` ${escape(a.postalCode)}` : ""}
${order.notes ? `<br><span style="color:#6b635b">Notes: ${escape(order.notes)}</span>` : ""}
</td></tr>
<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px">${items}</table></td></tr>
<tr><td style="padding-top:12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px">
${row("Subtotal", rs(order.subtotal))}
${order.discount ? row(`Discount${order.couponCode ? ` (${order.couponCode})` : ""}`, `-${rs(order.discount)}`) : ""}
${row("Delivery", order.shippingFee ? rs(order.shippingFee) : "Free")}
${order.tax ? row("Tax", rs(order.tax)) : ""}
${row("Total", rs(order.total), true)}
</table></td></tr>
<tr><td style="padding-top:22px"><a href="${escape(adminLink)}" style="display:inline-block;background:#1f1a16;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:bold">Open order in admin</a></td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}
