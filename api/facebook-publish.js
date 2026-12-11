const { COOKIE_PAGE, unseal, cookies, send } = require("./_facebook-session");
const GRAPH_VERSION = process.env.META_GRAPH_API_VERSION || "v27.0";

module.exports = async function handler(req, res) {
  if (req.method === "GET") {
    const selected = unseal(cookies(req)[COOKIE_PAGE]);
    return send(res, 200, { configured: Boolean(selected?.pageId && selected?.accessToken), pageName: selected?.pageName || null });
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return send(res, 405, { error: "Method not allowed." });
  }

  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin && host) {
    try { if (new URL(origin).host !== host) return send(res, 403, { error: "Cross-origin request blocked." }); }
    catch { return send(res, 403, { error: "Invalid request origin." }); }
  }

  const selected = unseal(cookies(req)[COOKIE_PAGE]);
  if (!selected?.pageId || !selected?.accessToken) {
    return send(res, 401, { error: "पहिले Connect Facebook गरेर आफ्नो Page छान्नुहोस्।" });
  }

  try {
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 5_500_000) return send(res, 413, { error: "Image is too large. Try a smaller export." });
    }
    const payload = JSON.parse(raw || "{}");
    const caption = String(payload.caption || "").trim();
    const imageData = String(payload.imageData || "");
    const match = imageData.match(/^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) return send(res, 400, { error: "A valid PNG or JPEG design is required." });
    const image = Buffer.from(match[2], "base64");
    if (!image.length || image.length > 4_000_000) return send(res, 413, { error: "Image must be smaller than 4 MB. Try a smaller export." });

    const mime = match[1] === "png" ? "image/png" : "image/jpeg";
    const form = new FormData();
    form.append("source", new Blob([image], { type: mime }), mime === "image/png" ? "24-hour-post.png" : "24-hour-post.jpg");
    form.append("caption", caption);
    form.append("published", "true");
    form.append("access_token", selected.accessToken);

    const response = await fetch("https://graph.facebook.com/" + GRAPH_VERSION + "/" + encodeURIComponent(selected.pageId) + "/photos", { method: "POST", body: form });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.error) return send(res, 502, { error: result.error?.message || "Facebook could not publish this photo. Check Page permissions." });
    return send(res, 200, { success: true, postId: result.post_id || result.id || null, message: "Photo post published successfully." });
  } catch (error) {
    return send(res, 500, { error: "Publishing failed. " + String(error?.message || "Please try again.") });
  }
};
