import React, { useMemo, useState } from "react";
import "./App.css";
import ImageMotionStudio from "./ImageMotionStudio.jsx";

const VOICES = [
  {
    id: "hi-IN-MadhurNeural",
    name: "Madhur",
    description: "Hindi Documentary",
  },
  {
    id: "hi-IN-SwaraNeural",
    name: "Swara",
    description: "Hindi Documentary",
  },
];

const STYLES = [
  {
    id: "illustration",
    name: "Mythological Illustration",
    prompt: "Indian mythological storybook illustration, richly detailed digital painting, hand-painted textures, epic ancient Indian architecture, expressive traditional characters, warm golden and earthy palette, cinematic composition, painterly depth, consistent character design",
  },
  {
    id: "mystery",
    name: "Cinematic Mystery",
    prompt:
      "ancient Indian mystery, cinematic atmosphere, dramatic fog, realistic stone architecture, volumetric lighting, mysterious mood, highly detailed",
  },
  {
    id: "history",
    name: "Historical Documentary",
    prompt:
      "ancient Indian historical documentary, realistic architecture, archaeological atmosphere, natural cinematic lighting, highly detailed",
  },
  {
    id: "dark",
    name: "Dark Mystery",
    prompt:
      "dark ancient mystery, dramatic shadows, moody cinematic lighting, atmospheric fog, realistic textures, deep contrast",
  },
  {
    id: "nature",
    name: "Nature Documentary",
    prompt:
      "Indian landscape, mountains, ancient environment, cinematic natural lighting, realistic documentary photography, atmospheric depth",
  },
];

const DEFAULT_SCRIPT = `महाराष्ट्र की एलोरा गुफाओं में मौजूद कैलाश मंदिर को देखकर आज भी लोग हैरान रह जाते हैं।

क्योंकि यह मंदिर किसी सामान्य तरीके से बनाया नहीं गया था।

इसे पहाड़ के ऊपर से नीचे की ओर काटकर तैयार किया गया था।

इतने विशाल पत्थर को हटाकर एक पूरा मंदिर बनाया गया, लेकिन आज भी यह सवाल बना हुआ है कि प्राचीन भारतीय इंजीनियरिंग इतनी उन्नत कैसे थी।

कैलाश मंदिर की विशालता, इसकी नक्काशी और इसकी संरचना आज भी इतिहासकारों और स्थापत्यविदों के लिए एक रहस्य बनी हुई है।

क्या प्राचीन भारतीय इंजीनियरिंग हमारी कल्पना से कहीं ज्यादा उन्नत थी?

या इस मंदिर के निर्माण से जुड़ा कोई ऐसा रहस्य है जिसे हम आज तक पूरी तरह समझ नहीं पाए हैं?`;

function splitIntoScenes(script, targetCount = Infinity) {
  const sentences = script
    .replace(/\r/g, "")
    .split(/(?<=[।!?])/)
    .map((x) => x.trim())
    .filter(Boolean);

  if (!Number.isFinite(targetCount) || targetCount >= sentences.length) {
    return sentences;
  }

  const count = Math.max(1, Math.floor(targetCount));
  const groups = Array.from({ length: count }, () => []);
  sentences.forEach((sentence, index) => {
    const groupIndex = Math.min(count - 1, Math.floor(index * count / sentences.length));
    groups[groupIndex].push(sentence);
  });
  return groups.map((group) => group.join(" ")).filter(Boolean);
}

function createCinematicPrompt(text, style) {
  const selectedStyle = STYLES.find((item) => item.id === style) || STYLES[0];

  return `${text}

Cinematic documentary visual.
${selectedStyle.prompt}.

Illustrated Indian mythological documentary scene, richly detailed digital painting,
hand-painted textures, expressive traditional characters, historically inspired
costumes and architecture, consistent character appearance across scenes,
epic cinematic composition, warm golden and earthy colors, layered depth,
hybrid motion plan: subtle character/environment animation where available,
otherwise smooth parallax, slow pan, dolly-in and cinematic zoom, 16:9 landscape,
no text, no subtitles, no logo, no watermark.`;
}

