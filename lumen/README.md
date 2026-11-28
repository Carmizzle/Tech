# Lumen

A private, local AI writing desk and image studio. Runs on your own PC at `http://localhost:4321`.

- **Writer**: a streaming chat with an adult-fiction writing partner, plus a **Rewrite** mode. Paste a draft, choose a focus, strength and length, and get a much stronger version back.
- **Studio**: text-to-image (FLUX), then **Turn image into video** (Kling 2.1 or Wan 2.1), with a built-in player, gallery and download buttons.

## Setup (about 5 minutes)

1. **Install Node.js 18 or newer** from https://nodejs.org (the LTS version is fine).
2. **Get two API keys:**
   - **OpenRouter** (for the Writer): https://openrouter.ai/keys. Add a few dollars of credit. To allow adult models, open https://openrouter.ai/settings/preferences and turn off the filter for mature content if your account has one.
   - **fal.ai** (for the Studio): https://fal.ai/dashboard/keys. Add credit under Billing.
3. **Add your keys:**
   - Copy `.env.example` to a new file named `.env` in the same folder.
   - Paste the keys after `OPENROUTER_API_KEY=` and `FAL_KEY=`.
   - On Windows, `start.bat` does the copy for you and opens the file in Notepad the first time you run it.
4. **Run it:**
   - Windows: double-click `start.bat`.
   - Mac/Linux: run `./start.sh` or `node server.js`.

   Then open http://localhost:4321.

The two dots in the sidebar turn green when each key has loaded.

## Where the keys go

| Key | File | Used for |
|---|---|---|
| `OPENROUTER_API_KEY` | `.env` (or the top of `server.js`) | Writer chat and rewrite |
| `FAL_KEY` | `.env` (or the top of `server.js`) | Image generation and image-to-video |

The keys stay on your machine. The browser never sees them, because the small local server makes the API calls. The server only listens on `127.0.0.1`, so other devices on your network can't reach it.

## Models

- **Writer:** you can change the model in **Writer → Settings** to any OpenRouter model slug. Creative and roleplay-tuned models (for example Euryale, Hermes or Mistral) write the best fiction. Model availability changes, so check https://openrouter.ai/models.
- **Images:** `fal-ai/flux/dev`. The "fal safety filter" toggle is sent as `enable_safety_checker`. With it on, fal blanks images it flags.
- **Video:** `fal-ai/kling-video/v2.1/standard/image-to-video` (best quality) or `fal-ai/wan-i2v` (cheaper). A render usually takes 1–4 minutes.

To swap in other fal models, edit `FAL_MODELS` at the top of `server.js`. The Studio can only call models listed there.

## Costs (roughly)

- FLUX dev: a few cents per image.
- Kling 5 s video: about $0.25–0.50.
- Wan: less than Kling.
- Writer: fractions of a cent per message on most models.

## Notes

- Chat history, settings and the gallery are saved in your browser's local storage. Use **Clear gallery** or **New** to wipe them.
- fal result URLs expire after a while, so download anything you want to keep.
- Uploading and editing photos is intentionally not supported. The Studio only works with images it generates itself.
