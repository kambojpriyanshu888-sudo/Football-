const crypto = require("node:crypto");
const {
  authConfig, hashOtp, hashBucket, normalizeEmail, getClientIp,
  setNoStore, sendJson, readJsonBody, isSameOrigin, requireJson, rpc, sendOtpEmail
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
  if (!email) return sendJson(res, 400, {error: "Enter a valid email address."});

  try {
    const config = authConfig();
    const ip = getClientIp(req);
    const ipKey = hashBucket("ip", ip, config);
    const emailKey = hashBucket("email", email, config);
    const pairKey = hashBucket("pair", email + "|" + ip, config);
    const otp = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
    const codeHash = hashOtp(email, otp, config);
    const result = await rpc(config, "sw_issue_email_otp", {
      p_email: email,
      p_code_hash: codeHash,
      p_email_key: emailKey,
      p_ip_key: ipKey,
      p_pair_key: pairKey,
      p_expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      p_resend_after: new Date(Date.now() + 60 * 1000).toISOString(),
      p_ip_hash: ipKey
    });

    if (!result || result.status !== "ok") {
      const retry = Math.max(1, Number(result && result.retry_after_seconds) || 60);
      if (result && result.status === "cooldown") {
        return sendJson(res, 429, {error: "Please wait before requesting another code.", retryAfterSeconds: retry});
      }
      if (result && result.status === "rate_limited") {
        return sendJson(res, 429, {error: "Too many code requests. Please try again later.", retryAfterSeconds: retry});
      }
      return sendJson(res, 503, {error: "The sign-in service is temporarily unavailable."});
    }

    try {
      await sendOtpEmail(email, otp);
    } catch (emailError) {
      await rpc(config, "sw_invalidate_email_otp", {p_email: email, p_code_hash: codeHash}).catch(() => null);
      if (emailError.code === "AUTH_NOT_CONFIGURED") {
        return sendJson(res, 503, {error: "Email delivery is not configured. Please contact the site administrator."});
      }
      return sendJson(res, 502, {error: "We could not send the email. Please try again later."});
    }

    return sendJson(res, 200, {
      ok: true,
      message: "A verification code has been sent if this address is eligible.",
      expiresInSeconds: 300,
      resendAfterSeconds: 60
    });
  } catch (error) {
    if (error.code === "AUTH_NOT_CONFIGURED") {
      return sendJson(res, 503, {error: "Email sign-in is not configured yet."});
    }
    return sendJson(res, 503, {error: "The sign-in service is temporarily unavailable."});
  }
};
