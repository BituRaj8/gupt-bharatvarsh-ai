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
