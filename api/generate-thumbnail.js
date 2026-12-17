export default async function handler(req, res) {
  const origin = req.headers.origin || "";
  const allowedOrigins = ["https://subas-ghimire.vercel.app", "https://subas-ghimire.com.np", "https://www.subas-ghimire.com.np"];
  let allowed = allowedOrigins.includes(origin);
  try { const host = new URL(origin).hostname; if (host.endsWith(".vercel.app") && host.startsWith("subas-ghimire-")) allowed = true; } catch {}
  if (allowed) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Vary", "Origin");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const keys = [...new Set([process.env.GEMINI_API_KEY, process.env.SUBAS_ASSISTANCE].map(v => typeof v === "string" ? v.trim() : "").filter(Boolean))];
  if (!keys.length) return res.status(503).json({ error: "Image generation API key is not configured. Add GEMINI_API_KEY or SUBAS_ASSISTANCE in Vercel Environment Variables.", code: "IMAGE_API_KEY_MISSING" });

  try {
    let body = req.body;
    if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = {}; } }
    const topic = typeof body?.topic === "string" ? body.topic.trim().slice(0, 400) : "";
    const headline = typeof body?.headline === "string" ? body.headline.trim().slice(0, 100) : "";
    const expression = ["shocked", "excited", "serious"].includes(body?.expression) ? body.expression : "serious";
    const image = body?.image;
    const mimeType = typeof image?.mimeType === "string" ? image.mimeType : "";
    const data = typeof image?.data === "string" ? image.data : "";
    if (!topic || !headline) return res.status(400).json({ error: "Topic and headline are required." });
    if (!/^image\/(jpeg|png|webp)$/.test(mimeType)) return res.status(400).json({ error: "Upload a JPG, PNG, or WEBP photo." });
    if (!data || data.length > 10_000_000) return res.status(413).json({ error: "Photo is too large. Use an image under 7 MB." });
    if (headline.split(/\s+/).filter(Boolean).length > 7) return res.status(400).json({ error: "Keep the headline to 3–7 words for a readable thumbnail." });

    const prompt = [
      "Create a photorealistic, premium, high-click YouTube news thumbnail BACKGROUND image in a wide 16:9 composition.",
      "Use the supplied photo as the identity reference for the main person. Preserve the person's recognizable face, facial proportions, skin tone, hairstyle and age; do not beautify, redesign, or replace the person.",
      "Place the person chest-up, large and sharply focused on the RIGHT THIRD, with the requested " + expression + " expression conveyed naturally while retaining identity.",
      "Leave the LEFT HALF clean, dark enough, and visually uncluttered for a headline to be added later. Do not render any text, letters, numbers, captions, logos, badges, watermarks or typography anywhere.",
      "Add one topic-related supporting object behind the subject, not obscuring the face. Create clear depth: foreground accents, subject, softly blurred cinematic background.",
      "Use cinematic blue and orange rim lighting, high contrast, rich but realistic colors, subtle edge glow, professional editorial photojournalism, crisp detail.",
      "Topic context (visual guidance only): " + topic + ".",
      "Final image should be landscape 16:9 and composed for a 1280x720 YouTube thumbnail. Keep the bottom-right corner relatively uncluttered for a duration label."
    ].join(" ");

    let lastError = "Gemini did not return an image.";
    for (const key of keys) {
      const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ inlineData: { mimeType, data } }, { text: prompt }] }],
          generationConfig: { responseModalities: ["TEXT", "IMAGE"], imageConfig: { aspectRatio: "16:9", imageSize: "2K" } }
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        lastError = result?.error?.message || "Gemini image generation failed (" + response.status + ").";
        if ([400, 401, 403, 404].includes(response.status)) continue;
        return res.status(response.status >= 500 ? 502 : response.status).json({ error: lastError });
      }
      const parts = result?.candidates?.[0]?.content?.parts || [];
      const generated = parts.find(part => part?.inlineData?.data && /^image\//.test(part.inlineData.mimeType || ""));
      if (generated) return res.status(200).json({ image: generated.inlineData.data, mimeType: generated.inlineData.mimeType || "image/png" });
      lastError = parts.map(part => part?.text).filter(Boolean).join(" ") || "Gemini returned text but no image. Try again with a different photo or topic.";
    }
    return res.status(502).json({ error: lastError });
  } catch (error) {
    console.error("[thumbnail-image]", error);
    return res.status(500).json({ error: "Unexpected image generation error. Please try again." });
  }
}
