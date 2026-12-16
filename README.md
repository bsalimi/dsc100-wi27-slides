# DSC 100 · Winter 2027 · live slides

Students: open **https://bsalimi.github.io/dsc100-wi27-slides/** and pick a lecture.

Every SQL box on these slides runs on the Pagila database (PostgreSQL's DVD-rental sample) **inside your browser**: click into a query, change it, and press **Run** or Ctrl/⌘ + Enter. Nothing to install, no account needed, and nothing you run changes anything: every run is rolled back, and reloading the page starts fresh. The first query takes a few seconds while the database loads (about 15 MB, cached after that).

On question slides you answer right on the slide: vote, type a number or a short answer, fix the AI's query, or write your own SQL ("Check and submit" compares your result with the expected answer). The last slide of each lecture has a one-minute exit ticket. Sign in with your UCSD Google account (top right) and your answers reach the instructor; otherwise they stay in your browser.

Instructor: live answers at **https://bsalimi.github.io/dsc100-wi27-slides/answers/**.

## Where this comes from

The master copy of the slides is the instructor's Claude Slides decks. This repository is generated from them; **don't edit the slides here**, because the next sync overwrites them.

| Part | Where |
| --- | --- |
| Slides, one file each | `slides/main/` (Lectures 1–3), `slides/sql/` (Lectures 4–7) |
| One Slidev deck per lecture | `lec01.md` … `lec07.md` |
| The live SQL box, quizzes, sign-in | `components/` |
| Pagila data | `public/pagila/` |
| Every SQL block, and the check that its live result matches the master slide | `data/queries.json`, `data/check-report.md` |
| In-class activities (answer boxes), by slide | `data/activities.json` (hand-edited), `data/quizzes.json` (generated) |
| Expected answers for the SQL exercises (fingerprints only) | `data/answers.json` |
| Instructor's live answers page | `tools/dashboard.html` → `/answers/` |
| Answer storage (Supabase) | `supabase/schema.sql`, `supabase/SETUP.md`, `data/supabase.json` |
| Sync and build steps | `SYNC.md`, `tools/` |

## Run it on your laptop

Needs Node.js 20 or newer.

```bash
npm install
npx slidev lec02.md     # opens Lecture 2; add --open to launch the browser
node tools/build-all.mjs   # static site in dist/ (what GitHub Pages serves)
```

Presenter view: add `#/presenter/1` to the address, or use the button at the bottom left.

## Data

Pagila: https://github.com/devrimgunduz/pagila (PostgreSQL License). The vector table `film_embedding` is left out until the indexing week.
