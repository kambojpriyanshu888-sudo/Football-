const test = require("node:test");
const assert = require("node:assert/strict");

const {normalizeEmail, hashOtp, hashSession, authConfig} = require("../lib/auth");

test("email normalisation accepts valid addresses and lowercases them", () => {
  assert.equal(normalizeEmail("  Fan@Example.com "), "fan@example.com");
});

test("email validation rejects malformed and oversized addresses", () => {
  assert.equal(normalizeEmail("not-an-email"), null);
  assert.equal(normalizeEmail(""), null);
  assert.equal(normalizeEmail("a".repeat(250) + "@example.com"), null);
});

test("OTP hashes are scoped to email and secret", () => {
  const config = {hashSecret: "a".repeat(64)};
  assert.equal(hashOtp("fan@example.com", "123456", config), hashOtp("fan@example.com", "123456", config));
  assert.notEqual(hashOtp("fan@example.com", "123456", config), hashOtp("other@example.com", "123456", config));
  assert.notEqual(hashOtp("fan@example.com", "123456", config), hashOtp("fan@example.com", "654321", config));
});

test("session hashes are deterministic but do not expose the raw session token", () => {
  const config = {hashSecret: "b".repeat(64)};
  const raw = "random-session-token";
  const hashed = hashSession(raw, config);
  assert.equal(hashed, hashSession(raw, config));
  assert.notEqual(hashed, raw);
  assert.equal(hashed.length, 64);
});

test("missing server secrets fail closed", () => {
  const prior = process.env.SUPABASE_URL;
  delete process.env.SUPABASE_URL;
  assert.throws(() => authConfig(), {code: "AUTH_NOT_CONFIGURED"});
  if (prior) process.env.SUPABASE_URL = prior;
});
