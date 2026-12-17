# GateVoice

**Speak to every passenger in their own language.**

GateVoice is a free, open-source web app (installable PWA) that helps airport ground staff (check-in, gate and baggage) talk to passengers who don't speak English. It's built for small airlines and seaplane operators. Staff use it on their own phones at a busy counter, often one-handed, sometimes with poor signal.

v1 languages: Russian, Chinese (Simplified), German, Italian, Korean, Dari and Pashto, with English as the staff language. Dari and Pashto are shown right-to-left.

> ⚠️ **The ready-made translations are drafts.** Each one is marked `draft: needs native-speaker check` until a native speaker has reviewed it. Please help: see [CONTRIBUTING.md](CONTRIBUTING.md).

## What it does

| | |
|---|---|
| **Language picker** | Big buttons with each language's own name (Русский, 中文, دری…). The choice is remembered. |
| **Phrases** | Ready-made phrases for Check-in, Baggage, Gate and Help, plus *My templates*. Type the flight, time, number of bags, kg, island/resort or gate into the blanks and the translation fills in as you type. Buttons: **Speak**, **Show passenger**, **Edit**, **Delete**. |
| **Show passenger** | Full screen, large text in the passenger's language, English underneath, big Yes / No buttons in their language. Keeps the screen awake. Works offline. |
| **Templates** | Write a phrase once in English with blanks like `{flight}`. It's translated into every language and saved on the phone. Every template, ready-made or your own, can be edited (title, section, English, and each translation by hand) or deleted (tap twice to confirm). **Restore ready-made phrases** puts the originals back. |
| **Check meaning** | Translates every translation back into English and shows it as *"Passenger hears: …"*, so staff can check the tone and meaning. Runs automatically after a template is created or translated again. |
| **Save checks** | Saving is blocked if a translation is empty, is missing a blank that's in the English, or has a blank the English doesn't. |
| **Live talk** | Tap the mic and speak. After 2 seconds of silence it stops listening, translates and speaks the result. Switch to *Passenger speaks* and staff hear the reply in English. You can also type. A session log keeps every turn with **Play again**. |
| **Share packs** | Export templates as a file or as text to copy, and import a colleague's pack. Imports are validated: broken or duplicate templates are skipped and listed with the reason. |

### Works offline

All templates, translations, typed blanks and settings live in **IndexedDB on the phone**. The app shell, font and seed phrases are precached by the service worker. With no signal, everything that's saved works, including Speak (with a phone voice) and Show passenger. Only *new* translations, Check meaning, Live talk and cloud voices need the internet.

### Speech

