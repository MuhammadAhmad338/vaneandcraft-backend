import { connectDB } from "./config/db.js";
import { env, emailEnabled, emailProvider, isProd, s3Enabled, safepayEnabled } from "./config/env.js";
import { createApp } from "./app.js";
import { expireUnpaidOnlineOrders } from "./services/order.service.js";

async function main() {
  await connectDB();
  const app = createApp();
  const onListen = () => {
    console.log(`API listening on http://${env.HOST ?? "localhost"}:${env.PORT}/api`);
    if (!s3Enabled) console.warn("S3 not configured: image uploads are disabled (pasted image URLs still work).");
    if (!safepayEnabled) console.warn("Safepay not configured: online payment will be unavailable at checkout.");
    if (emailEnabled) console.log(`Email: sending with ${emailProvider === "resend" ? "Resend" : "SMTP"} from ${env.EMAIL_FROM}`);
    else
      console.warn(
        isProd
          ? "Email not configured: password reset and new-order emails will NOT be sent. Set RESEND_API_KEY and EMAIL_FROM."
          : "Email not configured: emails (password reset, new orders) will be printed here instead of sent.",
      );
  };
  if (env.HOST) app.listen(env.PORT, env.HOST, onListen);
  else app.listen(env.PORT, onListen);

  // Release stock held by abandoned online-payment orders.
  setInterval(() => {
    expireUnpaidOnlineOrders(60).catch((e) => console.error("expireUnpaidOnlineOrders failed", e));
  }, 5 * 60_000).unref();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
