import { CartModel } from "../models/index.js";
import { normaliseLines, quoteCart } from "../services/pricing.service.js";

function toLines(cart) {
  return (cart?.items ?? []).map((i) => ({ productId: String(i.product), size: i.size, quantity: i.quantity }));
}

/** Public: price any list of lines (used for the guest cart and checkout summary). */
export async function quote(req, res) {
  res.json(await quoteCart(req.body.items, req.body.couponCode || undefined, { userId: req.user?.id }));
}

export async function getCart(req, res) {
  const cart = await CartModel.findOne({ user: req.user.id }).lean();
  const lines = toLines(cart);
  const q = await quoteCart(lines, cart?.couponCode ?? undefined, { userId: req.user.id });
  res.json({ ...q, couponCode: cart?.couponCode ?? null });
}

async function save(userId, lines, couponCode) {
  const items = normaliseLines(lines).map((l) => ({ product: l.productId, size: l.size, quantity: l.quantity }));
  const update = { items };
  if (couponCode !== undefined) update.couponCode = couponCode || null;
  await CartModel.updateOne({ user: userId }, { $set: update }, { upsert: true });
}

/** Replace the logged-in user's cart. */
export async function putCart(req, res) {
  await save(req.user.id, req.body.items, req.body.couponCode);
  return getCart(req, res);
}

/** Merge a guest cart into the account cart after login. */
export async function mergeCart(req, res) {
  const existing = await CartModel.findOne({ user: req.user.id }).lean();
  const merged = [...toLines(existing)];
  for (const line of req.body.items) {
    const match = merged.find((m) => m.productId === line.productId && m.size === line.size);
    if (match) match.quantity = Math.max(match.quantity, line.quantity);
    else merged.push(line);
  }
  await save(req.user.id, merged, req.body.couponCode || existing?.couponCode);
  return getCart(req, res);
}
