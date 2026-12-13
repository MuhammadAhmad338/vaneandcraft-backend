/**
 * Empties the store so you can start adding your own catalog.
 *
 *   npm run db:clear -- --yes
 *
 * Deletes: products, categories, orders, payments, customers (and their carts,
 * wishlists, addresses), reviews, coupons, stock history, newsletter sign-ups,
 * and resets order numbering.
 * Keeps:   staff accounts (so you can still sign in to /admin) and store settings.
 */
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import { env } from "../config/env.js";
import { ADMIN_ROLES } from "../config/permissions.js";

if (!process.argv.includes("--yes")) {
  console.error("This permanently deletes all store data except staff accounts and settings.\nRe-run with --yes to confirm:  npm run db:clear -- --yes");
  process.exit(1);
}

const KEEP = new Set(["users", "storesettings"]);

async function main() {
  await connectDB();
  const host = env.MONGODB_URI.replace(/\/\/[^@]*@/, "//***@").split("?")[0];
  console.log(`Clearing store data in ${host}`);
  const db = mongoose.connection.db;
  for (const col of await db.collections()) {
    if (KEEP.has(col.collectionName)) continue;
    const { deletedCount } = await col.deleteMany({});
    console.log(`✓ ${col.collectionName}: ${deletedCount} removed`);
  }
  const { deletedCount } = await db.collection("users").deleteMany({ role: { $nin: ADMIN_ROLES } });
  console.log(`✓ customers: ${deletedCount} removed`);
  const staff = await db.collection("users").countDocuments();
  console.log(`Kept ${staff} staff account(s) and store settings.`);
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await mongoose.disconnect();
  process.exit(1);
});
