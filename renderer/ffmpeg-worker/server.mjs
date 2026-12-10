import http from "node:http";
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";

const PORT = Number(process.env.PORT || 8080);
const TOKEN = process.env.FFMPEG_API_TOKEN || "";
const MAX_BODY = 2 * 1024 * 1024;
const MAX_MEDIA_BYTES = 512 * 1024 * 1024;
const MAX_SCENES = 200;

function send(res, status, payload, type = "application/json") {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
  res.end(type === "application/json" ? JSON.stringify(payload) : payload);
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error("Request JSON is too large.");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

function safeMediaUrl(value) {
  const url = new URL(value);
  if (url.protocol !== "https:") throw new Error("Media URLs must use HTTPS.");
  if (["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("Local media URLs are not allowed.");
  }
  return url.toString();
}

async function download(url, destination) {
  const response = await fetch(safeMediaUrl(url), { redirect: "follow" });
  if (!response.ok) throw new Error(`Could not download media (${response.status}).`);
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > MAX_MEDIA_BYTES) throw new Error("A media file exceeds the 512 MB limit.");
  const data = Buffer.from(await response.arrayBuffer());
  if (data.length > MAX_MEDIA_BYTES) throw new Error("A media file exceeds the 512 MB limit.");
  await writeFile(destination, data);
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr = (stderr + chunk.toString()).slice(-12000);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error("FFmpeg render failed: " + stderr.slice(-2500)));
    });
  });
}

function escapeFilterPath(file) {
  return file.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

async function render(payload) {
  if (!payload.audioUrl || !Array.isArray(payload.scenes) || payload.scenes.length === 0) {
    throw new Error("audioUrl और scenes की सूची जरूरी है।");
  }
  if (payload.scenes.length > MAX_SCENES) throw new Error(`एक render में अधिकतम ${MAX_SCENES} scenes हो सकते हैं।`);

  const dir = await mkdtemp(path.join(tmpdir(), "gbv-render-"));
  try {
    const sceneFiles = [];
    for (let i = 0; i < payload.scenes.length; i++) {
      const scene = payload.scenes[i];
      if (!scene?.url) throw new Error(`Scene ${i + 1} का video URL नहीं मिला।`);
      const file = path.join(dir, `scene-${String(i).padStart(3, "0")}.mp4`);
      await download(scene.url, file);
      sceneFiles.push(file);
    }

    const audioFile = path.join(dir, "narration.audio");
    await download(payload.audioUrl, audioFile);
    let subtitleFile = null;
    let musicFile = null;
    if (payload.subtitleUrl) {
      subtitleFile = path.join(dir, "captions.srt");
      await download(payload.subtitleUrl, subtitleFile);
    }
    if (payload.musicUrl) {
      musicFile = path.join(dir, "background-music.audio");
      await download(payload.musicUrl, musicFile);
    }

    const args = ["-hide_banner", "-loglevel", "error", "-y"];
    for (const file of sceneFiles) args.push("-i", file);
    const audioIndex = sceneFiles.length;
    args.push("-i", audioFile);
    const musicIndex = musicFile ? audioIndex + 1 : -1;
    if (musicFile) args.push("-stream_loop", "-1", "-i", musicFile);

    const filters = [];
    for (let i = 0; i < sceneFiles.length; i++) {
      filters.push(`[${i}:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,fps=30,setsar=1,format=yuv420p[v${i}]`);
    }
    const concatInputs = sceneFiles.map((_, i) => `[v${i}]`).join("");
    filters.push(`${concatInputs}concat=n=${sceneFiles.length}:v=1:a=0[vcat]`);
    if (subtitleFile) {
      filters.push(`[vcat]subtitles=filename='${escapeFilterPath(subtitleFile)}':force_style='FontName=Arial,FontSize=24,Outline=2,Shadow=1,Alignment=2'[vout]`);
    }
    if (musicFile) {
      filters.push(`[${audioIndex}:a]aresample=48000,volume=1[narration];[${musicIndex}:a]aresample=48000,volume=0.12[bg];[narration][bg]amix=inputs=2:duration=first:dropout_transition=2[aout]`);
    } else {
      filters.push(`[${audioIndex}:a]aresample=48000,anull[aout]`);
    }

    args.push("-filter_complex", filters.join(";"), "-map", subtitleFile ? "[vout]" : "[vcat]", "-map", "[aout]");
    args.push("-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-c:a", "aac", "-b:a", "192k", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-shortest", path.join(dir, "final.mp4"));
    await runFfmpeg(args);
    return await readFile(path.join(dir, "final.mp4"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    return send(res, 200, { ok: true, service: "gupt-bharatvarsh-ffmpeg-worker", ffmpeg: "required", maxScenes: MAX_SCENES });
  }
  if (req.method !== "POST" || req.url !== "/render") {
    return send(res, 404, { ok: false, error: "Not found" });
  }
  if (TOKEN && req.headers.authorization !== `Bearer ${TOKEN}`) {
    return send(res, 401, { ok: false, error: "Unauthorized" });
  }
  try {
    const payload = await readJson(req);
    const video = await render(payload);
    res.writeHead(200, {
      "content-type": "video/mp4",
      "content-disposition": 'attachment; filename="gupt-bharatvarsh-documentary.mp4"',
      "content-length": video.length,
      "cache-control": "no-store"
    });
    res.end(video);
  } catch (error) {
    send(res, 400, { ok: false, error: error.message || "Render failed" });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`FFmpeg worker listening on ${PORT}; instance ${randomUUID()}`);
});
