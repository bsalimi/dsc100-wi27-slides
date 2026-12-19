# Keeping this repository in step with the master decks

**Which lectures are on the site.** `data/hosted.json` lists the lectures that are generated, built and published (Lectures 1 and 2 since Dec 19, 2026: week 1). `gen.py` skips the others and removes their `lecNN.md`; `build-all.mjs` builds the `lecNN.md` files that exist. To publish more lectures, add their numbers there and run steps 2–5.

Masters (Claude Slides artifacts):
- `ee987628-a511-4732-971a-d785132c3b92`: "DSC 100 original slides: Lecture 1 and SQL" → Lectures 1–3
- `8ae469ff-d069-4ae4-bb9e-c362c0c2a31b`: "DSC 100 SQL: Lectures 4–7" → Lectures 4–7

The copies of the masters live **outside** this repository, in `../src/main` and `../src/sql`, because they hold the speaker notes.

0. **Anything new?** `get_artifact` on each master. If both versions equal the ones in `data/master-versions.json`, stop: nothing to do.
1. **Fetch.** For each master: `list_files`, then `read_file` with `paths` for `project/deck.css`, `project/deck.json` and every `project/slides/<id>.html` in `deck.json`'s `order`, at most 32 per call. Note the time before the first call, then run `python3 tools/ingest.py ../src/<main|sql> --since <that epoch>`.
2. **Images.** `python3 tools/gen.py` lists any missing image ids under `missing_images`. Fetch each with `read_asset` and save it as `blobs-cache/<id>`, then run `gen.py` again.
3. **Generate and check.** `python3 tools/gen.py` (it also runs `tools/questions.py`, which puts the question slides and exit tickets back; any WARNING means a question's anchor slide was renamed or removed: fix its anchor in `tools/questions_src.py`) (add `--notes` only for a private presenter copy), then `node --max-old-space-size=2048 tools/validate.mjs`. Read `data/check-report.md`: a result that no longer matches its master slide stays as printed, and is listed there.
   A query followed by a label naming EXPLAIN and a `<pre>` holding its plan (Index Scan…, Seq Scan…) becomes an **EXPLAIN** box: its button runs `EXPLAIN (COSTS OFF)` on the query and prints the live plan in that `<pre>`; `validate.mjs` checks that the live plan starts with the same node as the slide.

4. **Build and look.** `node tools/build-all.mjs`, then screenshot the changed slides against the master HTML.
5. **Publish.** Write the new versions into `data/master-versions.json`, commit, and push to `main`. The workflow in `.github/workflows/deploy.yml` builds the site and publishes it to GitHub Pages.