- **Speaking:** uses the phone's built-in voices (Web Speech API). If the phone has no voice for a language (common for Dari and Pashto), it falls back to cloud text-to-speech through the backend. Cloud audio is cached on the phone, so a phrase played once replays offline. If that fails too, the app tells staff to use **Show passenger**.
- **Listening:** uses the Web Speech API where it's supported (Chrome on Android). On iPhone/iPad Safari, or when the browser doesn't support the language, it records on the phone and uses cloud speech-to-text through the backend.
- Cloud speech is [Azure AI Speech](https://azure.microsoft.com/products/ai-services/ai-speech). It's one of very few services with **Pashto** voices and recognition. **Dari** uses a Persian (`fa-IR`) voice: understandable, but with an Iranian accent. If you know a better Dari voice, please open an issue.

## How it's built

```
GateVoice/
├─ shared/languages.json        ← the language list (used by app AND backend)
├─ src/                         React + Vite + TypeScript PWA
│  ├─ config/                   languages, blank fields, sections
│  ├─ data/seed-phrases.json    ready-made phrases (drafts, see CONTRIBUTING)
│  ├─ lib/
│  │  ├─ blanks.ts              {blank} parsing and filling
│  │  ├─ validate.ts            save checks
│  │  ├─ pack.ts                share-pack export / import validation
│  │  ├─ db.ts                  IndexedDB storage (offline first)
│  │  ├─ api.ts                 backend client
│  │  └─ speech/                text-to-speech, speech-to-text, WAV encoding
│  ├─ state/store.tsx           app state + persistence
│  └─ components/               UI
├─ tests/                       Vitest: blanks, save checks, pack import
├─ worker/                      Cloudflare Worker: serves the app + /api
│  ├─ src/prompts.ts            the translation rules (system prompt)
│  ├─ src/claude.ts             Claude API calls
│  ├─ src/speech.ts             Azure text-to-speech / speech-to-text
│  ├─ src/ratelimit.ts          per-device + per-IP rate limiting
│  ├─ wrangler.toml
│  └─ .env.example              backend keys
└─ prototype/index.html         the approved single-file prototype (reference)
```

- **Translation, Check meaning and Live talk** call the [Claude API](https://platform.claude.com) (`claude-opus-5-5` by default) from the Worker. Every translation uses the rules in [`worker/src/prompts.ts`](worker/src/prompts.ts) as its system prompt: be faithful, translate what staff *mean*, make bad news sincerely apologetic, copy `{blanks}` exactly, and keep sentences short and plain. Template translations come back as schema-checked JSON. Server-side refusal fallbacks are on, so an ordinary message that's wrongly declined is retried on a fallback model.
- **Free fallback: the browser's own translator.** When the Worker isn't set up (or the phone is offline), translation, Check meaning and Live talk use the browser's built-in [Translator API](https://developer.chrome.com/docs/ai/translator-api) instead: on the device, free, and offline once a language is downloaded. It works in Chrome on desktop (138+) and on supported Android phones (161+), for Russian, Chinese, German, Italian and Korean. It does **not** cover Dari or Pashto, and Safari doesn't have it, so those translations are typed by hand. The first use of each language downloads it, which can take a minute or two. These translations don't follow the tone rules above (for example, Italian may come out informal), so have a native speaker check them.
- **The API keys stay on the server.** The app sends only a random device id. The Worker rate-limits each device (20 requests a minute) and each IP (60 a minute).
- No accounts, no cloud sync, no tracking.

## Run it locally

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm --prefix worker install
```

**Just the app** (phrases, Show passenger, editing, packs; no translation):

```bash
npm run dev
```

Open the address it prints. To try it on your phone, run `npm run dev -- --host` and open the "Network" address. Phone voices and the microphone need HTTPS, except on `localhost`, so use the deployed version for a real test.

**App + backend** (translation, Check meaning, Live talk):

1. Copy `worker/.env.example` to `worker/.dev.vars` and add your keys:
   - `ANTHROPIC_API_KEY`: from the [Claude Console](https://platform.claude.com) → API keys.
   - `AZURE_SPEECH_KEY` and `AZURE_SPEECH_REGION` (optional): create a free **Speech** resource in the [Azure portal](https://portal.azure.com) and copy *KEY 1* and its *Location/Region*.
2. Start both (two terminals):

   ```bash
   npm run build && npm run dev:api   # Worker on http://localhost:8787
   npm run dev                        # app on http://localhost:5173, /api forwarded to the Worker
   ```

**Tests and checks:**

```bash
npm test           # Vitest: blank filling, save checks, pack import
npm run typecheck  # app + worker
```

## Deploy (free)

Everything runs on **Cloudflare's free Workers plan**: one Worker serves the app and the API (100,000 requests a day). Claude API usage is billed by Anthropic per token. Azure Speech has a free tier (F0) of 0.5 million characters of speech and 5 hours of recognition a month.

1. Create a free [Cloudflare account](https://dash.cloudflare.com/sign-up).
2. Log in, then set the secrets (you'll be asked to paste each one):

   ```bash
   cd worker
   npx wrangler login
   npx wrangler secret put ANTHROPIC_API_KEY
   npx wrangler secret put AZURE_SPEECH_KEY      # optional
   ```
3. In `worker/wrangler.toml`, set `AZURE_SPEECH_REGION` (e.g. `"westeurope"`) if you use Azure.
4. Build and deploy from the repo root (`cd ..` first):

   ```bash
   npm run deploy
   ```

   Wrangler prints your address, e.g. `https://gatevoice.<you>.workers.dev`. Open it on a phone and choose **Add to Home screen** / **Install app**.

To check the server, open `https://<your-address>/api/health`. It shows which features have keys.

**Updating:** run `npm run deploy` again. Installed phones pick up the new version the next time the app is opened online.

**GitHub Pages (app only):** the workflow in `.github/workflows/pages.yml` builds the app and publishes it on every push to `main`.

1. In the repo, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Push to `main`, or run the workflow from the **Actions** tab. The app appears at `https://<user>.github.io/<repo>/`.
3. Pages can't run the backend, so phrases, templates, Show passenger and share packs work, but translation and cloud speech say "not set up". To turn them on, deploy the Worker as above, then:
   - add `https://<user>.github.io` to `ALLOWED_ORIGINS` in `worker/wrangler.toml` and run `npm run deploy` again;
   - in the GitHub repo, add a variable `VITE_API_BASE` set to the Worker address (**Settings → Secrets and variables → Actions → Variables**), then re-run the Pages workflow.

**Other hosts:** the app is a static site (`dist/`) and can go on any HTTPS host. The backend is the Worker. If they're on different addresses, set `VITE_API_BASE` (see `.env.example`) before `npm run build`, and add the app's origin to `ALLOWED_ORIGINS` in `wrangler.toml`.

**Later: app stores.** The app has no server-side pages and talks to the backend only through `src/lib/api.ts`, so it can be wrapped with [Capacitor](https://capacitorjs.com). Set `VITE_API_BASE` to your Worker address and add `capacitor://localhost,https://localhost` to `ALLOWED_ORIGINS`.

## Add a language

Add **one entry** to `passenger` in [`shared/languages.json`](shared/languages.json):

```json
{ "code": "ar", "native": "العربية", "english": "Arabic", "bcp47": "ar-SA", "rtl": true,
  "yes": "نعم", "no": "لا", "azureVoice": "ar-SA-ZariyahNeural", "azureLocale": "ar-SA" }
```

| Field | Meaning |
|---|---|
| `code` | Short id used in templates and packs. Must be unique. |
| `native` | Name in its own script, shown on the language button. |
| `english` | English name. Also tells Claude which language to translate into. |
| `bcp47` | Locale for phone voices and speech recognition. |
| `rtl` | `true` for right-to-left scripts. |
| `yes`, `no` | Labels for the Show passenger buttons. |
| `azureVoice`, `azureLocale` | Cloud voice and recognition locale ([Azure voice list](https://learn.microsoft.com/azure/ai-services/speech-service/language-support)). |

Then build and deploy. Existing templates will show *"Not translated into Arabic yet"* for the new language. Open each one, tap **Translate again from English**, check the meaning and save. Better still, add the translations to `src/data/seed-phrases.json`, marked `draft: needs native-speaker check`, so everyone gets them.

## Contribute translations

Native speakers are the most valuable contributors. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to review a language. You don't need to write code.

## License

[MIT](LICENSE). Free to use, change and share.
