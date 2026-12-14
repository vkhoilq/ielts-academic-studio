# IELTS Academic Writing & Speaking Studio

Personal, single-user IELTS Academic practice app built with **Next.js (App Router)**, **Tailwind CSS**, **SQLite**, and **OpenAI-compatible** endpoints. Designed to run locally or on a VPS behind **Caddy** `basic_auth`.

## Features

### Writing (Academic Task 1 & Task 2)
- **Topic Generator & Custom Prompts:** Generates IELTS Academic essays (Task 2) and data-backed Bar/Line/Pie/Table prompts (Task 1) rendered as crisp SVG/HTML tables, avoiding repeats.
- **Exam-Mode Workspace:** Live word counter (`150+` / `250+`), countdown/elapsed timer, spellcheck/autocomplete toggle, and local draft auto-save.
- **Calibrated Feedback:** Official IELTS overall band rounding (`.25 → .5`, `.75 → next whole band`), 4 criterion cards, clickable inline highlights synced with explanation cards, side-by-side **Band 8+ Paragraph Rewrites** keeping your own arguments, **Revise & Resubmit**, and `.md` export.

### Speaking (Part 1, Part 2 Cue Card, Part 3, Full Mock)
- **Mic Capture & Audio Storage:** Browser `MediaRecorder` with live volume meter, Part 2 `60s` prep timer + scratchpad notes, and saved `.webm`/`.m4a` clips under `./data/audio/` for replay.
- **Decoupled STT, TTS & Audio Evaluation:** Configure separate endpoints/models for Text LLM, Speech-to-Text (Whisper / `gpt-4o-transcribe`), Examiner Voice TTS (`gpt-4o-mini-tts` / `tts-1`), and optional multimodal Audio Grading (`gpt-4o-audio-preview` / Gemini), with automatic browser Speech API fallbacks when keys are unset.
- **Speaking Feedback & Retake Comparison:** Delivery metrics (WPM, duration, filler count), `<audio>` replay alongside clickable highlighted transcripts, natural **Band 8+ spoken upgrades**, and **Retake Same Prompt** attempt comparisons.

### Unified History (`/history`)
- Tracks both **Writing** and **Speaking** sessions in SQLite (`./data/ielts.db`) with trend chart, search, skill filters, and `.md` export.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Configure `.env.local` (see [`.env.example`](./.env.example)):
   - **Text LLM (required):** `OPENAI_BASE_URL`, `OPENAI_API_KEY`, `OPENAI_MODEL`
   - **STT (optional, recommended for Speaking):** `STT_PROVIDER` (`openai` or `deepgram`), `STT_BASE_URL`, `STT_API_KEY`, `STT_MODEL` (`whisper-1`, `gpt-4o-transcribe`, or Deepgram `nova-3`)
   - **TTS (optional, examiner voice):** `TTS_PROVIDER` (`openai` or `deepgram`), `TTS_BASE_URL`, `TTS_API_KEY`, `TTS_MODEL` (`gpt-4o-mini-tts` or Deepgram `aura-2-thalia-en`), `TTS_VOICE`
   - **Audio Eval (optional, direct pronunciation grading):** `SPEAKING_EVAL_MODE=multimodal_audio`, `AUDIO_EVAL_BASE_URL`, `AUDIO_EVAL_API_KEY`, `AUDIO_EVAL_MODEL`

3. Verify all configured AI models (Text, STT, TTS, Multimodal Audio) before running:
   ```bash
   npm run check:models
   ```

4. Run in development:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) *(note: browser microphone access requires `localhost` or `https://`)*.

## Production & Caddy Deployment

Run Next.js bound to `127.0.0.1` so it is only reachable through Caddy:

```bash
npm run build
npm run start -- -H 127.0.0.1 -p 3000
```

See [`Caddyfile.example`](./Caddyfile.example) for a minimal `basic_auth` + `reverse_proxy` setup (Caddy also provides automatic HTTPS required for browser microphone capture).
