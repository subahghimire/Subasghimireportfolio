const {
  COOKIE_USER, COOKIE_PAGE, COOKIE_STATE, seal, unseal, cookies, cookie,
  setCookies, send, baseUrl, graph
} = require("./_facebook-session");

module.exports = async function handler(req, res) {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  if (!appId || !appSecret) {
    if (req.method === "GET" && req.query?.action === "status") {
      return send(res, 200, { configured: false, connected: false, message: "Meta App setup is incomplete." });
    }
    return send(res, 503, { error: "Facebook connection setup is incomplete. Meta App ID and App Secret must be configured in Vercel." });
  }

  const action = String(req.query?.action || "status");
  const jar = cookies(req);
  const redirectUri = baseUrl(req) + "/api/facebook-auth?action=callback";

  try {
    if (req.method === "GET" && action === "connect") {
      const state = require("crypto").randomBytes(24).toString("hex");
      const url = new URL("https://www.facebook.com/" + (process.env.META_GRAPH_API_VERSION || "v27.0") + "/dialog/oauth");
      url.searchParams.set("client_id", appId);
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("state", state);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("scope", "pages_show_list,pages_read_engagement,pages_manage_posts");
      setCookies(res, [cookie(COOKIE_STATE, state, 600)]);
      res.statusCode = 302;
      res.setHeader("Location", url.toString());
      return res.end();
    }

    if (req.method === "GET" && action === "callback") {
      const state = String(req.query?.state || "");
      const code = String(req.query?.code || "");
      if (!state || state !== jar[COOKIE_STATE]) return send(res, 400, { error: "Facebook security check failed. Please connect again." });
      if (req.query?.error) return send(res, 400, { error: "Facebook login was cancelled or not approved." });
      if (!code) return send(res, 400, { error: "Facebook did not return an authorization code." });

      const short = await graph("oauth/access_token", { client_id: appId, client_secret: appSecret, redirect_uri: redirectUri, code });
      const long = await graph("oauth/access_token", { grant_type: "fb_exchange_token", client_id: appId, client_secret: appSecret, fb_exchange_token: short.access_token });
      setCookies(res, [
        cookie(COOKIE_USER, seal({ accessToken: long.access_token }), Math.min(Number(long.expires_in || 5184000), 5184000)),
        cookie(COOKIE_PAGE, "", 0),
        cookie(COOKIE_STATE, "", 0)
      ]);
      res.statusCode = 302;
      res.setHeader("Location", baseUrl(req) + "/news-thumbnail-maker.html?facebook=connected");
      return res.end();
    }

    if (req.method === "GET" && action === "status") {
      const user = unseal(jar[COOKIE_USER]);
      const selected = unseal(jar[COOKIE_PAGE]);
      if (!user?.accessToken) return send(res, 200, { configured: true, connected: false, pages: [] });
      const data = await graph("me/accounts", { fields: "id,name,access_token,tasks", limit: 100, access_token: user.accessToken });
      const pages = (data.data || []).filter(p => !Array.isArray(p.tasks) || p.tasks.some(t => ["CREATE_CONTENT", "MANAGE"].includes(t)));
      return send(res, 200, {
        configured: true, connected: true,
        selectedPage: selected ? { id: selected.pageId, name: selected.pageName } : null,
        pages: pages.map(p => ({ id: p.id, name: p.name }))
      });
    }

    if (req.method === "POST" && action === "select") {
      const user = unseal(jar[COOKIE_USER]);
      if (!user?.accessToken) return send(res, 401, { error: "Please connect your Facebook account first." });
      let body = req.body;
      if (typeof body === "string") body = JSON.parse(body || "{}");
      if (!body || typeof body !== "object") body = {};
      const pageId = String(body.pageId || "");
      const data = await graph("me/accounts", { fields: "id,name,access_token,tasks", limit: 100, access_token: user.accessToken });
      const page = (data.data || []).find(p => p.id === pageId);
      if (!page || !page.access_token) return send(res, 403, { error: "That Page is not available to this Facebook account." });
      if (Array.isArray(page.tasks) && !page.tasks.some(t => ["CREATE_CONTENT", "MANAGE"].includes(t))) {
        return send(res, 403, { error: "Your Facebook account does not have permission to publish to this Page." });
      }
      setCookies(res, [cookie(COOKIE_PAGE, seal({ pageId: page.id, pageName: page.name, accessToken: page.access_token }), 5184000)]);
      return send(res, 200, { success: true, pageName: page.name });
    }

    if (req.method === "POST" && action === "disconnect") {
      setCookies(res, [cookie(COOKIE_USER, "", 0), cookie(COOKIE_PAGE, "", 0), cookie(COOKIE_STATE, "", 0)]);
      return send(res, 200, { success: true });
    }

    res.setHeader("Allow", "GET, POST");
    return send(res, 405, { error: "Method not allowed." });
  } catch (error) {
    return send(res, 502, { error: error.message || "Facebook connection failed." });
  }
};
