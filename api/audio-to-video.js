export const config = {
  api: { bodyParser: false },
};

const MAX_AUDIO_BYTES = 4 * 1024 * 1024;

async function readRequest(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_AUDIO_BYTES + 128 * 1024) {
      const error = new Error("Audio file is too large. Please use a file under 4 MB.");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function parseMultipart(buffer, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || "");
  if (!match) throw new Error("Multipart audio upload is required.");
  const boundary = Buffer.from("--" + (match[1] || match[2]));
  const fields = {};
  let cursor = 0;

  while (cursor < buffer.length) {
    const start = buffer.indexOf(boundary, cursor);
    if (start < 0) break;
    let partStart = start + boundary.length;
    if (buffer.slice(partStart, partStart + 2).toString() === "--") break;
    if (buffer.slice(partStart, partStart + 2).toString() === "\r\n") partStart += 2;

    const headerEnd = buffer.indexOf(Buffer.from("\r\n\r\n"), partStart);
    if (headerEnd < 0) break;
    const headers = buffer.slice(partStart, headerEnd).toString("utf8");
    const nextBoundary = buffer.indexOf(boundary, headerEnd + 4);
    if (nextBoundary < 0) break;
    let dataEnd = nextBoundary;
    if (buffer.slice(dataEnd - 2, dataEnd).toString() === "\r\n") dataEnd -= 2;
    const data = buffer.slice(headerEnd + 4, dataEnd);
    const name = /name="([^"]+)"/i.exec(headers)?.[1];
    const filename = /filename="([^"]*)"/i.exec(headers)?.[1];
    const mime = /content-type:\s*([^\r\n]+)/i.exec(headers)?.[1]?.trim() || "application/octet-stream";
    if (name) fields[name] = { data, filename, mime };
    cursor = nextBoundary;
  }
  return fields;
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      service: "audio-to-video",
      rendererConfigured: Boolean(process.env.VIDEO_RENDER_API_URL),
      requiredEnvironment: ["VIDEO_RENDER_API_URL", "VIDEO_RENDER_API_TOKEN (optional)"],
      expectedProviderResponse: "MP4 video bytes or JSON containing jobId/status/videoUrl; renderer must perform transcription, dialogue scene planning, per-scene video generation and final assembly"
    });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const providerUrl = process.env.VIDEO_RENDER_API_URL;
  if (!providerUrl) {
    return res.status(503).json({
      ok: false,
      error: "Video GPU engine अभी connect नहीं है। VIDEO_RENDER_API_URL सेट होने के बाद यह endpoint audio को renderer तक भेजेगा।"
    });
  }

  try {
    const body = await readRequest(req);
    const fields = parseMultipart(body, req.headers["content-type"]);
    const audio = fields.audio;
    if (!audio?.data?.length) {
      return res.status(400).json({ ok: false, error: "Audio file नहीं मिली।" });
    }
    if (audio.data.length > MAX_AUDIO_BYTES) {
      return res.status(413).json({ ok: false, error: "Audio file 4 MB से छोटी रखें।" });
    }

    const form = new FormData();
    form.append("audio", new Blob([audio.data], { type: audio.mime }), audio.filename || "narration.audio");
    form.append("title", fields.title?.data?.toString("utf8") || "Gupt Bharatvarsh Documentary");
    form.append("visualStyle", fields.visualStyle?.data?.toString("utf8") || "3d-realistic-natural-movement");
    form.append("aspectRatio", fields.aspectRatio?.data?.toString("utf8") || "16:9");
    form.append("quality", fields.quality?.data?.toString("utf8") || "1080p");
    form.append("lipSync", fields.lipSync?.data?.toString("utf8") || "false");
    form.append("workflow", fields.workflow?.data?.toString("utf8") || JSON.stringify({
      mode: "audio-to-dialogue-scenes-to-video",
      steps: [
        "transcribe audio with timestamps",
        "split into dialogue-by-dialogue scenes",
        "generate one matching moving video clip per scene",
        "disable lip-sync",
        "synchronize clips to the original narration",
        "assemble all clips into one 1080p MP4"
      ]
    }));

    const upstream = await fetch(providerUrl, {
      method: "POST",
      headers: process.env.VIDEO_RENDER_API_TOKEN
        ? { Authorization: "Bearer " + process.env.VIDEO_RENDER_API_TOKEN }
        : undefined,
      body: form,
    });

    const type = upstream.headers.get("content-type") || "";
    if (!upstream.ok) {
      const detail = await upstream.text();
      return res.status(502).json({
        ok: false,
        error: "Connected video renderer returned an error.",
        detail: detail.slice(0, 1200)
      });
    }

    if (type.includes("video/")) {
      res.setHeader("Content-Type", type);
      res.setHeader("Content-Disposition", 'attachment; filename="gupt-bharatvarsh-documentary.mp4"');
      res.setHeader("Cache-Control", "no-store");
      const video = Buffer.from(await upstream.arrayBuffer());
      return res.status(200).send(video);
    }

    const result = await upstream.json();
    return res.status(200).json(result);
  } catch (error) {
    console.error("audio-to-video error:", error);
    return res.status(error.statusCode || 500).json({
      ok: false,
      error: error.message || "Audio-to-Video request failed."
    });
  }
}
