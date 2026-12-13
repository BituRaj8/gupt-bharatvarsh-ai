# GUPT BHARATVARSH AI

Free AI Video Maker for cinematic documentary storytelling.

This project lets you:
- write a Hindi documentary script
- generate cinematic scene prompts
- choose a voice and visual style
- generate AI narration
- prepare final cinematic video metadata

## Tech stack
- React + Vite
- JavaScript frontend
- Vite static assets for TTS model files
- Serverless API routes for voice and video generation

## Requirements
- Node.js 18+
- npm

## Install

```bash
npm install
```

## Run locally

```bash
npm run dev
```

Then open the local Vite URL shown in the terminal.

## Production build

```bash
npm run build
```

## Preview production build

```bash
npm run preview -- --host
```

## Environment variables

For the voice API, set:

```bash
FREE_TTS_SERVER_URL=https://your-free-tts-server.example.com
```

This is required if `/api/generate-voice` is being used with an external AI4Bharat-style TTS service.

## Notes
- The project is a frontend-first demo/app scaffold.
- The final MP4 rendering step is still a stub and is ready for real integration with a render backend or external service.
- The app is designed for documentary/historical storytelling in Hindi.


## Audio-to-Video renderer connection

The app now includes an audio upload flow and a serverless renderer bridge at `/api/audio-to-video`.
The bridge forwards the uploaded narration to a compatible GPU video-rendering service.

Configure these environment variables in the deployment hosting dashboard:

- `VIDEO_RENDER_API_URL` — HTTPS endpoint that accepts multipart form data with `audio`, `title`, `visualStyle`, `aspectRatio`, and `quality` fields.
- `VIDEO_RENDER_API_TOKEN` — optional bearer token if the renderer requires authentication.

The renderer must return either:
- MP4 bytes with a `video/*` content type, or
- JSON containing a publicly accessible `videoUrl` for the rendered MP4.

The expected visual target sent by the app is 3D realistic natural character movement, facial expressions, cinematic camera motion, 16:9, 1080p. The bridge does not itself generate video: a compatible GPU renderer must be deployed and configured. Public demo queues are not stable production APIs and may impose usage limits.

The current serverless upload path is limited to approximately 4 MB per audio file. For longer documentary narration, move uploads to direct object storage and use an asynchronous job/polling renderer architecture before production use.


## FFmpeg assembly worker

A separate Docker-based FFmpeg worker is available in `renderer/ffmpeg-worker`.
It assembles already-generated scene clips into one 1920x1080, 30 fps MP4,
uses the uploaded narration as the master audio, and can optionally burn in an
SRT subtitle file and mix background music quietly under the narration.

### Worker deployment

Build and run the worker on a container host that supports Docker and has enough
CPU, memory, temporary disk space, and request duration for long renders:

```bash
docker build -t gbv-ffmpeg-worker renderer/ffmpeg-worker
docker run -p 8080:8080 -e FFMPEG_API_TOKEN=change-this-token gbv-ffmpeg-worker
```

Check `GET /health`. The render endpoint is `POST /render` and accepts JSON:

```json
{
  "audioUrl": "https://storage.example.com/narration.mp3",
  "scenes": [
    { "url": "https://storage.example.com/scene-001.mp4" },
    { "url": "https://storage.example.com/scene-002.mp4" }
  ],
  "subtitleUrl": "https://storage.example.com/captions.srt",
  "musicUrl": "https://storage.example.com/background.mp3"
}
```

Only `audioUrl` and `scenes` are required. URLs must be HTTPS. The worker
currently accepts up to 200 scenes and downloads each media file up to 512 MB.
Set `FFMPEG_API_TOKEN` on the worker. On the app deployment, set
`FFMPEG_RENDER_API_URL` to the worker base URL and
`FFMPEG_RENDER_API_TOKEN` to the same token.

The app-side bridge is `POST /api/assemble-video`. It forwards the JSON scene
manifest to the worker and returns the finished MP4.

### Important limits

This is the assembly stage only. It does not transcribe narration or generate
AI video clips. An AI video engine must first create the scene MP4 files and
publish them at HTTPS URLs; the audio and optional subtitle/music files must
also be available at HTTPS URLs. Cloudflare Workers alone are not the FFmpeg
render machine: deploy this Docker worker on a container host. Long 20-minute
1080p renders need substantial CPU, memory, temporary storage, and execution
time, so a permanently free hosting tier is not guaranteed.


## Recommended deployment (Vercel)

GitHub Pages hosts only the static frontend; it does not execute the `api/` serverless routes.
For working Hindi voice and backend endpoints, deploy this repository to Vercel using the
included `vercel.json`:

1. Import `BituRaj8/gupt-bharatvarsh-ai` into Vercel.
2. Keep the Vite defaults: build command `npm run build`, output directory `dist`.
3. Deploy. The `/api/generate-voice`, `/api/audio-to-video`, and `/api/assemble-video`
   routes will be deployed as serverless functions.

For FFmpeg assembly, deploy the Docker worker in `renderer/ffmpeg-worker` on a
Docker-capable container host, then set `FFMPEG_RENDER_API_URL` and
`FFMPEG_RENDER_API_TOKEN` in the Vercel project's environment variables.
The audio-to-video route separately needs `VIDEO_RENDER_API_URL` (and optionally
`VIDEO_RENDER_API_TOKEN`) pointing to a compatible AI video generation service.

### Honest capability status

- Hindi TTS: implemented through Edge TTS in the serverless API; it depends on the
  third-party Edge TTS service remaining available.
- Script splitting and visual prompt preparation: implemented in the browser.
- FFmpeg final assembly: worker and API bridge are implemented, but require deployment
  and publicly reachable scene/audio file URLs.
- AI moving-video generation from each prompt: **not yet implemented or connected**.
  No free, unlimited video-generation GPU endpoint is configured in this repository.
- Audio upload on the current audio-to-video route is limited to 4 MB; long narration
  needs direct object storage and an asynchronous job workflow.

Do not present a prepared prompt or a queued request as a finished MP4. The app should
show a final download only when it receives actual MP4 bytes or a valid completed video URL.


## Image-to-Motion Studio (batch)

The app includes a mobile-friendly Image → Motion batch interface for up to 150 selected images. It compresses each image in the browser and submits images sequentially so the batch does not upload all 150 files in one request. Motion duration is inferred from the prompt (for example, "10 sec"); if no duration is present it defaults to 8 seconds, capped at 15 seconds.

### Connect an actual GPU renderer

The UI and API bridge are implemented, but AI inference still requires a compatible GPU renderer. Set these Vercel environment variables:

- `IMAGE_MOTION_API_URL` — HTTPS POST endpoint for your image-to-video GPU service.
- `IMAGE_MOTION_API_TOKEN` — optional bearer token.

The renderer receives JSON with `image.data` (base64 JPEG), `image.mimeType`, `prompt`, `duration`, `durationMode`, `maxDuration`, `output`, and `aspectRatio`. It should return JSON containing `videoUrl` (completed MP4 URL), or a job response containing `jobId` / `status: "queued"`. Alternatively it may return MP4 bytes directly. The current browser batch marks queued jobs but does not poll a renderer-specific job status endpoint; completed MP4 URLs are immediately downloadable.

Free GPU demos and notebook sessions can have queues, usage limits, disconnects, and temporary URLs. This repository does not include unlimited free GPU compute and does not pretend that a prompt-preparation response is a generated video.
