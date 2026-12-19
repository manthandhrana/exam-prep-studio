# Exam Prep Studio

AI-powered prep hub for any competitive exam (e.g. **Wireless PSI & Technical Operator**).
Give it the syllabus (text or PDF) → it builds units → chapters → topics → you generate, topic-wise or chapter-wise:

| Content | Options |
|---|---|
| Concepts & notes | Quick · Deep · **Very very deep (part by part)**: an outline first, then every part written as its own full AI answer, with the depth checklist (intuition, steps, diagrams, every formula with symbols & units, derivations, 2+ worked examples, tables, exceptions, standards, PYQ angles, mnemonics, recall Qs) |
| Quick sheet (short notes) | tables, TRICK and EXAM ALERT strips, last-minute facts — printable as PDF |
| Formulas + formula questions | formula sheet (symbols, SI units, when to use, derivation, rearranged forms, worked example, trap) + formula-based MCQs |
| MCQs | Easy · Medium · Hard · Very hard · mixed — 9 formats (Statement I & II, Assertion–Reason, Match List, NOT/EXCEPT, numerical…) |
| **MCQ mega bank** | 100–500 topper-level MCQs from several AIs at once (e.g. ChatGPT + DeepSeek), spread over every topic, duplicates removed, every answer key **solved blind by a different AI**; then a timed test or a question-paper PDF (answer key + solutions) |
| PYQs | previous-year questions (AI-recalled ones are labelled "not verified") + real papers via the Python extractor or Google-dork research |
| Hard / tricky questions, Problems (numericals with step-by-step), Case studies | |

**Google-dork research**: advanced Google searches (`filetype:pdf`, `site:gov.in`, `site:ac.in`, `intitle:`…)
run in your Chrome, the best pages and PDFs are read, and the text is saved to the data lake and given to
the AI as source material, so notes and questions come from real papers.

Study modes: **topic from scratch**, **chapter-wise**, **chapter revision**, **multi-chapter revision**.
Languages: **Pure English**, **शुद्ध हिंदी**, **Hinglish**.

## No API keys — it uses your own AI chat accounts

The app drives **ChatGPT, Claude, Gemini, DeepSeek, Copilot and Perplexity** in **your own Chrome**: it
opens a new chat (or the chat link you give), types the prompt, waits for the answer and reads it back.
Pick several sites and the app asks all of them in parallel, compares the answers and merges them into
one final result (duplicates removed, answer-key conflicts flagged). Optionally one AI does a "final
review". When an answer's JSON can't be read, the same chat is asked once to continue or to resend it
inside a code block.

> Automating these websites is for your personal use with your own accounts. Some providers' terms do
> not allow automated use, and their page layout can change — if a site stops working, update its
> selectors in `server/services/browser/sites.js`. **Manual copy-paste mode** is always available as a fallback.

## Run it on your PC

```bash
npm install
cp .env.example .env        # Windows: copy .env.example .env
npm run dev
```

`npm run dev` starts the API (port 8787) and the UI (port 5173) and opens the app in your Chrome.

**One-time setup: the Chrome extension** (default `CHROME_MODE=extension`)

1. Open `chrome://extensions` in your normal Chrome (the Study studio has an "Open extensions page" button).
2. Switch on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `extension` folder of this project (or drag the folder onto the page).

That's all. The extension works in the Chrome where you are already logged in to ChatGPT, DeepSeek and
the rest. It opens the AI chats in a separate window of that same Chrome. It uses no remote debugging,
so Chrome **never shows "Allow remote debugging?"**. It talks only to the app server on this PC
(`http://localhost:8787`, changeable in its popup). It needs access to all sites so it can read the pages
found by web research.

| `CHROME_MODE` | Which Chrome | Popup |
|---|---|---|
| `extension` (default) | your normal Chrome + the extension; already logged in | never |
| `app` | separate profile `~/.exam-prep-chrome` started with `--remote-debugging-port=9333`; log in there once | never |
| `your` | your normal Chrome over chrome://inspect remote debugging | once per connection |
| `auto` | `your` if its remote debugging is on, else `app` | depends |
Other scripts: `npm run app` (production build served on 8787 + Chrome), `npm run build`, `npm start`.

