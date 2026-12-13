import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { env } from "../config/env.js";
import { permissionsFor } from "../config/permissions.js";
import { UserModel, getSettings } from "../models/index.js";
import { passwordResetEmail, sendEmail } from "../services/email.service.js";
import { passwordProblem } from "../validators/password.js";
import { ApiError } from "../utils/ApiError.js";
import { clearAuthCookie, setAuthCookie, signToken } from "../utils/jwt.js";

function serialize(user) {
  return { ...user.toJSON(), permissions: permissionsFor(user.role) };
}

function issue(res, user) {
  const token = signToken({ sub: String(user._id), role: user.role, v: user.tokenVersion });
  setAuthCookie(res, token);
  return token;
}

export async function register(req, res) {
  const { name, email, phone, password } = req.body;
  if (await UserModel.exists({ email })) throw ApiError.conflict("An account with this email already exists");
  const user = await UserModel.create({ name, email, phone, password, role: "customer" });
  const token = issue(res, user);
  res.status(201).json({ user: serialize(user), token });
}

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
// Compared against when the email is unknown, so both cases take the same time.
const DUMMY_HASH = bcrypt.hashSync("timing-equaliser-not-a-real-password", 12);

/**
 * Checks email + password with a per-account lockout. Unknown email and wrong password
 * give the same message and take the same time, so accounts can't be discovered this way.
 */
async function authenticate(email, password) {
  const user = await UserModel.findOne({ email }).select("+password +failedLogins +lockUntil");
  if (!user) {
    await bcrypt.compare(password, DUMMY_HASH);
    throw ApiError.unauthorized("Invalid email or password");
  }
  if (user.lockUntil && user.lockUntil > new Date()) {
    const mins = Math.ceil((user.lockUntil.getTime() - Date.now()) / 60_000);
    throw new ApiError(429, `Too many failed attempts. Try again in ${mins} minute${mins === 1 ? "" : "s"}.`);
  }
  if (!(await user.comparePassword(password))) {
    const failed = (user.failedLogins ?? 0) + 1;
    if (failed >= MAX_FAILED_LOGINS) {
      await UserModel.updateOne({ _id: user._id }, { failedLogins: 0, lockUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) });
      throw new ApiError(429, `Too many failed attempts. Try again in ${LOCK_MINUTES} minutes.`);
    }
    await UserModel.updateOne({ _id: user._id }, { failedLogins: failed });
    throw ApiError.unauthorized("Invalid email or password");
  }
  if (user.failedLogins || user.lockUntil) {
    user.failedLogins = 0;
    user.lockUntil = null;
  }
  return user;
}

export async function login(req, res) {
  const { email, password } = req.body;
  const user = await authenticate(email, password);
  if (user.isBlocked) throw ApiError.forbidden("This account has been suspended. Please contact support.");
  user.lastLoginAt = new Date();
  await user.save();
  const token = issue(res, user);
  res.json({ user: serialize(user), token });
}

/** Admin login: same as login but rejects non-staff accounts. */
export async function adminLogin(req, res) {
  const { email, password } = req.body;
  const user = await authenticate(email, password);
  if (user.role === "customer") throw ApiError.forbidden("This account does not have admin access");
  if (user.isBlocked) throw ApiError.forbidden("This account has been suspended");
  user.lastLoginAt = new Date();
  await user.save();
  const token = issue(res, user);
  res.json({ user: serialize(user), token });
}

export async function logout(_req, res) {
  clearAuthCookie(res);
  res.json({ ok: true });
}

export async function me(req, res) {
  const user = await UserModel.findById(req.user.id);
  if (!user) throw ApiError.unauthorized();
  res.json({ user: serialize(user) });
}

export async function updateProfile(req, res) {
  const user = await UserModel.findById(req.user.id);
  if (req.body.name !== undefined) user.name = req.body.name;
  if (req.body.phone !== undefined) user.phone = req.body.phone;
  await user.save();
  res.json({ user: serialize(user) });
}

export async function changePassword(req, res) {
  const user = await UserModel.findById(req.user.id).select("+password");
  if (!(await user.comparePassword(req.body.currentPassword)))
    throw ApiError.badRequest("Current password is incorrect", { currentPassword: ["Current password is incorrect"] });
  user.password = req.body.newPassword;
  user.tokenVersion += 1; // sign out other sessions
  await user.save();
  issue(res, user);
  res.json({ ok: true });
}

const RESET_MINUTES = 30;
const RESET_RESEND_SECONDS = 60;
const sha256 = (v) => crypto.createHash("sha256").update(v).digest("hex");

/**
 * Always answers the same way, before doing any work, so neither the message nor the response
 * time shows whether an account exists. The email (if any) is sent after the response.
 */
export async function forgotPassword(req, res) {
  const { email } = req.body;
  res.json({ ok: true });

  try {
    const user = await UserModel.findOne({ email }).select("+resetRequestedAt");
    if (!user || user.isBlocked) return;
    // Don't send another email if one went out in the last minute.
    if (user.resetRequestedAt && Date.now() - user.resetRequestedAt.getTime() < RESET_RESEND_SECONDS * 1000) return;

    const token = crypto.randomBytes(32).toString("hex");
    await UserModel.updateOne(
      { _id: user._id },
      {
        resetTokenHash: sha256(token),
        resetTokenExpires: new Date(Date.now() + RESET_MINUTES * 60_000),
        resetRequestedAt: new Date(),
      },
    );
    const settings = await getSettings();
    const link = `${env.CLIENT_URL}/account/reset-password?token=${token}`;
    await sendEmail({
      to: user.email,
      ...passwordResetEmail({ storeName: settings.storeName, name: user.name.split(" ")[0], link, minutes: RESET_MINUTES }),
    });
  } catch (e) {
    console.error("[forgot-password] failed:", e);
  }
}

export async function resetPassword(req, res) {
  const { token, password } = req.body;
  const user = await UserModel.findOne({ resetTokenHash: sha256(token), resetTokenExpires: { $gt: new Date() } }).select(
    "+password",
  );
  if (!user) throw ApiError.badRequest("This reset link is invalid or has expired. Please request a new one.");
  if (user.isBlocked) throw ApiError.forbidden("This account has been suspended. Please contact support.");

  const problem = passwordProblem(password, { email: user.email, name: user.name });
  if (problem) throw ApiError.badRequest(problem, { password: [problem] });

  user.password = password;
  user.resetTokenHash = null; // single use
  user.resetTokenExpires = null;
  user.failedLogins = 0;
  user.lockUntil = null;
  user.tokenVersion += 1; // sign out every other device
  await user.save();
  issue(res, user);
  res.json({ user: serialize(user) });
}
