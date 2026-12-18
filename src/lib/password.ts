import crypto from "crypto";

// OWASP-recommended PBKDF2-HMAC-SHA512 iteration count.
export const PBKDF2_ITERATIONS = 210_000;
const LEGACY_ITERATIONS = 10_000;
const PREFIX = "pbkdf2$";

export function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString("hex");
  const digest = crypto
    .pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 64, "sha512")
    .toString("hex");
  return { salt, hash: `${PREFIX}${PBKDF2_ITERATIONS}$${digest}` };
}

function parseHash(hash: string): { iterations: number; digest: string } {
  if (hash.startsWith(PREFIX)) {
    const [, iterStr, digest] = hash.split("$");
    const iterations = Number(iterStr);
    if (Number.isInteger(iterations) && iterations > 0 && digest) {
      return { iterations, digest };
    }
  }
  // Legacy hashes were stored as bare hex at 10k iterations.
  return { iterations: LEGACY_ITERATIONS, digest: hash };
}

export function verifyPassword(password: string, salt: string, hash: string): boolean {
  const { iterations, digest } = parseHash(hash);
  const verifyDigest = crypto
    .pbkdf2Sync(password, salt, iterations, 64, "sha512")
    .toString("hex");
  const a = Buffer.from(digest, "hex");
  const b = Buffer.from(verifyDigest, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** True when the stored hash predates the current iteration count. */
export function needsPasswordUpgrade(hash: string): boolean {
  return parseHash(hash).iterations < PBKDF2_ITERATIONS;
}
