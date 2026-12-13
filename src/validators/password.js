import { z } from "zod";

/**
 * Password policy for new passwords (register, change password, staff accounts).
 * Keep in step with frontend/lib/password.ts, which shows the same rules live.
 * Login does not apply these rules, so passwords created before them keep working.
 */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

// The most common leaked passwords that would otherwise pass the character rules.
const COMMON = new Set([
  "password1!", "password@1", "password@123", "password123!", "p@ssw0rd", "p@ssword1", "passw0rd!",
  "qwerty@123", "qwerty123!", "welcome@123", "welcome1!", "admin@123", "admin123!", "abc@1234",
  "abcd@1234", "pakistan@123", "pakistan1!", "pakistan@1947", "iloveyou1!", "letmein1!", "changeme1!",
  "test@1234", "user@1234", "aa123456!", "asdf@1234", "zxcv@1234", "123456aa!", "q1w2e3r4!",
]);

export const passwordRules = [
  { test: (p) => p.length >= PASSWORD_MIN, message: `At least ${PASSWORD_MIN} characters` },
  { test: (p) => /[a-z]/.test(p), message: "A lowercase letter" },
  { test: (p) => /[A-Z]/.test(p), message: "An uppercase letter" },
  { test: (p) => /\d/.test(p), message: "A number" },
  { test: (p) => /[^A-Za-z0-9]/.test(p), message: "A symbol, such as ! @ # $" },
];

/** Returns a message explaining why a password is rejected, or null when it is acceptable. */
export function passwordProblem(password, { email, name } = {}) {
  const missing = passwordRules.filter((r) => !r.test(password)).map((r) => r.message.toLowerCase());
  if (missing.length) return `Password needs ${missing.join(", ")}`;
  const lower = password.toLowerCase();
  if (COMMON.has(lower)) return "This password is too common. Choose something less predictable.";
  const local = email?.split("@")[0]?.toLowerCase();
  if (local && local.length >= 4 && lower.includes(local)) return "Don't include your email address in your password.";
  const first = name?.trim().split(/\s+/)[0]?.toLowerCase();
  if (first && first.length >= 4 && lower.includes(first)) return "Don't include your name in your password.";
  return null;
}

export const newPassword = z.string().min(1, "Enter a password").max(PASSWORD_MAX, `At most ${PASSWORD_MAX} characters`);

/** Adds the policy check to an object schema that has a password field plus optional email/name. */
export function withPasswordPolicy(schema, field = "password") {
  return schema.superRefine((v, ctx) => {
    const problem = passwordProblem(v[field] ?? "", { email: v.email, name: v.name });
    if (problem) ctx.addIssue({ code: "custom", path: [field], message: problem });
  });
}
