const {
  SESSION_TTL_SECONDS, authConfig, hashOtp, hashBucket, hashSession,
  normalizeEmail, getClientIp, writeSessionCookie, setNoStore, sendJson,
  readJsonBody, isSameOrigin, requireJson, rpc, createSessionToken, getSafeUser
} = require("../../lib/auth");

module.exports = async function handler(req, res) {
  setNoStore(res);
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendJson(res, 405, {error: "Method not allowed."});
  }
  if (!isSameOrigin(req) || !requireJson(req)) {
    return sendJson(res, 403, {error: "This request could not be accepted."});
  }

  const body = readJsonBody(req);
  const email = normalizeEmail(body && body.email);
  const otp = String(body && body.otp || "").trim();
  if (!email) return sendJson(res, 400, {error: "Enter a valid email address."});
  if (!/^\d{6}$/.test(otp)) return sendJson(res, 400, {error: "Enter the six-digit code from your email."});

  try {
    const config = authConfig();
    const ip = getClientIp(req);
    const ipKey = hashBucket("ip", ip, config);
    const emailKey = hashBucket("email", email, config);
    const sessionToken = createSessionToken();
    const sessionHash = hashSession(sessionToken, config);
    const result = await rpc(config, "sw_verify_otp_and_create_session", {
      p_email: email,
      p_code_hash: hashOtp(email, otp, config),
      p_email_key: emailKey,
      p_ip_key: ipKey,
      p_session_hash: sessionHash,
      p_session_expires_at: new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString(),
      p_user_agent: String(req.headers["user-agent"] || "").slice(0, 500),
      p_ip_hash: ipKey
    });

    if (!result || result.status !== "ok") {
      if (result && result.status === "rate_limited") {
        return sendJson(res, 429, {error: "Too many verification attempts. Please try again later."});
      }
      if (result && result.status === "expired") {
        return sendJson(res, 410, {error: "That code has expired. Request a new code."});
      }
      if (result && result.status === "attempts_exceeded") {
        return sendJson(res, 429, {error: "Too many incorrect codes. Request a new code to continue."});
      }
      return sendJson(res, 400, {error: "That code is incorrect or has expired."});
    }

    const user = getSafeUser(result.user);
    if (!user) return sendJson(res, 500, {error: "We could not create your session. Please try again."});
    writeSessionCookie(req, res, sessionToken);
    return sendJson(res, 200, {ok: true, user});
  } catch (error) {
    if (error.code === "AUTH_NOT_CONFIGURED") {
      return sendJson(res, 503, {error: "Email sign-in is not configured yet."});
    }
    return sendJson(res, 503, {error: "We could not verify the code right now. Please try again."});
  }
};
