import { InventoryTransactionModel, ProductModel, getSettings } from "../models/index.js";
import { adjustStock } from "../services/inventory.service.js";
import { getPagination, paginated } from "../utils/pagination.js";
import { escapeRegex } from "../utils/slugify.js";

export async function inventoryOverview(req, res) {
  const { page, limit, skip } = getPagination(req.query, 25);
  const settings = await getSettings();
  const filter = {};
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ name: rx }, { sku: rx }];
  }
  if (req.query.stock === "low")
    filter.variants = { $elemMatch: { stock: { $gt: 0, $lte: settings.lowStockThreshold } } };
  if (req.query.stock === "out") filter.variants = { $elemMatch: { stock: 0 } };
  const [items, total] = await Promise.all([
    ProductModel.find(filter)
      .sort({ totalStock: 1, name: 1 })
      .skip(skip)
      .limit(limit)
      .select("name sku slug images variants totalStock isPublished")
      .lean(),
    ProductModel.countDocuments(filter),
  ]);
  res.json({ ...paginated(items, total, page, limit), lowStockThreshold: settings.lowStockThreshold });
}

export async function adjust(req, res) {
  const product = await adjustStock({ ...req.body, by: req.user.id });
  res.json(product);
}

export async function transactions(req, res) {
  const { page, limit, skip } = getPagination(req.query, 30);
  const filter = {};
  if (typeof req.query.product === "string" && /^[a-f\d]{24}$/i.test(req.query.product))
    filter.product = req.query.product;
  if (typeof req.query.reason === "string" && req.query.reason) filter.reason = req.query.reason;
  const [items, total] = await Promise.all([
    InventoryTransactionModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("product", "name sku")
      .populate("by", "name")
      .populate("order", "orderNumber")
      .lean(),
    InventoryTransactionModel.countDocuments(filter),
  ]);
  res.json(paginated(items, total, page, limit));
}
