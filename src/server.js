import { connectDB } from "./config/db.js";
import { env, cloudinaryEnabled, emailEnabled, isProd, safepayEnabled } from "./config/env.js";
import { createApp } from "./app.js";
import { expireUnpaidOnlineOrders } from "./services/order.service.js";

async function main() {
  await connectDB();
  const app = createApp();
  app.listen(env.PORT, () => {
    console.log(`API listening on http://localhost:${env.PORT}/api`);
    if (!cloudinaryEnabled)
      console.warn("Cloudinary not configured: image uploads are disabled (image URLs still work).");
    if (!safepayEnabled) console.warn("Safepay not configured: online payment will be unavailable at checkout.");
    if (!emailEnabled)
      console.warn(
        isProd
          ? "Email not configured: password reset emails will NOT be sent. Set SMTP_HOST and EMAIL_FROM."
          : "Email not configured: password reset links will be printed here instead of emailed.",
      );
  });

  // Release stock held by abandoned online-payment orders.
  setInterval(() => {
    expireUnpaidOnlineOrders(60).catch((e) => console.error("expireUnpaidOnlineOrders failed", e));
  }, 5 * 60_000).unref();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
