import { env } from "./env.js";

/**
 * Admin access is derived from the current environment allowlist.
 * An unverified or missing email can never receive admin access.
 */
export const isAdminEmail = (
  email: string | null | undefined,
  emailVerified: boolean,
): boolean => {
  if (!email || !emailVerified) {
    return false;
  }

  const normalizedEmail = email.trim().toLowerCase();

  if (!normalizedEmail) {
    return false;
  }

  const allowedEmails = env.ADMIN_EMAILS.split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  return allowedEmails.includes(normalizedEmail);
};
