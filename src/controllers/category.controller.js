import { CategoryModel, ProductModel } from "../models/index.js";
import { deleteImage } from "../services/upload.service.js";
import { ApiError } from "../utils/ApiError.js";
import { slugify } from "../utils/slugify.js";

export async function listCategories(req, res) {
  const includeInactive = req.query.all === "true" && req.user?.permissions.includes("categories:write");
  const filter = includeInactive ? {} : { isActive: true };
  const categories = await CategoryModel.find(filter).sort({ sortOrder: 1, name: 1 }).lean();
  const counts = await ProductModel.aggregate([
    { $match: includeInactive ? {} : { isPublished: true } },
    { $group: { _id: "$category", count: { $sum: 1 } } },
  ]);
  const countMap = new Map(counts.map((c) => [String(c._id), c.count]));
  res.json(categories.map((c) => ({ ...c, productCount: countMap.get(String(c._id)) ?? 0 })));
}

export async function getCategory(req, res) {
  const c = await CategoryModel.findOne({ slug: req.params.slug, isActive: true }).lean();
  if (!c) throw ApiError.notFound("Category not found");
  res.json(c);
}

export async function createCategory(req, res) {
  const slug = req.body.slug || slugify(req.body.name);
  if (await CategoryModel.exists({ slug })) throw ApiError.conflict("A category with this slug already exists");
  const c = await CategoryModel.create({ ...req.body, slug });
  res.status(201).json(c);
}

export async function updateCategory(req, res) {
  const c = await CategoryModel.findById(req.params.id);
  if (!c) throw ApiError.notFound("Category not found");
  if (req.body.slug === "" || (req.body.name && req.body.slug === undefined && !c.slug))
    req.body.slug = slugify(req.body.name ?? c.name);
  if (req.body.slug && req.body.slug !== c.slug && (await CategoryModel.exists({ slug: req.body.slug })))
    throw ApiError.conflict("A category with this slug already exists");
  if (
    req.body.image === null ||
    (req.body.image && c.image?.publicId && req.body.image.publicId !== c.image.publicId)
  ) {
    await deleteImage(c.image?.publicId);
  }
  Object.assign(c, req.body);
  if (req.body.image === null) c.set("image", undefined);
  await c.save();
  res.json(c);
}

export async function deleteCategory(req, res) {
  const c = await CategoryModel.findById(req.params.id);
  if (!c) throw ApiError.notFound("Category not found");
  const count = await ProductModel.countDocuments({ category: c._id });
  if (count > 0)
    throw ApiError.conflict(
      `This category has ${count} product(s). Move or delete them first, or disable the category.`,
    );
  await deleteImage(c.image?.publicId);
  await c.deleteOne();
  res.json({ ok: true });
}
