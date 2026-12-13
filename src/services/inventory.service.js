import { Types } from "mongoose";

import { InventoryTransactionModel, ProductModel } from "../models/index.js";
import { ApiError } from "../utils/ApiError.js";

async function log(productId, size, change, ctx) {
  const p = await ProductModel.findById(productId).select("variants").lean();
  const stockAfter = p?.variants.find((v) => v.size === size)?.stock ?? 0;
  await InventoryTransactionModel.create({
    product: productId,
    size,
    change,
    stockAfter,
    reason: ctx.reason,
    note: ctx.note,
    order: ctx.order,
    by: ctx.by,
  });
}

/**
 * Atomically deducts stock for every line. Each decrement only succeeds if enough stock
 * remains for that size, so concurrent orders can never oversell. If any line fails, the
 * lines already deducted are rolled back and a 409 is thrown.
 * (Works without a replica set; no multi-document transaction required.)
 */
export async function deductStock(lines, ctx) {
  const done = [];
  for (const line of lines) {
    const res = await ProductModel.updateOne(
      { _id: line.product, variants: { $elemMatch: { size: line.size, stock: { $gte: line.quantity } } } },
      { $inc: { "variants.$.stock": -line.quantity, totalStock: -line.quantity, soldCount: line.quantity } },
    );
    if (res.modifiedCount !== 1) {
      for (const d of done) {
        await ProductModel.updateOne(
          { _id: d.product, "variants.size": d.size },
          { $inc: { "variants.$.stock": d.quantity, totalStock: d.quantity, soldCount: -d.quantity } },
        );
      }
      throw ApiError.conflict(
        `Sorry, ${line.name ?? "an item"} (size ${line.size}) no longer has enough stock. Please update your cart.`,
      );
    }
    done.push(line);
  }
  await Promise.all(done.map((l) => log(l.product, l.size, -l.quantity, ctx)));
}

/** Returns units to stock, e.g. when an order is cancelled or returned. */
export async function restoreStock(lines, ctx) {
  for (const line of lines) {
    await ProductModel.updateOne(
      { _id: line.product, "variants.size": line.size },
      { $inc: { "variants.$.stock": line.quantity, totalStock: line.quantity, soldCount: -line.quantity } },
    );
    await log(line.product, line.size, line.quantity, ctx);
  }
}

/** Manual inventory change from the admin panel. */
export async function adjustStock(opts) {
  const product = await ProductModel.findById(opts.productId);
  if (!product) throw ApiError.notFound("Product not found");
  const variant = product.variants.find((v) => v.size === opts.size);
  if (!variant) throw ApiError.badRequest(`Size ${opts.size} does not exist on this product`);
  const before = variant.stock;
  const after = opts.mode === "set" ? opts.quantity : before + opts.quantity;
  if (after < 0) throw ApiError.badRequest("Stock cannot go below zero");
  variant.stock = after;
  await product.save();
  const change = after - before;
  if (change !== 0) {
    await InventoryTransactionModel.create({
      product: product._id,
      size: opts.size,
      change,
      stockAfter: after,
      reason: opts.reason,
      note: opts.note,
      by: opts.by,
    });
  }
  return product;
}

/** Logs stock differences after an admin edits variants directly in the product form. */
export async function logVariantDiff(productId, before, after, by, reason = "manual_adjustment") {
  const prev = new Map(before.map((v) => [v.size, v.stock]));
  const docs = after
    .map((v) => ({ size: v.size, change: v.stock - (prev.get(v.size) ?? 0), stockAfter: v.stock }))
    .filter((d) => d.change !== 0)
    .map((d) => ({ ...d, product: productId, reason, by, note: "Edited in product form" }));
  if (docs.length) await InventoryTransactionModel.insertMany(docs);
}
