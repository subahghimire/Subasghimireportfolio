const crypto = require("crypto");

const COOKIE_USER = "fb_user_session";
const COOKIE_PAGE = "fb_page_session";
const COOKIE_STATE = "fb_oauth_state";

function key() {
  const secret = process.env.META_APP_SECRET;
  if (!secret) throw new Error("Meta App Secret is not configured on the server.");
  return crypto.createHash("sha256").update(secret).digest();
}
function seal(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}
function unseal(value) {
  if (!value) return null;
  try {
    const raw = Buffer.from(value, "base64url");
    if (raw.length < 29) return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const clear = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]);
    return JSON.parse(clear.toString("utf8"));
  } catch { return null; }
}
function cookies(req) {
  return Object.fromEntries(String(req.headers.cookie || "").split(";").map(v => {
    const i = v.indexOf("=");
    return i < 0 ? ["", ""] : [v.slice(0, i).trim(), decodeURIComponent(v.slice(i + 1).trim())];
  }).filter(v => v[0]));
}
function cookie(name, value, maxAge) {
  return name + "=" + encodeURIComponent(value || "") + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + (value ? maxAge : 0);
}
function setCookies(res, values) {
  res.setHeader("Set-Cookie", values);
}
function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}
function baseUrl(req) {
  const proto = String(req.headers["x-forwarded-proto"] || "https").split(",")[0].trim();
  return proto + "://" + req.headers.host;
}
async function graph(path, params) {
  const url = new URL("https://graph.facebook.com/" + (process.env.META_GRAPH_API_VERSION || "v27.0") + "/" + path.replace(/^\//, ""));
  Object.entries(params || {}).forEach(([k, v]) => url.searchParams.set(k, String(v)));
  const response = await fetch(url);
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) throw new Error(data.error?.message || "Meta Graph API request failed.");
  return data;
}
module.exports = { COOKIE_USER, COOKIE_PAGE, COOKIE_STATE, seal, unseal, cookies, cookie, setCookies, send, baseUrl, graph };
