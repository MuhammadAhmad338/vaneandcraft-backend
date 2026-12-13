import nodemailer from "nodemailer";
import { emailEnabled, env, isProd } from "../config/env.js";

const transport = emailEnabled
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    })
  : null;

const escape = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * Sends an email. Without SMTP settings, development prints it to the console so flows can be
 * tested; production only logs that email isn't configured (it never prints the contents).
 */
export async function sendEmail({ to, subject, text, html }) {
  if (!transport) {
    if (isProd) console.error(`[email] Not sent ("${subject}"): SMTP is not configured. Set SMTP_HOST and EMAIL_FROM.`);
    else console.log(`\n[email] SMTP not configured, so here is the email instead:\nTo: ${to}\nSubject: ${subject}\n\n${text}\n`);
    return;
  }
  await transport.sendMail({ from: env.EMAIL_FROM, to, subject, text, html });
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
