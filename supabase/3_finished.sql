-- Third step: the «منتهي» mark. A book whose copies on the table ran out, so its place stands empty
-- (there may still be copies in the warehouse). Supervisors set it from the book's page.
-- Safe to run twice; it deletes nothing.

alter table public.books
  add column if not exists finished boolean default false;  -- null (a book added later by an upload) reads as false
