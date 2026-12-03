# Book finder for booth A60

Temporary Arabic (RTL) phone page for the Riyadh Book Fair 2026. Sellers look up a book and see where it is; supervisors edit books, upload an Excel file, and leave notes and checks for sellers.

- `npm run dev` without `VITE_SUPABASE_URL` / `VITE_SUPABASE_KEY` runs on local demo data (`demo/books.json`, not in git).
- `npm test` runs the real schema and its access rules in an in-process Postgres, plus search, slots, dates and the Excel review.
- Pushing to `main` deploys to GitHub Pages. The two `VITE_` values are repository **variables**.

Rules worth keeping:
- The book key is the title number (`no`). `tk` is looked up, never computed.
- `supabase/1_schema.sql`, then `supabase/2_packing_list.sql`. The page also works while only the first has run.
- The booth packing list is read as Tashkeel sends it; titles missing from it can be hidden (`listed = false`), never deleted.
- An empty Excel cell never erases a value. Quantity 0 means sold out.
- Book data, account files and spreadsheets never go into this repository: it is public.
- Access is decided by the policies in `supabase/1_schema.sql`, not by what the page hides.
