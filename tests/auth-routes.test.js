const test = require("node:test");
const assert = require("node:assert/strict");

const requestOtp = require("../api/auth/request-otp");
const verifyOtp = require("../api/auth/verify-otp");
const sessionRoute = require("../api/auth/session");
const logout = require("../api/auth/logout");

function setAuthEnv(t, extra) {
  const keys = [
    "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "OTP_HASH_SECRET",
    "RESEND_API_KEY", "AUTH_EMAIL_FROM", "VERCEL", "NODE_ENV"
  ];
  const previous = {};
  keys.forEach((key) => { previous[key] = process.env[key]; delete process.env[key]; });
  Object.assign(process.env, {
    SUPABASE_URL: "https://project-ref.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test-key-not-real",
    OTP_HASH_SECRET: "test-hash-secret-which-is-at-least-thirty-two-bytes",
    RESEND_API_KEY: "re_test_not_a_real_key",
    AUTH_EMAIL_FROM: "ScoreWizard <login@example.test>",
    NODE_ENV: "test",
    ...(extra || {})
  });
  t.after(() => {
    keys.forEach((key) => {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    });
  });
}

function makeResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; }
  };
}

function postRequest(body) {
  return {
    method: "POST",
    headers: {
      origin: "https://scorewizard.example",
      host: "scorewizard.example",
      "content-type": "application/json",
      "x-forwarded-for": "203.0.113.10"
    },
    body
  };
}

function responseJson(data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: {"content-type": "application/json"}
  });
}

test("request OTP sends a real provider request only after rate-limit approval", async (t) => {
  setAuthEnv(t);
  const calls = [];
  const oldFetch = global.fetch;
  global.fetch = async (url, options) => {
    calls.push({url: String(url), options});
    if (String(url).includes("/rpc/sw_issue_email_otp")) {
      return responseJson({status: "ok"});
    }
    if (String(url) === "https://api.resend.com/emails") {
      const payload = JSON.parse(options.body);
      assert.deepEqual(payload.to, ["fan@example.com"]);
      assert.match(payload.html, /\b\d{6}\b/);
      assert.match(payload.text, /5 minutes/);
      return responseJson({id: "email_test_123"});
    }
    throw new Error("Unexpected URL: " + url);
  };
  t.after(() => { global.fetch = oldFetch; });

  const res = makeResponse();
  await requestOtp(postRequest({email: " Fan@Example.com "}), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ok, true);
  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /sw_issue_email_otp/);
  assert.equal(calls[1].url, "https://api.resend.com/emails");
});

test("request OTP does not call Resend when the database rate limit blocks it", async (t) => {
  setAuthEnv(t);
  let calls = 0;
  const oldFetch = global.fetch;
  global.fetch = async () => {
    calls += 1;
    return responseJson({status: "rate_limited", retry_after_seconds: 120});
  };
  t.after(() => { global.fetch = oldFetch; });

  const res = makeResponse();
  await requestOtp(postRequest({email: "fan@example.com"}), res);

  assert.equal(res.statusCode, 429);
  assert.equal(res.body.retryAfterSeconds, 120);
  assert.equal(calls, 1);
});

test("failed email delivery invalidates the generated OTP and is not reported as success", async (t) => {
  setAuthEnv(t);
  const calls = [];
  const oldFetch = global.fetch;
  global.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes("/rpc/sw_issue_email_otp")) return responseJson({status: "ok"});
    if (String(url) === "https://api.resend.com/emails") return responseJson({message: "domain not verified"}, 403);
    if (String(url).includes("/rpc/sw_invalidate_email_otp")) return responseJson({ok: true});
    throw new Error("Unexpected URL: " + url);
  };
  t.after(() => { global.fetch = oldFetch; });

  const res = makeResponse();
  await requestOtp(postRequest({email: "fan@example.com"}), res);

  assert.equal(res.statusCode, 502);
  assert.equal(res.body.ok, undefined);
  assert.ok(calls.some((url) => url.includes("sw_invalidate_email_otp")));
});

