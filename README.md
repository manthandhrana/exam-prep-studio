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

**Syllabus changed?** Syllabus page → *Add from updated syllabus*: upload the new PDF again (or paste the
text). Only the units, chapters and topics that are not in the course yet are added, in the official order
and marked NEW. Nothing is removed or renamed, so your notes, MCQs and progress stay linked.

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

## Use it (website)

1. Open the website, e.g. **https://exam-prepa-studio.vercel.app**.
2. **One time:** Settings → AI bridge → **Download extension (.zip)** → unzip → `chrome://extensions` →
   **Developer mode** on → **Load unpacked** → choose the `exam-prep-extension` folder → reload the website.
3. Log in to ChatGPT / DeepSeek / Claude / Gemini in the same Chrome (once). Then generate.

The extension runs the prompts in **your own Chrome**, where you are already logged in: it opens the AI
chats in a separate window, types, waits and sends the answers back to the website. No API keys, no
remote debugging, so Chrome **never shows "Allow remote debugging?"**. It only talks to the Exam Prep
Studio website (its address is built into the download) and may only open the AI chat sites; it needs
access to all sites to read the pages found by web research. Works in Chrome, Edge and Brave.

Deploying your own copy: see **[DEPLOY.md](DEPLOY.md)**.

## Develop

```bash
npm install
cp .env.example .env        # Windows: copy .env.example .env
npm run dev
```

`npm run dev` builds the extension zip, starts the API and the UI with hot reload, and opens the app in
your Chrome. For development load the project's own `extension` folder (Load unpacked) — it also works
on the development server. After changing extension code, click ↻ on its card in `chrome://extensions`
and bump `version` in `extension/manifest.json` (the website then asks users to update).

The server can also drive Chrome itself (`CHROME_MODE` in `.env`, developers only):

| `CHROME_MODE` | Which Chrome | Popup |
|---|---|---|
| `extension` (default) | your normal Chrome + the extension (server link in its popup → Developer) | never |
| `app` | separate profile `~/.exam-prep-chrome` started with `--remote-debugging-port=9333`; log in there once | never |
| `your` | your normal Chrome over chrome://inspect remote debugging | once per connection |
| `auto` | `your` if its remote debugging is on, else `app` | depends |

Other scripts: `npm run app` (production build + Chrome), `npm run build`, `npm start`.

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
scripts/zip-extension.js     packs extension/ into public/exam-prep-extension.zip (the download)
extension/                   Chrome extension: background.js (runs prompts), bridge-content.js
                             (website ↔ extension relay), popup
src/lib/extension.js         the website's side of that link
src/
  app/App.jsx                routes (lazy-loaded pages)
  pages/                     Courses, NewCourse, Settings, course/* (Today, Syllabus, Studio, Library, …)
  components/ai|content|course|layout|ui
  lib/                       prompts, json parsing, multi-AI merge, store, syllabus, bank, pdf
tools/extractor/             Python PYQ/source extractor
```

Imports use aliases — `@/…` for `src/` (Vite) and `@server/…` for `server/` (npm workspaces) — no `../../`.

## Host it

Vercel (recommended) or Render, step by step: **[DEPLOY.md](DEPLOY.md)**. Nothing has to run on the
users' computers except the extension. Set `APP_ACCESS_CODE` on any public deployment so strangers
cannot use your storage.
