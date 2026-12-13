import { Types } from "mongoose";
import { OrderModel, ProductModel, ReviewModel } from "../models/index.js";
import { ApiError } from "../utils/ApiError.js";
import { getPagination, paginated } from "../utils/pagination.js";

async function recalcRating(productId) {
  const [agg] = await ReviewModel.aggregate([
    { $match: { product: new Types.ObjectId(String(productId)), status: "approved" } },
    { $group: { _id: null, avg: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]);
  await ProductModel.updateOne(
    { _id: productId },
    { ratingAverage: agg ? Math.round(agg.avg * 10) / 10 : 0, ratingCount: agg?.count ?? 0 },
  );
}

export async function productReviews(req, res) {
  const { page, limit, skip } = getPagination(req.query, 10, 50);
  const filter = { product: String(req.params.productId), status: "approved" };
  const [items, total, dist] = await Promise.all([
    ReviewModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).select("-user").lean(),
    ReviewModel.countDocuments(filter),
    ReviewModel.aggregate([
      { $match: { product: new Types.ObjectId(String(req.params.productId)), status: "approved" } },
      { $group: { _id: "$rating", count: { $sum: 1 } } },
    ]),
  ]);
  const distribution = [5, 4, 3, 2, 1].map((r) => ({ rating: r, count: dist.find((d) => d._id === r)?.count ?? 0 }));
  res.json({ ...paginated(items, total, page, limit), distribution });
}

/** Recent approved 4–5 star reviews with a real comment, for the homepage. Empty until customers review. */
export async function featuredReviews(_req, res) {
  const items = await ReviewModel.find({ status: "approved", rating: { $gte: 4 }, "comment.39": { $exists: true } })
    .sort({ createdAt: -1 })
    .limit(3)
    .select("-user")
    .populate("product", "name slug")
    .lean();
  res.json(items);
}

export async function createReview(req, res) {
  const productId = String(req.params.productId);
  if (!(await ProductModel.exists({ _id: productId, isPublished: true }))) throw ApiError.notFound("Product not found");
  if (await ReviewModel.exists({ product: productId, user: req.user.id }))
    throw ApiError.conflict("You have already reviewed this product");
  const verified = await OrderModel.exists({ user: req.user.id, status: "delivered", "items.product": productId });
  const review = await ReviewModel.create({
    ...req.body,
    product: productId,
    user: req.user.id,
    name: req.user.name,
    isVerifiedPurchase: !!verified,
    // Reviews go live immediately (transparency). Admins can still hide abusive ones afterwards.
    status: "approved",
  });
  await recalcRating(productId);
  res.status(201).json({ review, message: "Thanks! Your review is now live." });
}

export async function adminListReviews(req, res) {
  const { page, limit, skip } = getPagination(req.query, 20);
  const filter = {};
  if (typeof req.query.status === "string" && req.query.status) filter.status = req.query.status;
  if (typeof req.query.rating === "string" && req.query.rating) filter.rating = Number(req.query.rating);
  const [items, total] = await Promise.all([
    ReviewModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("product", "name slug images")
      .lean(),
    ReviewModel.countDocuments(filter),
  ]);
  res.json(paginated(items, total, page, limit));
}

export async function moderateReview(req, res) {
  const r = await ReviewModel.findById(req.params.id);
  if (!r) throw ApiError.notFound("Review not found");
  r.status = req.body.status;
  await r.save();
  await recalcRating(r.product);
  res.json(r);
}

export async function deleteReview(req, res) {
  const r = await ReviewModel.findByIdAndDelete(req.params.id);
  if (!r) throw ApiError.notFound("Review not found");
  await recalcRating(r.product);
  res.json({ ok: true });
}
