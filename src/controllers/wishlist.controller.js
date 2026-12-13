import { ProductModel, WishlistModel } from "../models/index.js";
import { ApiError } from "../utils/ApiError.js";

export async function getWishlist(req, res) {
  const w = await WishlistModel.findOne({ user: req.user.id })
    .populate({ path: "products", match: { isPublished: true }, populate: { path: "category", select: "name slug" } })
    .lean();
  res.json((w?.products ?? []).filter(Boolean));
}

export async function addToWishlist(req, res) {
  if (!(await ProductModel.exists({ _id: req.params.productId }))) throw ApiError.notFound("Product not found");
  await WishlistModel.updateOne(
    { user: req.user.id },
    { $addToSet: { products: req.params.productId } },
    { upsert: true },
  );
  res.json({ ok: true });
}

export async function removeFromWishlist(req, res) {
  await WishlistModel.updateOne({ user: req.user.id }, { $pull: { products: req.params.productId } });
  res.json({ ok: true });
}

export async function wishlistIds(req, res) {
  const w = await WishlistModel.findOne({ user: req.user.id }).select("products").lean();
  res.json((w?.products ?? []).map(String));
}
