import { z } from "zod";
import { pkPhone } from "./common.js";
import { newPassword, withPasswordPolicy } from "./password.js";

export const registerSchema = withPasswordPolicy(
  z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().toLowerCase().email(),
    phone: pkPhone.optional().or(z.literal("").transform(() => undefined)),
    password: newPassword,
  }),
);

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phone: pkPhone.optional().or(z.literal("").transform(() => undefined)),
});

export const changePasswordSchema = withPasswordPolicy(
  z.object({
    currentPassword: z.string().min(1),
    newPassword,
  }),
  "newPassword",
).refine((v) => v.newPassword !== v.currentPassword, {
  message: "Choose a password different from your current one",
  path: ["newPassword"],
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
});

// The password policy needs the account's email and name, so the controller checks it after finding the user.
export const resetPasswordSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/, "This reset link is invalid"),
  password: newPassword,
});
