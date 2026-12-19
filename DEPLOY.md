# Deploy Exam Prep Studio

The website runs on **Vercel** (free). Courses, notes and questions are saved in **Cloudinary** (free).
The AI work happens in each user's own Chrome through the **AI bridge extension**, which users download
from the website itself. Nothing else has to run on anyone's computer.

```
GitHub repo ──push──▶ Vercel builds ──▶ https://exam-prepa-studio.vercel.app
                                         │  website + /api (storage)  ──▶ Cloudinary
                                         │
             user's Chrome + AI bridge extension ──▶ ChatGPT / DeepSeek / Claude / Gemini tabs
```

## 1. Code on GitHub

The project is already pushed to `https://github.com/manthandhrana/exam-prep-studio` (branch `main`).
After any change:

```bash
git add -A
git commit -m "What changed"
git push
```

Vercel redeploys automatically on every push to `main`. `.env` and `data/` are never uploaded
(`.gitignore`).

## 2. Cloudinary (storage)

1. Sign up at **cloudinary.com** (free plan is enough).
2. Dashboard → **API Keys** (or "API Environment variable") → copy the line that looks like
   `cloudinary://123456789012345:AbCdEf...@your-cloud-name`. This is `CLOUDINARY_URL`. Keep it secret.

## 3. Vercel (website)

1. Go to **vercel.com** → **Sign up / Log in with GitHub** (the `manthandhrana` account).
2. **Add New → Project** → find `exam-prep-studio` → **Import**.
   (If it is not listed: "Adjust GitHub App Permissions" → allow this repository.)
3. **Project Name:** `exam-prepa-studio` → the address becomes `https://exam-prepa-studio.vercel.app`.
   If that name is taken, Vercel suggests another. That is fine: the extension download is built
   for whatever the real address is.
4. **Framework Preset:** Vite (detected). Leave Build Command, Output Directory and Install Command
   as they are — `vercel.json` sets them.
5. **Environment Variables** (add each, for Production + Preview):

   | Name | Value |
   |---|---|
   | `STORAGE` | `cloudinary` |
   | `CLOUDINARY_URL` | the line from step 2 |
   | `APP_ACCESS_CODE` | a password you choose, e.g. `wpsi-2026-kq7` |

6. **Deploy**. It takes 1–2 minutes. Then open the address.

### What the access code does

- Anyone can open the website and use everything. Without the code, their courses and questions stay
  in **their own browser** only.
- With the code (Settings → Access code) the browser also saves to **your Cloudinary data lake**, and
  "Pull" on the Data lake page loads everything saved there. Give the code only to people who should
  share that data.

## 4. Check the deployment

1. Open `https://exam-prepa-studio.vercel.app` → **Settings**.
2. *Storage & server* should say **Server online · storage: cloudinary**. Enter the access code there.
3. *AI* section shows the box **"Add the free AI bridge extension to Chrome"** — next step.

If something fails: Vercel → your project → **Deployments** → the latest one → **Build Logs** /
**Runtime Logs**.

## 5. Install the extension (you and every student, once per computer)

1. Website → Settings → **Download extension (.zip)**.
2. Right-click the zip → **Extract All**. Keep the `exam-prep-extension` folder somewhere permanent
   (e.g. Documents). Chrome loads the extension from this folder, so do not delete it.
3. Open `chrome://extensions` in the address bar → switch on **Developer mode** (top right).
4. **Load unpacked** → choose the `exam-prep-extension` folder.
5. Reload the website. The box turns green: **"AI bridge extension v… connected"**.
6. In the same Chrome, log in once to the AI sites you want to use: chatgpt.com, chat.deepseek.com,
   claude.ai, gemini.google.com. The **Open AI sites** button opens them all.

Works in Chrome, Edge and Brave on a computer (not on phones). The zip also contains
`HOW-TO-INSTALL.txt` with the same steps.

## 6. Use it

1. **New course** → name, exam, upload the syllabus PDF → **Build structure with AI** → Create.
2. **Study studio** → pick chapter / topic, type, depth, language → Generate. The extension opens the AI
   chat in a separate Chrome window, types the prompt and brings the answer back.
3. **MCQ mega bank** → 100–500 questions from ChatGPT + DeepSeek → test or PDF.
4. **Syllabus changed?** Syllabus page → **Add from updated syllabus** → upload the new PDF → only the
   new chapters/topics are added (marked NEW).

## Updating

- **Website:** `git push` → Vercel redeploys. Done.
- **Extension:** when you change files in `extension/`, raise `"version"` in `extension/manifest.json`
  (e.g. 1.1.0 → 1.2.0) and push. Users with the old version see an **Update** box in Settings:
  download the new zip, replace the old folder's files, then click **↻** on the extension's card in
  `chrome://extensions`.

## Your own domain (optional)

1. Vercel → project → **Settings → Domains** → add e.g. `exams.example.com` and follow the DNS steps.
2. Vercel → **Settings → Environment Variables** → add `APP_URL` = `https://exams.example.com`
   → redeploy, so the extension download also works on that domain.
3. Users who installed the extension before: extension icon → *Use it on another site address* → add
   the domain (or download the zip again).

## Render instead of Vercel (optional)

render.com → **New → Blueprint** → pick the repo (`render.yaml` is included) → fill `CLOUDINARY_URL`,
`APP_ACCESS_CODE` and `APP_URL` (= the `https://….onrender.com` address Render gives you) → Deploy.
The free plan sleeps after 15 minutes without visitors (the first visit then takes about a minute).

## Troubleshooting

| Problem | Fix |
|---|---|
| Box still says "Add the extension" after installing | Reload the page (F5). In `chrome://extensions` check the extension is switched on. Click the extension icon: the website's address must be in "Works on these Exam Prep Studio sites". |
| "Not logged in to ChatGPT" (or another site) | Log in in the Chrome tab that came to the front, then click Retry. |
| "Could not find the message box" | The AI site changed its page or shows a popup. Close the popup in that tab and retry, or use another AI site. |
| Google asks "I'm not a robot" during research | Solve it in the Chrome tab; the research continues by itself. |
| "Access code required" | Settings → Access code → enter `APP_ACCESS_CODE`. |
| Storage says "local" or "not durable" on Vercel | `STORAGE` / `CLOUDINARY_URL` missing in Vercel → add them → Deployments → ⋯ → Redeploy. |
| Answer could not be read as JSON | The app already asks the same chat once more automatically. If it still fails, click Retry or pick another AI. |
