# CCNA Practice (React)

Clean rebuild of the class CCNA practice app: Vite + React + TypeScript +
Tailwind CSS + shadcn/ui-style components + Motion (framer-motion) +
Lucide icons. Mobile-first, simple English, same Supabase database as the
previous version — classmates keep their accounts and progress.

## What it does

- Username + password accounts (no email; synthetic address under the hood)
- Home: exam readiness, daily goal, next step, class leaderboard
- Learn: 17 chapters, lessons, flashcards, practice, checkpoints,
  key words, command cheat sheet, subnetting tutor
- Practice: mixed, my mistakes, speed round, chapter practice —
  hints, simple explanations, and the AI tutor
  ("Why is my answer wrong?" + ask for a hint; never in mock exams)
- Labs: 5 Packet Tracer practicals, guide/exam checklist, saved progress
- Exam: timed mocks (20/40/60/100), flag + question grid, chapter
  breakdown, full review, history, leaderboard (best mock / most active)

Progress lives in the same Supabase tables as before
(`question_stats`, `exam_attempts`, `lab_progress`, `roadmap_state`,
`daily_activity`), plus the `leaderboard()` function and the `ai-tutor`
Edge Function. No schema changes.

## Run locally

```bash
npm install
cp .env.example .env.local   # fill in your Supabase URL + publishable key
npm run dev
```

## Deploy (GitHub Pages)

1. Push this folder to the `ccna-practice` repo (replace the old files;
   keep `supabase/` from the old version for reference if you like).
2. In the repo: **Settings → Secrets and variables → Actions → Variables**,
   add:
   - `VITE_SUPABASE_URL` — your Supabase project URL
   - `VITE_SUPABASE_ANON_KEY` — the publishable/anon key
     (safe in the browser; row-level security protects each student.
     Never use the service_role/secret key.)
3. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
4. Push to `main` (or run the workflow manually). The site deploys to
   `https://<username>.github.io/ccna-practice/`.

The Vite `base` is set to `/ccna-practice/` for that URL. If the repo is
renamed, change `base` in `vite.config.ts` to match.

## Notes

- Exam questions, lessons and lab guides are in `public/data/*.json`,
  exhibit images in `public/images/`. Edit data there; no code change needed.
- The Gemini key for the AI tutor stays in Supabase Edge Function secrets
  (`GEMINI_API_KEY`). It is never in this repo.
