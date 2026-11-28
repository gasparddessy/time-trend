import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Constant-time verification of an Authorization: Bearer <ADMIN_TOKEN> header.
 * Fails closed whenever expectedToken is unset or empty.
 */
export function verifyAdminToken(
  authHeader: string | string[] | undefined,
  expectedToken: string | undefined
): boolean {
  const secret = (expectedToken || "").trim();
  if (!secret) return false;

  const rawHeader = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (!rawHeader || typeof rawHeader !== "string") return false;

  const match = rawHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  const provided = match[1].trim();
  if (!provided) return false;

  const a = createHash("sha256").update(provided, "utf8").digest();
  const b = createHash("sha256").update(secret, "utf8").digest();
  return timingSafeEqual(a, b);
}
