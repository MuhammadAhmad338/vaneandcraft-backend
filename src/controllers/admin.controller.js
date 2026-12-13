import { ADMIN_ROLES, permissionsFor } from "../config/permissions.js";
import { UserModel } from "../models/index.js";
import { getDashboardStats } from "../services/analytics.service.js";
import { uploadImage } from "../services/upload.service.js";
import { ApiError } from "../utils/ApiError.js";
import { resolveDateRange } from "../utils/dateRange.js";

export async function dashboard(req, res) {
  const q = req.validatedQuery ?? {};
  const { from, to } = resolveDateRange(q.range, q.from, q.to);
  res.json(await getDashboardStats(from, to));
}

export async function upload(req, res) {
  const files = req.files ?? [];
  if (!files.length) throw ApiError.badRequest("No images received");
  const folder = ["products", "categories", "branding"].includes(String(req.query.folder))
    ? String(req.query.folder)
    : "products";
  const uploaded = await Promise.all(files.map((f) => uploadImage(f.buffer, folder)));
  res.status(201).json(uploaded);
}

export async function listStaff(_req, res) {
  const staff = await UserModel.find({ role: { $in: ADMIN_ROLES } })
    .sort({ createdAt: 1 })
    .lean();
  res.json(staff.map(({ password: _p, tokenVersion: _v, ...u }) => ({ ...u, permissions: permissionsFor(u.role) })));
}

export async function createStaff(req, res) {
  if (await UserModel.exists({ email: req.body.email }))
    throw ApiError.conflict("An account with this email already exists");
  const user = await UserModel.create(req.body);
  res.status(201).json(user);
}

export async function updateStaff(req, res) {
  const user = await UserModel.findOne({ _id: req.params.id, role: { $in: ADMIN_ROLES } });
  if (!user) throw ApiError.notFound("Staff member not found");
  if (String(user._id) === req.user.id) throw ApiError.badRequest("You cannot change your own role or access");
  if (user.role === "super_admin" && ((req.body.role && req.body.role !== "super_admin") || req.body.isBlocked)) {
    const supers = await UserModel.countDocuments({ role: "super_admin", isBlocked: false });
    if (supers <= 1) throw ApiError.badRequest("There must always be at least one active Super Admin");
  }
  if (req.body.role) user.role = req.body.role;
  if (req.body.isBlocked !== undefined) user.isBlocked = req.body.isBlocked;
  user.tokenVersion += 1;
  await user.save();
  res.json(user);
}
