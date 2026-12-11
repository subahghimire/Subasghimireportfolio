const GRAPH_VERSION = process.env.META_GRAPH_API_VERSION || "v27.0";

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

module.exports = async function handler(req, res) {
  const pageId = process.env.FACEBOOK_PAGE_ID;
  const pageToken = process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
  const pageName = process.env.FACEBOOK_PAGE_NAME || "Connected Facebook Page";

  if (req.method === "GET") {
    return send(res, 200, {
      configured: Boolean(pageId && pageToken),
      pageName: pageId && pageToken ? pageName : null
    });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return send(res, 405, { error: "Method not allowed." });
  }

  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) {
        return send(res, 403, { error: "Cross-origin request blocked." });
      }
    } catch {
      return send(res, 403, { error: "Invalid request origin." });
    }
  }

  if (!pageId || !pageToken) {
    return send(res, 503, {
      error: "Facebook Page connection is not configured yet. Add the Page ID and Page access token as server-side environment variables."
    });
  }

  try {
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 5_500_000) {
        return send(res, 413, { error: "Image is too large. Try a smaller export." });
      }
    }

    const payload = JSON.parse(raw || "{}");
    const caption = String(payload.caption || "").trim();
    const imageData = String(payload.imageData || "");
    const match = imageData.match(/^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) return send(res, 400, { error: "A valid PNG or JPEG design is required." });

    const image = Buffer.from(match[2], "base64");
    if (!image.length || image.length > 4_000_000) {
      return send(res, 413, { error: "Image must be smaller than 4 MB. Download and optimize it, then try again." });
    }

    const mime = match[1] === "png" ? "image/png" : "image/jpeg";
    const ext = mime === "image/png" ? "png" : "jpg";
    const form = new FormData();
    form.append("source", new Blob([image], { type: mime }), "24-hour-post." + ext);
    form.append("caption", caption);
    form.append("published", "true");
    form.append("access_token", pageToken);

    const response = await fetch(
      "https://graph.facebook.com/" + GRAPH_VERSION + "/" + encodeURIComponent(pageId) + "/photos",
      { method: "POST", body: form }
    );
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.error) {
      const message = result.error && result.error.message
        ? result.error.message
        : "Facebook could not publish this photo. Check the Page permissions and access token.";
      return send(res, 502, { error: message });
    }

    return send(res, 200, {
      success: true,
      postId: result.post_id || result.id || null,
      message: "Photo post published successfully."
    });
  } catch (error) {
    return send(res, 500, { error: "Publishing failed. " + String(error && error.message || "Please try again.") });
  }
};
