import { Types } from "mongoose";
import { CategoryModel, ProductModel, getSettings } from "../models/index.js";
import { logVariantDiff } from "../services/inventory.service.js";
import { deleteImage } from "../services/upload.service.js";
import { ApiError } from "../utils/ApiError.js";
import { getPagination, paginated } from "../utils/pagination.js";
import { escapeRegex, slugify } from "../utils/slugify.js";

const SORTS = {
  newest: { createdAt: -1 },
  price_asc: { effectivePrice: 1, createdAt: -1 },
  price_desc: { effectivePrice: -1, createdAt: -1 },
  best_selling: { soldCount: -1, createdAt: -1 },
  rating: { ratingAverage: -1, ratingCount: -1 },
  name: { name: 1 },
};

export async function listProducts(req, res) {
  const q = req.validatedQuery ?? {};
  const { page, limit, skip } = getPagination(q, 12, 100);
  const isStaff = !!req.user?.permissions.includes("products:read");
  const filter = {};

  const status = isStaff ? q.status : undefined;
  if (!status) filter.isPublished = true;
  else if (status === "published") filter.isPublished = true;
  else if (status === "draft") filter.isPublished = false;

  if (q.category) {
    const slugs = String(q.category).split(",").filter(Boolean);
    const cats = await CategoryModel.find({
      $or: [{ slug: { $in: slugs } }, { _id: { $in: slugs.filter((s) => Types.ObjectId.isValid(s)) } }],
      ...(status ? {} : { isActive: true }),
    }).select("_id");
    filter.category = { $in: cats.map((c) => c._id) };
  } else if (!status) {
    const active = await CategoryModel.find({ isActive: true }).select("_id");
    filter.category = { $in: active.map((c) => c._id) };
  }

  if (q.q) {
    const rx = new RegExp(escapeRegex(String(q.q)), "i");
    filter.$or = [{ name: rx }, { sku: rx }, { material: rx }, { "variants.sku": rx }];
  }
  if (q.minPrice != null || q.maxPrice != null) {
    filter.effectivePrice = {};
    if (q.minPrice != null) filter.effectivePrice.$gte = Number(q.minPrice);
    if (q.maxPrice != null) filter.effectivePrice.$lte = Number(q.maxPrice);
  }
  if (q.size) filter.variants = { $elemMatch: { size: String(q.size), stock: { $gt: 0 } } };
  if (q.inStock) filter.totalStock = { $gt: 0 };
  if (q.featured) filter.isFeatured = true;
  if (q.newArrival) filter.isNewArrival = true;
  if (q.onSale) filter.$expr = { $lt: ["$effectivePrice", "$price"] };
  if (q.ids)
    filter._id = {
      $in: String(q.ids)
        .split(",")
        .filter((id) => Types.ObjectId.isValid(id)),
    };

  if (isStaff && q.stock && q.stock !== "all") {
    const settings = await getSettings();
    if (q.stock === "out") filter.variants = { $elemMatch: { stock: 0 } };
    else filter.variants = { $elemMatch: { stock: { $lte: settings.lowStockThreshold } } };
  }

  const sort = SORTS[String(q.sort ?? "newest")] ?? SORTS.newest;
  const [items, total] = await Promise.all([
    ProductModel.find(filter).sort(sort).skip(skip).limit(limit).populate("category", "name slug").lean(),
    ProductModel.countDocuments(filter),
  ]);
  res.json(paginated(items, total, page, limit));
}

export async function productFacets(_req, res) {
  const [agg] = await ProductModel.aggregate([
    { $match: { isPublished: true } },
    {
      $facet: {
        price: [{ $group: { _id: null, min: { $min: "$effectivePrice" }, max: { $max: "$effectivePrice" } } }],
        sizes: [{ $unwind: "$variants" }, { $group: { _id: "$variants.size" } }],
      },
    },
  ]);
  const sizes = (agg?.sizes ?? [])
    .map((s) => s._id)
    .sort((a, b) => (Number(a) || 0) - (Number(b) || 0) || a.localeCompare(b));
  res.json({ minPrice: agg?.price[0]?.min ?? 0, maxPrice: agg?.price[0]?.max ?? 0, sizes });
}

export async function getProductBySlug(req, res) {
  const isStaff = !!req.user?.permissions.includes("products:read");
  const p = await ProductModel.findOne({ slug: req.params.slug, ...(isStaff ? {} : { isPublished: true }) })
    .populate("category", "name slug isActive")
    .lean();
  if (!p) throw ApiError.notFound("Product not found");
  res.json(p);
}

export async function getProductById(req, res) {
  const p = await ProductModel.findById(req.params.id).populate("category", "name slug").lean();
  if (!p) throw ApiError.notFound("Product not found");
  res.json(p);
}

export async function relatedProducts(req, res) {
  const p = await ProductModel.findOne({ slug: req.params.slug }).select("category").lean();
  if (!p) throw ApiError.notFound("Product not found");
  const items = await ProductModel.find({ category: p.category, _id: { $ne: p._id }, isPublished: true })
    .sort({ soldCount: -1 })
    .limit(4)
    .populate("category", "name slug")
    .lean();
  res.json(items);
}

async function uniqueSlug(base, excludeId) {
  const root = slugify(base) || "product";
  let slug = root;
  let i = 2;
  while (await ProductModel.exists({ slug, ...(excludeId ? { _id: { $ne: excludeId } } : {}) }))
    slug = `${root}-${i++}`;
  return slug;
}

export async function createProduct(req, res) {
  if (!(await CategoryModel.exists({ _id: req.body.category }))) throw ApiError.badRequest("Category does not exist");
  const slug = await uniqueSlug(req.body.slug || req.body.name);
  const product = await ProductModel.create({ ...req.body, slug });
  await logVariantDiff(product._id, [], product.variants, req.user.id, "initial");
  res.status(201).json(product);
}

export async function updateProduct(req, res) {
  const product = await ProductModel.findById(req.params.id);
  if (!product) throw ApiError.notFound("Product not found");
  if (req.body.category && !(await CategoryModel.exists({ _id: req.body.category })))
    throw ApiError.badRequest("Category does not exist");
  if (req.body.slug !== undefined && req.body.slug !== product.slug)
    req.body.slug = await uniqueSlug(req.body.slug || req.body.name || product.name, String(product._id));

  const beforeVariants = product.variants.map((v) => ({ size: v.size, stock: v.stock }));
  const beforeImages = product.images.map((i) => i.publicId).filter(Boolean);

  // Inventory managers may change stock & details but not prices or publishing.
  if (!req.user.permissions.includes("settings:write") && req.user.role === "inventory_manager") {
    delete req.body.price;
    delete req.body.salePrice;
    delete req.body.isPublished;
  }

  product.set(req.body);
  await product.save();

  if (req.body.variants) await logVariantDiff(product._id, beforeVariants, product.variants, req.user.id);
  if (req.body.images) {
    const kept = new Set(product.images.map((i) => i.publicId));
    await Promise.all(beforeImages.filter((id) => !kept.has(id)).map((id) => deleteImage(id)));
  }
  res.json(product);
}

export async function deleteProduct(req, res) {
  const product = await ProductModel.findById(req.params.id);
  if (!product) throw ApiError.notFound("Product not found");
  await Promise.all(product.images.map((i) => deleteImage(i.publicId)));
  await product.deleteOne();
  res.json({ ok: true });
}
