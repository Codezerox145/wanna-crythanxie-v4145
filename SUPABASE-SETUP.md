# Supabase persistent storage

WANNA-CRY THANXIEE can keep its platform data, per-session bot settings and Baileys multi-file authentication state in Supabase instead of depending on a host's temporary filesystem.

## Create the free project

1. Create a Supabase project at https://supabase.com/dashboard.
2. Open **SQL Editor** and run the complete contents of `supabase/schema.sql`.
3. Open **Project Settings → API Keys** (or the project's Connect dialog).
4. Copy the project URL and the server-side **Secret key**. The legacy `service_role` key is also accepted.
5. Generate a random encryption secret with at least 32 characters. Keep it separate from your Supabase key.

## Add these Render environment variables

Set these on the existing WANNA-CRY API service. Do not add them to the Vercel/browser dashboard and never commit real values to GitHub.

```env
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_SECRET_KEY=sb_secret_...
PERSISTENCE_ENCRYPTION_KEY=REPLACE_WITH_A_LONG_RANDOM_SECRET
```

If using the legacy Supabase key, use `SUPABASE_SERVICE_ROLE_KEY` instead of `SUPABASE_SECRET_KEY`.

## What is persisted

- Dashboard platform stores: users, WhatsApp session registry, messages, feedback, ratings and supporter records.
- Bot stores, isolated by WhatsApp session: group settings, user data, VIP records, moderation logs, warnings, schedules and bot settings.
- Baileys multi-file auth state: credentials and Signal key files, encrypted before upload and restored before the socket starts.

The API keeps a local working cache for compatibility with the existing synchronous command system. Supabase is hydrated before the API starts accepting requests. Baileys auth files are backed up on credential updates and periodically while connected. A clean shutdown flushes pending writes.

## Free-plan notes

Supabase Free currently includes 500 MB database size per project and can pause projects after a week of low activity. The database retains its data when paused, but the bot cannot restore sessions until the project is resumed. Keep independent backups of both `PERSISTENCE_ENCRYPTION_KEY` and `JWT_SECRET`: without the first, Supabase records cannot be decrypted; changing the second also makes the existing encrypted dashboard message archive unreadable.

## Security

- Only the Node.js API uses the Supabase secret/service-role key.
- The database table has RLS enabled and no access for anon/authenticated roles.
- Every stored value is encrypted with AES-256-GCM using `PERSISTENCE_ENCRYPTION_KEY`.
- Never send Supabase keys or the encryption secret in chat, screenshots, commits or browser environment variables.
