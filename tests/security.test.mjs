import assert from "node:assert/strict";
import test from "node:test";
import crypto from "node:crypto";
import { isBlockedIp, isBlockedHostname } from "../src/lib/urlGuard.ts";
import { checkRateLimit, recordRateLimitHit, clearRateLimit } from "../src/lib/rateLimit.ts";
import { hashPassword, verifyPassword, needsPasswordUpgrade } from "../src/lib/password.ts";

test("blocks private, loopback, metadata and reserved IPs", () => {
  for (const ip of [
    "127.0.0.1", "10.0.0.5", "172.16.3.4", "172.31.255.255", "192.168.1.1",
    "169.254.169.254", "100.64.1.1", "0.0.0.0", "224.0.0.1", "255.255.255.255",
    "::1", "::", "fe80::1", "fd00::1", "ff02::1", "::ffff:127.0.0.1", "2001:db8::1",
  ]) {
    assert.equal(isBlockedIp(ip), true, ip);
  }
  for (const ip of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "192.169.0.1", "2606:4700:4700::1111"]) {
    assert.equal(isBlockedIp(ip), false, ip);
  }
});

test("blocks internal hostnames and IP literals", () => {
  for (const host of ["localhost", "foo.localhost", "nas.local", "db.internal", "127.0.0.1", "[::1]"]) {
    assert.equal(isBlockedHostname(host), true, host);
  }
  for (const host of ["example.com", "nav.nelab.top", "8.8.8.8"]) {
    assert.equal(isBlockedHostname(host), false, host);
  }
});

test("rate limit triggers and recovers after window", () => {
  const key = "test:limit";
  clearRateLimit(key);
  const t0 = 1_000_000;
  for (let i = 0; i < 3; i++) {
    assert.equal(checkRateLimit(key, 3, 60_000, t0 + i).ok, true);
    recordRateLimitHit(key, 60_000, t0 + i);
  }
  const blocked = checkRateLimit(key, 3, 60_000, t0 + 10);
  assert.equal(blocked.ok, false);
  assert.ok(blocked.retryAfterSec > 0);
  assert.equal(checkRateLimit(key, 3, 60_000, t0 + 61_000).ok, true);
  clearRateLimit(key);
});

test("new hashes verify and need no upgrade", () => {
  const { salt, hash } = hashPassword("correct horse");
  assert.ok(hash.startsWith("pbkdf2$210000$"));
  assert.equal(verifyPassword("correct horse", salt, hash), true);
  assert.equal(verifyPassword("wrong", salt, hash), false);
  assert.equal(needsPasswordUpgrade(hash), false);
});

test("legacy 10k hashes still verify and are flagged for upgrade", () => {
  const salt = "0123456789abcdef";
  const legacy = crypto.pbkdf2Sync("old-password", salt, 10_000, 64, "sha512").toString("hex");
  assert.equal(verifyPassword("old-password", salt, legacy), true);
  assert.equal(verifyPassword("nope", salt, legacy), false);
  assert.equal(needsPasswordUpgrade(legacy), true);
});
