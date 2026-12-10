export const config = {
  api: { bodyParser: { sizeLimit: "2mb" } },
};

export default async function handler(req, res) {
  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      service: "ffmpeg-assembly-bridge",
      rendererConfigured: Boolean(process.env.FFMPEG_RENDER_API_URL),
      requiredEnvironment: ["FFMPEG_RENDER_API_URL", "FFMPEG_RENDER_API_TOKEN"]
    });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const rendererUrl = process.env.FFMPEG_RENDER_API_URL;
  if (!rendererUrl) {
    return res.status(503).json({
      ok: false,
      error: "FFmpeg worker अभी deploy/connect नहीं है। FFMPEG_RENDER_API_URL सेट करें।"
    });
  }

  try {
    const { audioUrl, scenes, subtitleUrl, musicUrl } = req.body || {};
    if (!audioUrl || !Array.isArray(scenes) || scenes.length === 0) {
      return res.status(400).json({
        ok: false,
        error: "audioUrl और generated scenes [{ url }] की सूची जरूरी है।"
      });
    }
    const upstream = await fetch(rendererUrl.replace(/\/$/, "") + "/render", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.FFMPEG_RENDER_API_TOKEN
          ? { Authorization: "Bearer " + process.env.FFMPEG_RENDER_API_TOKEN }
          : {})
      },
      body: JSON.stringify({ audioUrl, scenes, subtitleUrl, musicUrl })
    });

    const type = upstream.headers.get("content-type") || "";
    if (!upstream.ok) {
      const detail = await upstream.text();
      return res.status(502).json({
        ok: false,
        error: "FFmpeg worker ने render पूरा नहीं किया।",
        detail: detail.slice(0, 1200)
      });
    }
    if (!type.includes("video/mp4")) {
      return res.status(502).json({
        ok: false,
        error: "FFmpeg worker से MP4 response नहीं मिला।"
      });
    }
    const video = Buffer.from(await upstream.arrayBuffer());
    res.setHeader("Content-Type", "video/mp4");
    res.setHeader("Content-Disposition", 'attachment; filename="gupt-bharatvarsh-documentary.mp4"');
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).send(video);
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: error.message || "FFmpeg assembly request failed."
    });
  }
}
