# Phase 2: Windows ↔ iPhone sync with Supabase

> **Status: planned, NOT implemented.** Nothing in the Phase 1 app talks to the internet. Don't expect sync until these steps are built **and tested with a real Supabase project**.

## The idea in one paragraph

Each device keeps working exactly as today: it saves to its own storage first, so it's instant and works offline. Then a small "sync" step copies changes up to a cloud database (Supabase, a hosted Postgres database). It also brings down changes made on the other device. If the same session was changed on both devices, **the most recent change wins**. A database rule makes sure **only one session can be active** for you across all devices.

Phase 1 was built so this is a contained change:

- every session has a **UUID** created on the device, so IDs never clash between devices;
- every change sets **`updatedAt`** (used for "newest wins");
- deletions are **tombstones** (`deletedAt`) instead of being erased, so they can be synced;
- all saving goes through **`js/storage.js`** (`load()` / `save()`), so a new `SyncedStore` can be swapped in without touching the screens or the rules.

---

## Step 1: Create the Supabase project (free)

1. Sign up at supabase.com and create a project on the **Free** plan (no credit card needed).
2. **Authentication → Providers → Email**: enable it. Use **email + password** or **magic link** (a sign-in link sent by email). You'll be the only user.
3. **Authentication → Settings**: after you've created your own account, turn **off "Allow new users to sign up"** so nobody else can register.

## Step 2: Create the table and security rules

> This SQL is a starting design. It has not been run against a live Supabase project yet, so check it as part of Step 5.

Run this in **SQL Editor**:

```sql
-- One row per session. Mirrors the local structure.
create table public.sessions (
  id                uuid primary key,
  user_id           uuid not null default auth.uid() references auth.users(id) on delete cascade,
  start_at          timestamptz not null,
  end_at            timestamptz,
  status            text not null check (status in ('active', 'completed')),
  start_local_date  date not null,
  time_zone         text,
  duration_ms       bigint,
  created_at        timestamptz not null,
  updated_at        timestamptz not null,          -- set by the device (newest wins)
  deleted_at        timestamptz,
  device_id         text,
  server_updated_at timestamptz not null default now(), -- set by the server (for pulling changes)
  constraint end_after_start check (end_at is null or end_at >= start_at),
  constraint active_has_no_end check ((status = 'active') = (end_at is null))
);

-- Only ONE active (non-deleted) session per user, enforced by the database itself.
create unique index one_active_session_per_user
  on public.sessions (user_id) where status = 'active' and deleted_at is null;

create index sessions_user_changes on public.sessions (user_id, server_updated_at);

-- "Newest wins": ignore an update that is older than what is already stored,
-- and always stamp the server time.
create or replace function public.sessions_newest_wins() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return null;                      -- keep the newer row
  end if;
  new.server_updated_at := now();
  new.user_id := coalesce(old.user_id, auth.uid());  -- a user can never move a row to someone else
  return new;
end $$;

create trigger sessions_newest_wins
  before insert or update on public.sessions
  for each row execute function public.sessions_newest_wins();

-- Row Level Security: each signed-in user sees and changes ONLY their own rows.
alter table public.sessions enable row level security;

create policy "own rows - read"   on public.sessions for select to authenticated using (user_id = auth.uid());
create policy "own rows - insert" on public.sessions for insert to authenticated with check (user_id = auth.uid());
create policy "own rows - update" on public.sessions for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
-- No DELETE policy: deletions are tombstones (an UPDATE that sets deleted_at).

-- Required on Supabase projects created since 2026: tables are NOT reachable from the
-- app until you explicitly grant access. Grant only to signed-in users, never to "anon".
grant select, insert, update on public.sessions to authenticated;
```

## Step 3: Keys (what's safe in the app)

- **Safe in frontend code:** the **Project URL** and the **publishable / anon key**. They identify the project; Row Level Security (above) is what protects the data.
- **NEVER in frontend code:** the **service_role / secret key**. It bypasses all security. Phase 2 doesn't need it.
- Put the two safe values in a new `js/sync-config.js`:
  ```js
  export const SUPABASE_URL = 'https://YOUR-PROJECT.supabase.co';
  export const SUPABASE_ANON_KEY = 'YOUR-PUBLISHABLE-KEY';
  ```

## Step 4: Code changes (outline)

1. **Load the Supabase client.** Download `supabase-js` (UMD build) into `js/vendor/` so it also works offline, and add it to the service worker's file list.
2. **Sign-in screen.** A small email/password (or magic-link) form, shown when sync is enabled and the user isn't signed in. Supabase keeps you signed in on each device.
3. **`SyncedStore`** in `js/storage.js`. It has the same `load()`/`save()` as today and still writes to localStorage first. It also marks changed sessions as "pending upload".
4. **`js/sync.js`**, which runs when the app opens, when it comes back to the screen, after every change, and every ~60 s while open:
   - **Push:** upsert all pending sessions (field names converted to snake_case). The trigger keeps the newest version automatically.
   - **Pull:** `select * from sessions where server_updated_at > lastPulledAt`. For each row, keep it locally if its `updated_at` is newer than the local copy. Save `lastPulledAt`.
   - Then refresh the screen.
5. **Two active sessions (rare).** If you start sessions on both devices while one is offline, the database's one-active rule rejects the second upload. The app then shows: *"Another device already has an active session (started …). Keep which one?"* The other session is finished at its device's last known time or discarded, as you choose. It never merges silently.
6. **Status indicator.** A small "Synced ✓ / Offline / Sync error" label in the footer.

## Step 5: Test before trusting it

Run these with a real project before calling sync done:

1. Start on Windows → appears as active on iPhone after a refresh.
2. Finish on iPhone → Windows shows completed with the same duration.
3. Edit on one device while the other is offline → newest edit wins after reconnecting.
4. Delete on one device → disappears on the other (doesn't come back).
5. Start on both devices while one is offline → the conflict prompt appears, and there's never two active sessions.
6. Sign out / sign in on a fresh device → full history downloads.
7. Using a second test account: confirm you **cannot** see the first account's rows (proves RLS works).
8. Midnight session started on one device, finished on the other → still one record on the start date.

## Costs

| Item | Cost |
|---|---|
| Supabase **Free** plan (database, auth) | $0. Far more space than this app needs |
| Hosting on GitHub Pages / Cloudflare Pages | $0 |
| supabase-js library | $0 (open source) |

**Free-plan catch:** Supabase **pauses free projects after about a week with too little database activity**. It emails you a warning first. Using the app normally keeps it active. If it does pause, open the Supabase dashboard and click **Restore**. Your data isn't lost, and the app keeps working offline in the meantime. Supabase's paid **Pro** plan (about $25/month) never pauses projects. **It is not needed** for this app, and nothing here signs you up for it. Free-plan limits can change, so check supabase.com/pricing before you start.

**Alternative that needs no server at all:** keep using **Export backup / Import backup** to move a JSON file between devices manually (already built in Phase 1).
