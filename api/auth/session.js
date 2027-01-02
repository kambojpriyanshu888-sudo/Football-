const {
  authConfig, hashSession, getSessionToken, getSafeUser,
  clearSessionCookie, setNoStore, sendJson, rpc
} = require("../../lib/auth");

module.exports = async function handler(req, res) {
  setNoStore(res);
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return sendJson(res, 405, {error: "Method not allowed."});
  }

  const token = getSessionToken(req);
  if (!token) return sendJson(res, 200, {authenticated: false, user: null});

  try {
    const config = authConfig();
    const result = await rpc(config, "sw_get_auth_session", {
      p_session_hash: hashSession(token, config)
    });
    const user = getSafeUser(result);
    if (!user) {
      clearSessionCookie(req, res);
      return sendJson(res, 200, {authenticated: false, user: null});
    }
    return sendJson(res, 200, {authenticated: true, user});
  } catch (_) {
    return sendJson(res, 503, {error: "The account service is temporarily unavailable."});
  }
};
