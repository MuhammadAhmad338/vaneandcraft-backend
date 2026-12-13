import bcrypt from "bcryptjs";
import { Schema, model } from "mongoose";

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    password: { type: String, required: true, select: false, minlength: 8 },
    role: {
      type: String,
      enum: ["customer", "super_admin", "admin", "order_manager", "inventory_manager"],
      default: "customer",
      index: true,
    },
    isBlocked: { type: Boolean, default: false },
    lastLoginAt: Date,
    // Bumped on password change / logout-everywhere to invalidate older JWTs.
    tokenVersion: { type: Number, default: 0 },
    // Login lockout: after MAX_FAILED_LOGINS wrong passwords the account is locked for LOCK_MINUTES.
    failedLogins: { type: Number, default: 0, select: false },
    lockUntil: { type: Date, default: null, select: false },
    // Password reset: only a SHA-256 hash of the emailed token is stored. Single use, short-lived.
    resetTokenHash: { type: String, default: null, select: false },
    resetTokenExpires: { type: Date, default: null, select: false },
    resetRequestedAt: { type: Date, default: null, select: false },
  },
  { timestamps: true },
);

userSchema.index({ name: "text", email: "text", phone: "text" });
userSchema.index({ phone: 1 });
userSchema.index({ resetTokenHash: 1 }, { sparse: true });

userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, 12);
});

userSchema.methods.comparePassword = function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

userSchema.set("toJSON", {
  transform: (_doc, ret) => {
    delete ret.password;
    delete ret.tokenVersion;
    delete ret.failedLogins;
    delete ret.lockUntil;
    delete ret.resetTokenHash;
    delete ret.resetTokenExpires;
    delete ret.resetRequestedAt;
    delete ret.__v;
    return ret;
  },
});

export const UserModel = model("User", userSchema);