test("successful OTP verification creates an HttpOnly Secure session cookie", async (t) => {
  setAuthEnv(t, {VERCEL: "1"});
  const oldFetch = global.fetch;
  global.fetch = async (url, options) => {
    assert.match(String(url), /sw_verify_otp_and_create_session/);
    const payload = JSON.parse(options.body);
    assert.equal(payload.p_email, "fan@example.com");
    assert.equal(payload.p_code_hash.length, 64);
    assert.equal(payload.p_session_hash.length, 64);
    return responseJson({
      status: "ok",
      user: {id: "user-123", email: "fan@example.com", email_verified_at: "2027-01-02T00:00:00Z"}
    });
  };
  t.after(() => { global.fetch = oldFetch; });

  const res = makeResponse();
  await verifyOtp(postRequest({email: "fan@example.com", otp: "123456"}), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.user.email, "fan@example.com");
  assert.equal(res.body.session, undefined);
  assert.match(res.headers["set-cookie"], /^__Host-scorewizard_session=/);
  assert.match(res.headers["set-cookie"], /HttpOnly/);
  assert.match(res.headers["set-cookie"], /Secure/);
  assert.match(res.headers["set-cookie"], /SameSite=Lax/);
});

test("incorrect OTP is rejected without setting a session cookie", async (t) => {
  setAuthEnv(t);
  const oldFetch = global.fetch;
  global.fetch = async () => responseJson({status: "invalid"});
  t.after(() => { global.fetch = oldFetch; });

  const res = makeResponse();
  await verifyOtp(postRequest({email: "fan@example.com", otp: "000000"}), res);

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.user, undefined);
  assert.equal(res.headers["set-cookie"], undefined);
});

test("expired OTP receives an explicit expired response", async (t) => {
  setAuthEnv(t);
  const oldFetch = global.fetch;
  global.fetch = async () => responseJson({status: "expired"});
  t.after(() => { global.fetch = oldFetch; });

  const res = makeResponse();
  await verifyOtp(postRequest({email: "fan@example.com", otp: "123456"}), res);

  assert.equal(res.statusCode, 410);
  assert.match(res.body.error, /expired/i);
});

test("session endpoint returns unauthenticated without calling the database when no cookie exists", async (t) => {
  setAuthEnv(t);
  const oldFetch = global.fetch;
  global.fetch = async () => { throw new Error("DB should not be called"); };
  t.after(() => { global.fetch = oldFetch; });

  const res = makeResponse();
  await sessionRoute({method: "GET", headers: {host: "scorewizard.example"}}, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.authenticated, false);
});

test("session endpoint reads the user only from the server-side session record", async (t) => {
  setAuthEnv(t);
  const oldFetch = global.fetch;
  global.fetch = async (url, options) => {
    assert.match(String(url), /sw_get_auth_session/);
    assert.equal(JSON.parse(options.body).p_session_hash.length, 64);
    return responseJson({id: "user-123", email: "fan@example.com", email_verified_at: "2027-01-02T00:00:00Z"});
  };
  t.after(() => { global.fetch = oldFetch; });

  const res = makeResponse();
  await sessionRoute({
    method: "GET",
    headers: {host: "scorewizard.example", cookie: "scorewizard_session=opaque-random-session-token"}
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.authenticated, true);
  assert.equal(res.body.user.email, "fan@example.com");
});

test("logout revokes the server-side session and clears the cookie", async (t) => {
  setAuthEnv(t);
  let called = false;
  const oldFetch = global.fetch;
  global.fetch = async (url, options) => {
    called = true;
    assert.match(String(url), /sw_revoke_auth_session/);
    assert.equal(JSON.parse(options.body).p_session_hash.length, 64);
    return responseJson({ok: true});
  };
  t.after(() => { global.fetch = oldFetch; });

  const res = makeResponse();
  await logout({
    method: "POST",
    headers: {
      origin: "https://scorewizard.example",
      host: "scorewizard.example",
      "content-type": "application/json",
      cookie: "scorewizard_session=opaque-random-session-token"
    },
    body: {}
  }, res);

  assert.equal(called, true);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ok, true);
  assert.match(res.headers["set-cookie"], /Max-Age=0/);
});