export default function App() {
  const [title, setTitle] = useState("कैलाश मंदिर का रहस्य");
  const [script, setScript] = useState(DEFAULT_SCRIPT);

  const [voiceId, setVoiceId] = useState(VOICES[0].id);
  const [style, setStyle] = useState("illustration");

  const [sceneDuration, setSceneDuration] = useState(8);
  const [totalLength, setTotalLength] = useState(1200);

  const [scenes, setScenes] = useState([]);
  const [audioUrl, setAudioUrl] = useState("");
  const [audioFile, setAudioFile] = useState(null);
  const [audioFileName, setAudioFileName] = useState("");
  const [finalVideo, setFinalVideo] = useState(null);

  const [status, setStatus] = useState("Ready");
  const [error, setError] = useState("");

  const [generatingScenes, setGeneratingScenes] = useState(false);
  const [generatingVoice, setGeneratingVoice] = useState(false);

  const selectedVoice = useMemo(
    () => VOICES.find((voice) => voice.id === voiceId),
    [voiceId]
  );

  const selectedStyle = useMemo(
    () => STYLES.find((item) => item.id === style),
    [style]
  );

  function handleAudioUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("audio/")) {
      setError("कृपया MP3, WAV या दूसरी audio file चुनें।");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError("अभी इस upload endpoint की सीमा 4 MB है। लंबे audio के लिए chunked upload/storage जोड़ना बाकी है।");
      return;
    }
    if (audioUrl && audioUrl.startsWith("blob:")) URL.revokeObjectURL(audioUrl);
    setAudioFile(file);
    setAudioFileName(file.name);
    setAudioUrl(URL.createObjectURL(file));
    setFinalVideo(null);
    setError("");
    setStatus("आपकी audio upload के लिए तैयार है");
  }

  function generateScenes() {
    setError("");
    setFinalVideo(null);
    setGeneratingScenes(true);
    setStatus("Scenes generate हो रहे हैं...");

    try {
      const requestedSceneCount = Math.max(
        1,
        Math.ceil(Number(totalLength) / Number(sceneDuration))
      );
      const parts = splitIntoScenes(script, requestedSceneCount);

      if (!parts.length) {
        throw new Error("Script खाली है।");
      }

      const generated = parts.map((text, index) => ({
        id: index + 1,
        text,
        duration: Number(sceneDuration),
        prompt: createCinematicPrompt(text, style),
      }));

      setScenes(generated);
      setStatus(`${generated.length} cinematic scenes तैयार हैं`);
    } catch (err) {
      setError(err.message || "Scenes generate नहीं हो पाए।");
      setStatus("Error");
    } finally {
      setGeneratingScenes(false);
    }
  }

  async function generateVoice() {
    setError("");
    setGeneratingVoice(true);
    setStatus("AI voice generate हो रही है...");

    try {
      if (!script.trim()) {
        throw new Error("पहले script लिखें।");
      }

      const response = await fetch("/api/generate-voice", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text: script,
          voiceId,
          language: "hi",
        }),
      });

      const contentType = response.headers.get("content-type") || "";

      if (!response.ok) {
        let message = `Voice API error: ${response.status}`;

        if (contentType.includes("application/json")) {
          const data = await response.json();
          message = data.error || message;
        } else {
          const text = await response.text();

          if (text) {
            message = text;
          }
        }

        throw new Error(message);
      }

      if (contentType.includes("audio")) {
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);

        setAudioUrl(url);
        setStatus("AI voice तैयार है");
        return;
      }

      const data = await response.json().catch(() => null);

      if (data?.audioUrl) {
        setAudioUrl(data.audioUrl);
        setStatus("AI voice तैयार है");
        return;
      }

      throw new Error("API ने audio file नहीं भेजी।");
    } catch (err) {
      setError(err.message || "Voice generation failed.");
      setStatus("Voice Error");
    } finally {
      setGeneratingVoice(false);
    }
  }

  function generateDocumentary() {
    setError("");

    if (!title.trim()) {
      setError("Documentary title लिखें।");
      return;
    }

    if (!script.trim()) {
      setError("Script खाली है।");
      return;
    }

    generateScenes();
  }

  async function createFinalVideo() {
    setError("");
    if (!audioFile) {
      setError("पहले अपनी पूरी documentary audio file upload करें।");
      return;
    }
    setStatus("Audio को dialogue-wise scenes में बाँटने और video render करने का अनुरोध भेजा जा रहा है...");
    try {
      const formData = new FormData();
      formData.append("audio", audioFile);
      formData.append("title", title || "Gupt Bharatvarsh Documentary");
      formData.append("visualStyle", "illustrated-mythological-digital-painting");
      formData.append("aspectRatio", "16:9");
      formData.append("quality", "1080p");
      formData.append("lipSync", "false");
      formData.append("workflow", JSON.stringify({
        mode: "audio-to-dialogue-scenes-to-video",
        steps: [
          "transcribe Hindi audio with timestamps",
          "split narration dialogue-by-dialogue or sentence-by-sentence",
          "create a matching visual prompt for every segment",
          "generate a separate illustrated mythological video clip for every scene where an animation provider is configured",
          "use hybrid motion: AI animation for selected key scenes and parallax camera movement for remaining scenes",
          "do not generate lip-sync or mouth movement",
          "synchronize clip duration to narration timestamps",
          "assemble clips in original dialogue order",
          "use uploaded audio as master soundtrack",
          "add subtle background music and sound effects",
          "create Hindi subtitles",
          "render one final 1080p MP4 in 16:9"
        ],
        sceneRules: {
          preserveNarrationOrder: true,
          oneVisualPerDialogue: true,
          noRepeatedPlaceholderScenes: true,
          noLipSync: true,
          matchSceneDurationToAudio: true,
          finalOutput: "single-mp4"
        }
      }));
      const response = await fetch("/api/audio-to-video", { method: "POST", body: formData });
      const contentType = response.headers.get("content-type") || "";
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || "Audio-to-Video GPU engine अभी connect नहीं है।");
      }
      if (contentType.includes("video/")) {
        const videoBlob = await response.blob();
        const videoUrl = URL.createObjectURL(videoBlob);
        setFinalVideo({ videoUrl, fileName: "gupt-bharatvarsh-documentary.mp4" });
        setStatus("Final MP4 तैयार है");
        return;
      }
      const data = await response.json();
      setFinalVideo(data);
      setStatus(data.status === "queued" ? "Video render queue में भेजा गया" : "Renderer response मिल गया");
    } catch (err) {
      setError(err.message || "Final video generation failed.");
      setStatus("GPU Renderer Waiting");
    }
  }

  const totalSceneSeconds = scenes.reduce(
    (sum, scene) => sum + Number(scene.duration),
    0
  );

  return (
    <div className="app">
      <header className="header">
        <div>
          <h1>GUPT BHARATVARSH AI</h1>
          <p>AI Documentary Script → Cinematic Scenes → Voice → MP4</p>
        </div>

        <div className="status">
          <span className="status-dot"></span>
          {status}
        </div>
      </header>

      <main className="container">
        <ImageMotionStudio />
        <section className="card">
          <h2>🎬 Cinematic Documentary</h2>

          <label>Documentary Title</label>

          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Documentary title"
          />

          <label>Documentary Script</label>

          <textarea
            value={script}
            onChange={(e) => setScript(e.target.value)}
            rows={14}
            placeholder="अपनी Hindi documentary script यहाँ लिखें..."
          />

          <div className="grid">
            <div>
              <label>🎙️ Documentary Voice</label>

              <select
                value={voiceId}
                onChange={(e) => setVoiceId(e.target.value)}
              >
                {VOICES.map((voice) => (
                  <option key={voice.id} value={voice.id}>
                    {voice.name} — {voice.description}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label>🎥 Cinematic Style</label>

              <select
                value={style}
                onChange={(e) => setStyle(e.target.value)}
              >
                {STYLES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label>⏱️ Scene Duration</label>

          <div className="radio-row">
            {[5, 8, 10, 12].map((value) => (
              <label key={value} className="radio-card">
                <input
                  type="radio"
                  name="sceneDuration"
                  checked={sceneDuration === value}
                  onChange={() => setSceneDuration(value)}
                />

                <span>{value} sec</span>
              </label>
            ))}
          </div>

          <label>🕐 Total Video Length</label>

          <select
            value={totalLength}
            onChange={(e) => setTotalLength(Number(e.target.value))}
          >
            <option value={60}>1 Minute</option>
            <option value={300}>5 Minutes</option>
            <option value={600}>10 Minutes</option>
            <option value={900}>15 Minutes</option>
            <option value={1200}>20 Minutes</option>
          </select>

          <div className="cinematic-badge">
            🎬 CINEMATIC DOCUMENTARY MODE
          </div>

          <button
            className="primary"
            onClick={generateDocumentary}
            disabled={generatingScenes}
          >
            {generatingScenes
              ? "🎬 Generating Cinematic Scenes..."
              : "✨ Generate Cinematic Documentary"}
          </button>
        </section>

        {error && (
          <section className="error-box">
            ⚠️ {error}
          </section>
        )}

        <section className="card">
          <div className="section-title">
            <h2>🎞️ Cinematic Scenes</h2>

            <span>
              {scenes.length} scenes · {sceneDuration}s each
            </span>
          </div>

          {scenes.length === 0 ? (
            <div className="empty">
              Generate Cinematic Documentary दबाने के बाद scenes यहाँ
              दिखाई देंगे।
            </div>
          ) : (
            <div className="scene-list">
              {scenes.map((scene) => (
                <article className="scene" key={scene.id}>
                  <div className="scene-number">
                    {String(scene.id).padStart(2, "0")}
                  </div>

                  <div className="scene-content">
                    <h3>Scene {scene.id}</h3>

                    <p>{scene.text}</p>

                    <div className="scene-meta">
                      <span>⏱ {scene.duration}s</span>
                      <span>🎬 Cinematic</span>
                      <span>{selectedStyle?.name}</span>
                    </div>

                    <details>
                      <summary>🎥 Cinematic Visual Prompt</summary>

                      <p className="prompt">{scene.prompt}</p>
                    </details>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <div className="section-title">
            <h2>🎙️ AI Documentary Voice</h2>

            <span>{selectedVoice?.name}</span>
          </div>

          <p className="muted">
            Selected voice से पूरी documentary narration generate होगी।
          </p>

          <button
            className="secondary"
            onClick={generateVoice}
            disabled={generatingVoice}
          >
            {generatingVoice
              ? "🎙️ Generating Voice..."
              : "🎙️ Generate AI Voice"}
          </button>

          {audioUrl && (
            <div className="audio-box">
              <audio controls src={audioUrl} />

              <a
                className="download"
                href={audioUrl}
                download="gupt-bharatvarsh-voice.mp3"
              >
                ⬇️ Download Voice
              </a>
            </div>
          )}
        </section>

        <section className="card">
          <h2>🎧 अपनी तैयार Audio Upload करें</h2>
          <p className="muted">MP3 या WAV चुनें। मौजूदा upload सीमा 4 MB है। ध्यान दें: AI वीडियो जनरेशन इंजन अभी कनेक्ट नहीं है; यह upload अपने-आप वीडियो नहीं बनाएगा।</p>
          <input type="file" accept="audio/*" onChange={handleAudioUpload} />
          {audioFileName && <p className="video-info">चुनी गई फाइल: {audioFileName}</p>}
          {audioUrl && <audio controls src={audioUrl} />}
        </section>

        <section className="card final-card">
          <h2>🎬 Audio → Dialogue Scenes → Final Video</h2>

          <div className="pipeline">
            <div className={scenes.length ? "done" : ""}>
              <b>1</b>
              <span>Cinematic Scenes</span>
            </div>

            <div className={audioUrl ? "done" : ""}>
              <b>2</b>
              <span>AI Voice</span>
            </div>

            <div className={scenes.length ? "done" : ""}>
              <b>3</b>
              <span>Camera Animation</span>
            </div>

            <div>
              <b>4</b>
              <span>MP4</span>
            </div>
          </div>

          {scenes.length > 0 && (
            <div className="video-info">
              🎬 {scenes.length} cinematic scenes · {Math.round(totalSceneSeconds)} seconds planned
            </div>
          )}

          {finalVideo && (
            <div className="video-info">
              ✅ API response: {finalVideo.status || "ready"} · {finalVideo.sceneCount || "scene count pending"} scenes
              {finalVideo.videoUrl && (
                <>
                  <video controls src={finalVideo.videoUrl} style={{ width: "100%", marginTop: 12 }} />
                  <a className="download" href={finalVideo.videoUrl} download={finalVideo.fileName || "gupt-bharatvarsh-documentary.mp4"}>
                    ⬇️ Download Final MP4
                  </a>
                </>
              )}
              {finalVideo.videoUrl && null}
            </div>
          )}

          <button
            className="primary final-button"
            onClick={createFinalVideo}
            disabled={!audioFile}
          >
            🎥 Generate Scenes & Assemble Final MP4
          </button>

          <p className="muted center">
            Final MP4 के लिए पहले AI video renderer और FFmpeg worker को deployment में connect करना जरूरी है।
          </p>
        </section>
      </main>
    </div>
  );
}
