const crypto = require("node:crypto");

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
const PROD_COOKIE = "__Host-scorewizard_session";
const DEV_COOKIE = "scorewizard_session";

function requiredEnv(name) {
  const value = process.env[name];
  if (!value || !String(value).trim()) {
    const error = new Error("Authentication is not configured yet.");
    error.code = "AUTH_NOT_CONFIGURED";
    throw error;
  }
  return String(value).trim();
}

function requiredSecret() {
  const secret = requiredEnv("OTP_HASH_SECRET");
  if (Buffer.byteLength(secret, "utf8") < 32) {
    const error = new Error("OTP_HASH_SECRET must be at least 32 bytes.");
    error.code = "AUTH_NOT_CONFIGURED";
    throw error;
  }
  return secret;
}

function authConfig() {
  return {
    supabaseUrl: requiredEnv("SUPABASE_URL").replace(/\/+$/, ""),
    serviceKey: requiredEnv("SUPABASE_SERVICE_ROLE_KEY"),
    hashSecret: requiredSecret()
  };
}

function hashValue(value, config) {
  return crypto.createHmac("sha256", config.hashSecret).update(String(value)).digest("hex");
}

function hashOtp(email, otp, config) {
  return hashValue("otp:" + email + ":" + otp, config);
}

function hashSession(token, config) {
  return hashValue("session:" + token, config);
}

function hashBucket(type, value, config) {
  return hashValue("rate:" + type + ":" + value, config);
}

function normalizeEmail(value) {
  const email = String(value || "").trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return null;
  return email;
}

function getClientIp(req) {
  const raw = req.headers["x-vercel-forwarded-for"] ||
    req.headers["x-forwarded-for"] ||
    req.headers["x-real-ip"] ||
    "unknown";
  return String(raw).split(",")[0].trim().slice(0, 100) || "unknown";
}

function cookieName(req) {
  const forwardedProto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim();
  const secure = forwardedProto === "https" || process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
  return secure ? PROD_COOKIE : DEV_COOKIE;
}

function readCookie(req, name) {
  const header = String(req.headers.cookie || "");
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    if (key === name) return part.slice(index + 1).trim();
  }
  return null;
}

function writeSessionCookie(req, res, token) {
  const name = cookieName(req);
  const secure = name === PROD_COOKIE ? "; Secure" : "";
  const expires = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toUTCString();
  res.setHeader("Set-Cookie",
    name + "=" + token +
    "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" + SESSION_TTL_SECONDS +
    "; Expires=" + expires + secure
  );
}

function clearSessionCookie(req, res) {
  const name = cookieName(req);
  const secure = name === PROD_COOKIE ? "; Secure" : "";
  res.setHeader("Set-Cookie",
    name + "=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT" + secure
  );
}

function setNoStore(res) {
  res.setHeader("Cache-Control", "no-store, max-age=0, must-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Vary", "Cookie");
}

function sendJson(res, status, payload) {
  res.status(status).json(payload);
}

function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body); } catch (_) { return null; }
  }
  return null;
}

function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originUrl = new URL(origin);
    const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
    return Boolean(host && originUrl.host.toLowerCase() === host.toLowerCase());
  } catch (_) {
    return false;
  }
}

function requireJson(req) {
  const contentType = String(req.headers["content-type"] || "").toLowerCase();
  return contentType.includes("application/json");
}

async function rpc(config, functionName, args) {
  const response = await fetch(config.supabaseUrl + "/rest/v1/rpc/" + functionName, {
    method: "POST",
    headers: {
      apikey: config.serviceKey,
      Authorization: "Bearer " + config.serviceKey,
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(10000)
  });

  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { data = null; }
  if (!response.ok) {
    const error = new Error("Authentication database request failed.");
    error.code = "AUTH_DATABASE_ERROR";
    error.status = response.status;
    throw error;
  }
  return data;
}

function authEmailHtml(otp) {
  return '<!doctype html><html><body style="margin:0;background:#080b0e;padding:36px 16px;font-family:Arial,sans-serif;color:#f4f6f8">' +
    '<div style="max-width:480px;margin:0 auto;background:#11171d;border:1px solid #2a3540;border-radius:18px;padding:30px">' +
    '<div style="font-size:22px;font-weight:800;letter-spacing:-.6px">Score<span style="color:#c8f36b">Wizard</span></div>' +
    '<p style="margin:28px 0 8px;color:#c8f36b;font-size:11px;font-weight:800;letter-spacing:2px">EMAIL VERIFICATION</p>' +
    '<h1 style="margin:0 0 12px;font-size:25px;line-height:1.2">Your sign-in code</h1>' +
    '<p style="margin:0;color:#aeb8c2;line-height:1.6">Enter this six-digit code in ScoreWizard to sign in or create your account.</p>' +
    '<div style="margin:26px 0;padding:18px 12px;border:1px solid #394733;border-radius:12px;background:#1b2418;text-align:center;font-size:34px;letter-spacing:10px;font-weight:800;color:#d7ff91">' +
    otp + '</div>' +
    '<p style="margin:0;color:#aeb8c2;line-height:1.6">This code expires in <strong style="color:#f4f6f8">5 minutes</strong> and can be used only once.</p>' +
    '<p style="margin:22px 0 0;color:#8994a0;font-size:12px;line-height:1.6">Security notice: Never share this code with anyone. ScoreWizard support will never ask you for it. If you did not request this code, you can safely ignore this email.</p>' +
    '<div style="margin-top:28px;padding-top:16px;border-top:1px solid #29313a;color:#76818d;font-size:11px">ScoreWizard · Football lives here.</div>' +
    '</div></body></html>';
}

function authEmailText(otp) {
  return "Your ScoreWizard sign-in code is " + otp +
    ". It expires in 5 minutes and can be used once. Never share this code with anyone. " +
    "If you did not request it, ignore this email.";
}

async function sendOtpEmail(email, otp) {
  const apiKey = requiredEnv("RESEND_API_KEY");
  const from = requiredEnv("AUTH_EMAIL_FROM");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + apiKey,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from,
      to: [email],
      subject: "Your ScoreWizard sign-in code",
      html: authEmailHtml(otp),
      text: authEmailText(otp)
    }),
    signal: AbortSignal.timeout(15000)
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.id) {
    const error = new Error("The email provider did not accept the message.");
    error.code = "EMAIL_DELIVERY_FAILED";
    error.status = response.status;
    throw error;
  }
  return body.id;
}

function createSessionToken() {
  return crypto.randomBytes(32).toString("base64url");
}

function getSessionToken(req) {
  return readCookie(req, cookieName(req));
}

function getSafeUser(value) {
  if (!value || typeof value !== "object" || !value.id || !value.email) return null;
  return {
    id: String(value.id),
    email: String(value.email),
    emailVerifiedAt: value.email_verified_at || null
  };
}

module.exports = {
  SESSION_TTL_SECONDS,
  authConfig,
  hashValue,
  hashOtp,
  hashSession,
  hashBucket,
  normalizeEmail,
  getClientIp,
  writeSessionCookie,
  clearSessionCookie,
  setNoStore,
  sendJson,
  readJsonBody,
  isSameOrigin,
  requireJson,
  rpc,
  sendOtpEmail,
  createSessionToken,
  getSessionToken,
  getSafeUser
};
