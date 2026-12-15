# Recording answers (Supabase)

Without this, votes and SQL answers still work but stay in each student's browser. With it, students sign in with their UCSD Google account, answers are saved one per student per question, and "Class results" shows live counts.

1. **Project.** At supabase.com, create a project (free plan), for example `dsc100-wi27`.
2. **Tables.** In the project's SQL editor, run `supabase/schema.sql`. It creates `responses` and `instructors`, and the rules: students write only their own answer, only from a ucsd.edu account, and read only their own; instructors read all; anyone signed in sees counts without names.
3. **Google sign-in.** In Google Cloud Console, create an OAuth client ("Web application") with the redirect URI Supabase shows under Authentication → Providers → Google. Paste the client ID and secret into that Supabase page and turn Google on.
4. **Allowed return address.** Supabase → Authentication → URL Configuration: add `https://bsalimi.github.io/dsc100-wi27-slides/**` to the redirect URLs, and set the Site URL to `https://bsalimi.github.io/dsc100-wi27-slides/`.
5. **Connect the slides.** Copy the Project URL and the anon (public) key from Project Settings → API into `data/supabase.json`, then commit. The anon key is meant to be public; the rules in step 2 are what protect the data.

Answers: Supabase → Table editor → `responses` (export as CSV for participation credit).
