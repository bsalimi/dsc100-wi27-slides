# Keeping this repository in step with the master decks

The live site is generated from the Claude Slides masters. Never edit `lecNN.md`, `slides/` or `dist/` by hand: change the master, then run the steps below.

## Masters

- `ee987628-a511-4732-971a-d785132c3b92`: "DSC 100 original slides: Lecture 1 and SQL" → Lectures 1–3 (`DECKS['main']` in `tools/gen.py`)
- `9fa9772e-56cf-42b9-9cb3-701c2691cfc2`: "DSC 100 slides: Lectures 4 to 10" → Lectures 4–10. `DECKS['sql']` in `tools/gen.py` still points at the retired deck `8ae469ff…` (Lectures 4–7). Point it at this deck, with its sections and lecture numbers, before hosting any of Lectures 4–10.

The copies of the masters live **outside** this repository, in `../src/main` and `../src/sql`, because they hold the speaker notes.

## Which lectures are on the site

`data/hosted.json` lists the lectures that are generated, built and published (Lectures 1 and 2 since Dec 19, 2026: week 1). `gen.py` skips the others and removes their `lecNN.md`; `build-all.mjs` builds the `lecNN.md` files that exist. Add a lecture only when the instructor asks.

## Steps

0. **Fix the master first.** Reveal problems, wrong text or layout are fixed in the master deck, never here. Before syncing, the master passes its reveal audit (see "Reveals" below).
1. **Fetch the live master, not a local copy.** The instructor edits in the page at any time. `get_artifact` on each master; if both versions equal the ones in `data/master-versions.json`, stop. Otherwise note the time, then `list_files`, then `read_file` with `paths` for `project/deck.css`, `project/deck.json` and every `project/slides/<id>.html` in `deck.json`'s `order` (at most 32 per call), then `python3 tools/ingest.py ../src/<main|sql> --since <that epoch>`. It prints every file that changed.
2. **Images.** `python3 tools/gen.py` lists any missing image ids under `missing_images`. Fetch each with `read_asset`, save it as `blobs-cache/<id>`, and run `gen.py` again.
3. **Generate and check.** `python3 tools/gen.py` (it also runs `tools/questions.py`; a WARNING means a question's anchor slide was renamed or removed: fix its anchor in `tools/questions_src.py`). Add `--notes` only for a private presenter copy. Then `node --max-old-space-size=2048 tools/validate.mjs` and read `data/check-report.md`: a result that no longer matches its master slide stays as printed and is listed there.
4. **Build.** `node tools/build-all.mjs`.
5. **Test like a student** (below), on the built site and then on the published one.
6. **Publish.** Write the new versions into `data/master-versions.json`, commit, and push to `main`. `.github/workflows/deploy.yml` builds the site and publishes it to GitHub Pages. Wait for the run to succeed, then hard-reload the published lecture and check it.

## What the generator does (keep it this way)

- **Questions.** A slide's in-class question becomes one answer box (`QuizSlide`), never a second copy of the question. When a question slide sits before or after its master slide (`QUIZ_NEIGHBORS`), the master's own question box and its answer line are removed from the live copy, so the question is never shown twice or with dead options. The kicker says just "Question" or "Exit ticket". Rows a question needs are real tables, never psql text. No status text from the tooling (versions, "upgraded", device notes) appears on a slide.
- **Answers.** A student picks an option, then presses Submit; each answer (and the exit-ticket comment) is submitted once and is final. The database keeps one row per student per question, refuses a second submission and any change, and sets the times itself: `created_at` when submitted, `revealed_at` when the student first sees the answer or the class results (`supabase/migrate-2026-12-19-submit-once.sql`, also in `schema.sql`). The answer and the class results show only after submitting. After sign-in on any device, the slide shows what the student already submitted. Exit-ticket comments are private: no "Class results" on the comment step, ever.
- **SQL boxes.** Every Pagila query on a slide can be edited and run in the browser (PGlite); every run is rolled back. The result appears where the slide shows it, only after Run, for the slide's query or a changed one. Undo and redo work in every box. Code that is not Pagila SQL (another company's schema, a graph query, a syntax template) is listed in `NORUN_SLIDES` and is shown, never run.
- **Large files, shared.** Postgres for the browser (PGlite) and the Pagila data are served once for the whole site from `shared/<name>-<hash>/` (`tools/build-all.mjs` copies them there and writes `data/shared.json`; `components/lib/db.js` loads them). A student downloads them once (about 9.5 MB compressed) and every later lecture reuses the browser's copy. Each lecture still carries its own copy as a fallback. Keep it this way: 200 students opening a lecture at once must not all pull the files again through the room's Wi-Fi.
- **Class load.** "Class results" refreshes every 10 seconds, not faster. Supabase's token limit (Authentication > Rate Limits, token refreshes) is 2000 per 5 minutes per IP address, because a whole lecture hall can share one campus address; Google sign-in and session renewals both count against it.
- **Auto-run.** A slide's query runs by itself 10 seconds after both the query and its result area are on screen, unless someone ran or edited it first.
- **EXPLAIN boxes.** A query followed by a label naming EXPLAIN and a `<pre>` with its plan becomes an EXPLAIN box: its button runs `EXPLAIN (COSTS OFF)` live and prints the plan there. `validate.mjs` checks that the live plan starts with the same node as the slide (l2-how: Index Scan for the key lookup, Seq Scan for the filter).
- **Practice tables.** Slides that build one table step by step are listed in `CHAINS`. Each later slide first runs the earlier slides' CREATE/INSERT/UPDATE/DELETE/ALTER statements, hidden, inside the same rolled-back run, so its query finds the table. Add a chain whenever a master builds a table across slides.

## Reveals

- The live copy follows the master's clicks exactly (`.fragment` and `data-fragment-index` become Slidev clicks). Fix animation problems in the master, not here.
- The master's reveal audit must pass first: no visible block below content that is still hidden in the same column; a column label appears with its first item, not before it; close slides end with "What's due" on its own last click; every `[Click]` cue in the notes is one click.
- After building, step through every slide of each hosted lecture with the arrow key and screenshot every click state. Compare each row with the master's click states. A result area that is empty until Run (or the 10-second auto-run) is expected; anything else that differs is a bug.

## Test like a student

- Use real mouse clicks and typing; never select-all or scripted clicks on elements.
- In every SQL box: click right after the query's last character, type, click Run. The text lands at the caret, a result or an error appears in the slide's result area, and the slide doesn't change. Undo brings the original back.
- On each chained practice slide (l2-insert, l2-change, l2-alter), Run shows the table built by the earlier slides.
- Wait 12 seconds on a query slide: the result fills in by itself.
- On each EXPLAIN box: the first plan starts with Index Scan, the second with Seq Scan.
- Answer a question signed in: pick, Submit, then the options are locked and the time shows; Show the answer and Class results work only after Submit; reload on a cleared device and the submitted answer comes back locked. The database rules are tested on a local copy with `supabase` roles (see the Dec 19 2026 commit).
- On the exit ticket's comment step there is no "Class results" button.
- Only then say the site works, and say what was not tested (for example, the signed-in path).
