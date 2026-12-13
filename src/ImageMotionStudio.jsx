import React, { useMemo, useRef, useState } from "react";

const MAX_IMAGES = 150;
const MAX_EDGE = 1024;

function autoDuration(prompt) {
  const match = String(prompt || "").match(/(?:^|\\D)(\\d{1,2})\\s*(?:sec(?:ond)?s?|seconds?|s(?:ec)?|सेकंड)/i);
  const requested = match ? Number(match[1]) : 8;
  return Math.max(1, Math.min(15, requested || 8));
}

async function imageToBase64(file) {
  const source = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(source.width, source.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const ctx = canvas.getContext("2d");
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  source.close?.();
  return canvas.toDataURL("image/jpeg", 0.88).split(",")[1];
}

export default function ImageMotionStudio() {
  const inputRef = useRef(null);
  const [items, setItems] = useState([]);
  const [prompt, setPrompt] = useState("Very slow cinematic push-in camera movement, natural body movement, subtle facial expression, flowing clothes, realistic environmental motion, moving trees and clouds, preserve the original character identity and composition.");
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState("");
  const [completed, setCompleted] = useState(0);

  const readyCount = useMemo(() => items.filter((item) => item.status === "Ready").length, [items]);

  function addFiles(event) {
    const files = Array.from(event.target.files || []).filter((file) => file.type.startsWith("image/"));
    if (!files.length) return;
    setItems((current) => {
      const room = Math.max(0, MAX_IMAGES - current.length);
      const next = files.slice(0, room).map((file, index) => ({
        id: `${Date.now()}-${current.length + index}-${file.name}`,
        file,
        name: file.name,
        status: "Waiting",
        videoUrl: "",
        error: "",
      }));
      return [...current, ...next];
    });
    setMessage(files.length > MAX_IMAGES - items.length ? "एक बैच में अधिकतम 150 इमेज रखी जा सकती हैं।" : "");
    event.target.value = "";
  }

  function removeItem(id) {
    if (running) return;
    setItems((current) => current.filter((item) => item.id !== id));
  }

  async function startBatch() {
    if (!items.length || running) return;
    if (!prompt.trim()) {
      setMessage("पहले Motion Prompt लिखें।");
      return;
    }
    setRunning(true);
    setCompleted(0);
    setMessage("बैच शुरू हो गया है। इमेज एक-एक करके प्रोसेस होंगी।");
    let done = 0;

    const pendingItems = items.filter((item) => item.status === "Waiting" || item.status === "Failed");
    for (const item of pendingItems) {
      setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, status: "Processing", error: "" } : entry));
      try {
        const duration = autoDuration(prompt);
        const imageBase64 = await imageToBase64(item.file);
        const response = await fetch("/api/image-to-motion", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageBase64,
            imageMimeType: "image/jpeg",
            fileName: item.name,
            prompt: prompt.trim(),
            duration,
            durationMode: "auto",
            maxDuration: 15,
            output: "mp4",
            aspectRatio: "16:9",
          }),
        });
        const contentType = response.headers.get("content-type") || "";
        if (!response.ok) {
          const errorData = contentType.includes("application/json") ? await response.json().catch(() => ({})) : { error: await response.text().catch(() => "") };
          throw new Error(errorData.error || `Renderer error: ${response.status}`);
        }
        let data = {};
        if (contentType.startsWith("video/")) {
          const videoBlob = await response.blob();
          data.videoUrl = URL.createObjectURL(videoBlob);
        } else {
          data = await response.json().catch(() => ({}));
        }
        if (!data.videoUrl && data.status !== "queued" && data.jobId == null) {
          throw new Error(data.message || "Renderer ने videoUrl या jobId नहीं भेजा।");
        }
        setItems((current) => current.map((entry) => entry.id === item.id ? {
          ...entry,
          status: data.videoUrl ? "Ready" : "Queued",
          videoUrl: data.videoUrl || "",
          jobId: data.jobId || "",
          duration,
          error: data.videoUrl ? "" : (data.message || "GPU queue में भेजा गया; completion polling अभी backend पर निर्भर है।"),
        } : entry));
      } catch (error) {
        setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, status: "Failed", error: error.message || "Generation failed" } : entry));
      }
      done += 1;
      setCompleted(done);
    }
    setRunning(false);
    setMessage("बैच की सभी इमेज भेज दी गई हैं। Ready वीडियो नीचे से डाउनलोड करें; Failed इमेज को दोबारा चलाया जा सकता है।");
  }

  async function retryFailed() {
    const failed = items.filter((item) => item.status === "Failed");
    if (!failed.length || running) return;
    setItems((current) => current.map((item) => item.status === "Failed" ? { ...item, status: "Waiting", error: "" } : item));
    setTimeout(() => startBatch(), 0);
  }

  return (
    <section className="card image-motion-card">
      <div className="section-title">
        <h2>🖼️ Image → Motion Studio</h2>
        <span>Batch: {items.length}/{MAX_IMAGES}</span>
      </div>
      <p className="muted">एक साथ अधिकतम 150 इमेज चुनें। हर इमेज पर यही Prompt लागू होगा। अवधि Prompt से अपने-आप पढ़ी जाएगी; नहीं लिखने पर 8 सेकंड और अधिकतम 15 सेकंड।</p>
      <label>📁 Images चुनें (एक साथ कई)</label>
      <input ref={inputRef} type="file" accept="image/*" multiple onChange={addFiles} disabled={running || items.length >= MAX_IMAGES} />
      <label>🎥 Motion Prompt</label>
      <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} rows={5} disabled={running} placeholder="जैसे: 8 seconds slow camera push-in, character walks slowly..." />
      <div className="video-info">
        <b>Auto Duration:</b> Prompt में 5 sec लिखोगे तो 5 सेकंड, 10 sec लिखोगे तो 10 सेकंड। कुछ नहीं लिखोगे तो 8 सेकंड। अधिकतम 15 सेकंड।
        <br />इमेज प्रोसेसिंग: {completed}/{items.length} · Ready: {readyCount}
      </div>
      <div className="image-motion-actions">
        <button className="primary" onClick={startBatch} disabled={running || !items.length}>
          {running ? `⏳ Processing ${completed}/${items.length}...` : "✨ Start Automatic Batch Motion"}
        </button>
        <button className="secondary" onClick={retryFailed} disabled={running || !items.some((item) => item.status === "Failed")}>↻ Retry Failed</button>
        <button className="secondary" onClick={() => { if (!running) setItems([]); }} disabled={running || !items.length}>Clear Batch</button>
      </div>
      {message && <p className="muted" role="status">{message}</p>}
      {items.length > 0 && (
        <div className="motion-file-list">
          {items.map((item, index) => (
            <article className="motion-file" key={item.id}>
              <div className="motion-file-main">
                <b>{index + 1}. {item.name}</b>
                <span className="motion-status">{item.status}{item.duration ? ` · ${item.duration}s` : ""}</span>
                {item.error && <small>{item.error}</small>}
                {item.videoUrl && <a className="download" href={item.videoUrl} target="_blank" rel="noreferrer" download>⬇️ Open / Download MP4</a>}
              </div>
              {!running && <button type="button" className="remove-motion" onClick={() => removeItem(item.id)} aria-label="Remove image">✕</button>}
            </article>
          ))}
        </div>
      )}
      <p className="muted">नोट: 150 इमेज की कतार मोबाइल ब्राउज़र में चलती है; टैब बंद करने पर कतार रुक सकती है। असली AI वीडियो के लिए Vercel में IMAGE_MOTION_API_URL पर GPU renderer जोड़ना जरूरी है। बिना GPU renderer के ऐप वीडियो नहीं बना पाएगा।</p>
    </section>
  );
}
