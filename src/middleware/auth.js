import { env } from "../config/env.js";
import { ADMIN_ROLES, permissionsFor } from "../config/permissions.js";
import { UserModel } from "../models/index.js";
import { ApiError } from "../utils/ApiError.js";
import { verifyToken } from "../utils/jwt.js";

function extractToken(req) {
  const cookieToken = req.cookies?.[env.COOKIE_NAME];
  if (cookieToken) return cookieToken;
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) return header.slice(7);
  return undefined;
}

async function resolveUser(req) {
  const token = extractToken(req);
  if (!token) return;
  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    return;
  }
  const user = await UserModel.findById(payload.sub).select("name email role isBlocked tokenVersion").lean();
  if (!user || user.isBlocked || user.tokenVersion !== payload.v) return;
  req.user = {
    id: String(user._id),
    role: user.role,
    name: user.name,
    email: user.email,
    permissions: permissionsFor(user.role),
  };
}

/** Attaches req.user when a valid token is present; never rejects. */
export async function optionalAuth(req, _res, next) {
  await resolveUser(req);
  next();
}

export async function requireAuth(req, _res, next) {
  await resolveUser(req);
  if (!req.user) throw ApiError.unauthorized();
  next();
}

export async function requireAdmin(req, _res, next) {
  await resolveUser(req);
  if (!req.user) throw ApiError.unauthorized();
  if (!ADMIN_ROLES.includes(req.user.role)) throw ApiError.forbidden();
  next();
}

/** Must run after requireAdmin. Passes if the user has ANY of the listed permissions. */
export function requirePermission(...perms) {
  return (req, _res, next) => {
    if (!req.user) throw ApiError.unauthorized();
    if (!perms.some((p) => req.user.permissions.includes(p))) throw ApiError.forbidden();
    next();
  };
}