## Storage (choose in `.env`)

| `STORAGE=` | Where data goes |
|---|---|
| `local` | JSON files in `LOCAL_DATA_DIR` (default `./data`) on your PC |
| `cloudinary` | JSON files in your Cloudinary account — set `CLOUDINARY_URL=cloudinary://KEY:SECRET@CLOUD` |
| `none` | only the browser (IndexedDB) |

The browser always keeps its own copy; with auto-sync on, every save is mirrored to the server storage.
Data lake page → "Save everything" / "Pull" moves data between devices. Files are stored as
`examprep/<courseId>/course.json`, `examprep/<courseId>/items/<itemId>.json`, `examprep/<courseId>/attempts.json`.

## Data lake + Python extractor

```bash
pip install -r tools/extractor/requirements.txt
python tools/extractor/extract.py pyq "papers/*.pdf" --exam "GPSC Wireless PSI" -o out/pyqs.json
python tools/extractor/extract.py source notes.pdf https://example.com/article -o out/sources.json
```

Import the JSON in the app (Data lake → Import JSON). PYQs go to the question bank; sources can be
selected in the Study studio so the AI writes from your material. Scanned PDFs need OCR first (e.g. `ocrmypdf`).

## Project structure

```
api/index.js                 Vercel serverless entry (re-exports the Express app)
server/
  index.js                   Node entry: API + serves dist/ (local, Render)
  core/app.js                Express app: /api/health, /api/store/*, /api/bridge/*
  routes/                    storage.js, bridge.js
  services/
    storage.js, cloudinary.js        local disk / Cloudinary backends
    browser/chrome.js                find/start Chrome; remote-debugging modes
    browser/extension.js             link to the Chrome extension (long-poll queue)
    research.js                      PDF text + bundling for Google-dork research
    browser/sites.js                 selectors for each AI site
    browser/jobs.js                  type prompt → wait → read answer
  lib/http.js
scripts/open-app.js, start-chrome.js
extension/                          Chrome extension (Load unpacked once)
src/
  app/App.jsx                routes (lazy-loaded pages)
  pages/                     Courses, NewCourse, Settings, course/* (Today, Syllabus, Studio, Library, …)
  components/ai|content|course|layout|ui
  lib/                       prompts, json parsing, multi-AI merge, store, syllabus, bank, pdf
tools/extractor/             Python PYQ/source extractor
```

Imports use aliases — `@/…` for `src/` (Vite) and `@server/…` for `server/` (npm workspaces) — no `../../`.

## Host it

The website + storage can be hosted anywhere. The **browser bridge must run on your PC**, because it
controls your Chrome where you are logged in to the AI sites. The hosted site talks to it:

1. On your PC: in `.env` set `BRIDGE_ALLOW_ORIGINS=https://your-app.vercel.app`, then `npm run bridge`
   (Chrome opens automatically when a prompt runs).
2. In the hosted app: Settings → **Bridge URL** = `http://localhost:8787`.

### Vercel
1. Push the project to GitHub (`.env` and `data/` are git-ignored).
2. vercel.com → Add New → Project → import the repo. Framework: Vite (auto). `vercel.json` already routes `/api/*` to the Express function.
3. Environment variables: `STORAGE=cloudinary`, `CLOUDINARY_URL=…`, optionally `APP_ACCESS_CODE=…`.
   (Vercel has no permanent disk, so use Cloudinary there.)
4. Deploy.

### Render
1. Push to GitHub.
2. render.com → New → Blueprint → pick the repo (`render.yaml` is included) — or New → Web Service with
   build `npm install --include=dev && npm run build`, start `npm start`.
3. Set `CLOUDINARY_URL` (and `APP_ACCESS_CODE`) in the dashboard. For `STORAGE=local` on Render you need a
   paid plan with a persistent disk (`LOCAL_DATA_DIR=/var/data`).

Set `APP_ACCESS_CODE` on any public deployment so strangers cannot use your storage.
