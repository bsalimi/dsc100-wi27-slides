# Recording answers live (Supabase + UCSD Google sign-in)

Without this, every activity still works but answers stay in each student's browser. With it, students sign in once with their UCSD Google account (button at the top right of the slides), every answer is saved (one per student per question, the latest wins), and the instructor sees them live at **/answers/** (per lecture, refreshes every 5 seconds, CSV download).

1. **Supabase project.** At supabase.com create a project (free plan), for example `dsc100-wi27`.
2. **Tables and rules.** In the project's SQL editor run `supabase/schema.sql`: table `responses`, table `instructors` (bsalimi@ucsd.edu), and the rules: a student writes and reads only their own answers, only from a ucsd.edu account; instructors read everything; anyone signed in sees counts without names.
3. **Google client ID.** In Google Cloud Console (Google Auth Platform → Clients) create an OAuth client of type "Web application" with authorized JavaScript origins `https://bsalimi.github.io` and `http://localhost:8766`. Only the client **ID** is used: the slides use Google's sign-in button, which hands Supabase an ID token, so no client secret is needed anywhere.
4. **Turn Google on in Supabase.** Authentication → Sign In / Providers → Google: enable it and put the client ID under "Client IDs". Leave the client secret empty.
5. **Connect the slides.** Put the Project URL, the anon (public) key and the Google client ID into `data/supabase.json` and push. The anon key and client ID are meant to be public; the rules in step 2 protect the data.


**Dec 19 2026 update (projects set up before that day).** In the SQL editor, run `supabase/migrate-2026-12-19-lock.sql` once. It adds `responses.revealed_at` (when a student first saw the answer or the class results) and makes the answer final from then on; class counts go only to instructors and to students who have recorded an answer to that question. Each answer row already keeps `created_at` (first recorded) and `updated_at` (last changed).
