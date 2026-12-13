export const config = { api: { bodyParser: { sizeLimit: "5mb" } } };

export default async function handler(req, res) {
  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      service: "image-to-motion",
      rendererConnected: Boolean(process.env.IMAGE_MOTION_API_URL),
      maxImagesPerBatch: 150,
      maxDurationSeconds: 15,
      durationMode: "auto",
    });
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const rendererUrl = process.env.IMAGE_MOTION_API_URL;
  if (!rendererUrl) {
    return res.status(503).json({
      error: "AI Motion GPU renderer अभी connect नहीं है। Vercel Environment Variables में IMAGE_MOTION_API_URL सेट करें।",
      code: "RENDERER_NOT_CONFIGURED",
    });
  }

  try {
    const { imageBase64, imageMimeType = "image/jpeg", fileName = "image.jpg", prompt, duration, maxDuration = 15, output = "mp4", aspectRatio = "16:9" } = req.body || {};
    if (typeof imageBase64 !== "string" || !imageBase64) return res.status(400).json({ error: "Image upload is required." });
    if (imageBase64.length > 4_400_000) return res.status(413).json({ error: "Image is too large after compression. Use a smaller image." });
    if (typeof prompt !== "string" || !prompt.trim()) return res.status(400).json({ error: "Motion prompt is required." });
    const seconds = Math.max(1, Math.min(15, Number(duration) || 8, Number(maxDuration) || 15));

    const headers = { "Content-Type": "application/json" };
    if (process.env.IMAGE_MOTION_API_TOKEN) headers.Authorization = `Bearer ${process.env.IMAGE_MOTION_API_TOKEN}`;
    const upstream = await fetch(rendererUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({
        image: { data: imageBase64, mimeType: imageMimeType, fileName },
        prompt: prompt.trim(),
        duration: seconds,
        durationMode: "auto",
        maxDuration: 15,
        output,
        aspectRatio,
      }),
    });
    const contentType = upstream.headers.get("content-type") || "";
    if (!upstream.ok) {
      const detail = contentType.includes("application/json") ? await upstream.json().catch(() => ({})) : { message: await upstream.text().catch(() => "") };
      return res.status(upstream.status).json({ error: detail.error || detail.message || `GPU renderer returned ${upstream.status}` });
    }
    if (contentType.startsWith("video/")) {
      res.setHeader("Content-Type", contentType);
      res.setHeader("Content-Disposition", 'attachment; filename="image-motion.mp4"');
      const buffer = Buffer.from(await upstream.arrayBuffer());
      return res.status(200).send(buffer);
    }
    const data = await upstream.json().catch(() => null);
    if (!data) return res.status(502).json({ error: "Renderer response was not valid JSON or video." });
    return res.status(200).json(data);
  } catch (error) {
    return res.status(500).json({ error: error?.message || "Image-to-motion request failed." });
  }
}
