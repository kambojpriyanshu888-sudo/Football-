const {
  authConfig, hashSession, getSessionToken, clearSessionCookie,
  setNoStore, sendJson, isSameOrigin, requireJson, rpc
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

  const token = getSessionToken(req);
  if (token) {
    try {
      const config = authConfig();
      await rpc(config, "sw_revoke_auth_session", {
        p_session_hash: hashSession(token, config)
      });
    } catch (_) {
      return sendJson(res, 503, {error: "We could not sign you out. Please try again."});
    }
  }

  clearSessionCookie(req, res);
  return sendJson(res, 200, {ok: true});
};
