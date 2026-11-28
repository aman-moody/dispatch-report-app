# Dispatch Report App

Dispatchers submit one daily report per day from a phone or computer. The Head of Dispatch approves it, and the app builds the weekly dispatch review and the monthly report from the approved days. Every report exports to Word.

## Roles

| Role | Can do |
|---|---|
| Dispatcher | Submit the daily entry, view daily reports, correct a report until it is approved |
| Head of Dispatch | Everything a dispatcher can, plus approve reports, edit report text, see the overview, weekly and monthly reports |
| Admin | Everything above, plus change settings and people's roles |

## Setup (about 15 minutes)

### 1. Database (Supabase)
1. Create a project at supabase.com.
2. Open **SQL Editor → New query**, paste everything from `supabase/schema.sql`, and click **Run**.
3. Optional: run `supabase/sample-data.sql` the same way to load the sample reports from 1 and 8–14 October 2026. You can delete them later with the line at the top of that file.
4. Under **Authentication → Sign In / Providers**, turn off **Allow new users to sign up**, so that only people you add can sign in.
5. Under **Project Settings → API**, note the **Project URL** and the **anon public** key.

### 2. Hosting (Vercel)
1. Sign in at vercel.com with GitHub and click **Add New → Project**.
2. Import this repository. Vercel detects Vite automatically.
3. Under **Environment Variables** add:
   - `VITE_SUPABASE_URL` = the Project URL
   - `VITE_SUPABASE_ANON_KEY` = the anon public key
4. Click **Deploy**. Share the address Vercel gives you with your dispatchers.

### 3. People
1. In Supabase, go to **Authentication → Users → Add user → Create new user**, enter the person's email and a password, and tick **Auto confirm user**. Everyone you add starts as a dispatcher.
2. Make yourself an admin once, in **SQL Editor**:
   ```sql
   update public.profiles set role = 'admin' where email = 'you@example.com';
   ```
3. From then on, use the **People** page in the app to make someone Head of Dispatch or admin.

## Running it locally

```bash
cp .env.example .env.local   # fill in the two values
npm install
npm run dev
```

## How the numbers are worked out

- Load factor = ridership ÷ buses dispatched (morning dispatch).
- Fleet availability = buses available ÷ planned fleet.
- Dispatch punctuality = on-time morning buses ÷ morning buses dispatched.
- Weeks run 1–7, 8–14, 15–21 and 22 to the end of the month, as in the Word reports.
