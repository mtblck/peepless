-- peepless's counter table for Cloudflare D1, for d1Store. Migration 0001. Safe to re-run.
--   npx wrangler d1 migrations apply peepless --remote
-- One row per UTC day (YYYY-MM-DD), project and counter, holding a number and nothing else.

create table if not exists peepless_counts (
  day text not null check (day glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  project text not null check (length(project) between 1 and 64),
  counter text not null check (length(counter) between 1 and 120),
  count integer not null default 0 check (count >= 0),
  primary key (day, project, counter)
) without rowid;
