# Legacy SQL drafts: do not apply

These files are the original single-agency schema drafts. They are **not tenant-safe**, use obsolete
role names, and were never executed against a database. They were moved out of `supabase/migrations/`
so that `supabase db push` cannot apply them by accident.

The production schema is in `supabase/production_migrations/` (apply in numeric order to a fresh
staging project only; see `SUPABASE-STAGING-SETUP.md`).
