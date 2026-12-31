# Church Platform Setup: The Easy Step-by-Step Guide

Welcome! This guide takes you from **nothing** to a **live church website and
member system (CRM)**. You do **not** need to be a programmer. If you can copy,
paste, and follow a recipe, you can do this.

Follow the steps **in order**. Take your time. You can stop after any step and
come back later. Nothing is lost.

**How long it takes:** about **1–2 hours** the first time.

> [!TIP]
> **The fast way: about 30 to 45 minutes, 15 of them yours.** Use an AI
> assistant that can run commands on your computer (Claude Code, Codex CLI,
> Cursor in Agent mode, GitHub Copilot agent mode, Gemini CLI, Windsurf) and
> follow the "Start here" section of the [README](../README.md). The
> assistant runs `npm run setup`, which does Steps 2 through 8 for you and
> only stops for the few things that need you (two browser sign-ins, one
> email key, and DNS for your own web address). A chat website such as
> ChatGPT or claude.ai cannot run commands, so with one of those you would
> follow this guide by hand. This guide is the same process, written for a
> person doing it by hand.

![The 8-step setup journey: make your accounts, set up the database, put the site online, add your web address, turn on email, claim owner access, add the extras, check and go live](assets/onboarding-journey.svg)

> [!NOTE]
> This picture lives at `docs/assets/onboarding-journey.svg` (and a
> print-ready `docs/assets/onboarding-journey.png`). Feel free to print it,
> share it, or use it in marketing materials.

---

## Before you start

Make sure you have these five things:

1. **A computer** (not a phone; some steps are hard on a small screen).
2. **Your church's email address**, and a way to check that inbox.
3. **Your own copy of the project code on GitHub.** Open the project's
   GitHub page and click **Fork** (or **Use this template**) so the copy lives
   in your church's GitHub account. Free GitHub accounts are fine.
4. **About 1–2 hours.** You can split it up.
5. **A safe place to save passwords and keys**: a notes app, a password
   manager, or a piece of paper you keep locked up.

> [!TIP]
> As you go, you will copy several "keys." Keep one note open the whole
> time. Every time you copy a key, paste it into that note **right away** and
> label it (for example: "Supabase publishable key"). Future-you will say thank you.

---

## Words you will see (plain-English dictionary)

| Word           | What it really means                                                                |
| -------------- | ----------------------------------------------------------------------------------- |
| **Key**        | A long password that lets two services talk to each other. You copy and paste it.   |
| **Database**   | The safe filing cabinet where all your church's info lives. Ours is **Supabase**.   |
| **Deploy**     | A fancy word for "put the website on the internet." We use **Vercel** for this.     |
| **Domain**     | Your web address, like `mychurch.org`.                                              |
| **Admin area** | The private "office" side of your site, at `yoursite.com/admin`. Only staff see it. |

---

## The #1 rule: keys go in TWO different homes

This is the only tricky idea in the whole guide, so read it twice:

- **Home 1, Vercel "Environment Variables":** the **database keys** go here.
  You set these **once**, in Step 3, when you put the site online.
- **Home 2, inside the app, at Admin → Settings → Integrations:** the
  **email, texting, giving, and AI keys** go here, in Steps 5 and 7.

> [!IMPORTANT]
> If a key is in the wrong home, that feature simply won't work. The
> **Key Map** at the very end of this guide lists every key and its home. When
> in doubt, check the map.

---

## The 8 steps at a glance

| Step | What you do                                      | About how long   |
| ---- | ------------------------------------------------ | ---------------- |
| 1    | Make your accounts                               | 15 min           |
| 2    | Set up the database (Supabase)                   | 20 min           |
| 3    | Put the website online (Vercel)                  | 15 min           |
| 4    | Add your church's web address                    | 10 min + waiting |
| 5    | Turn on email (Resend)                           | 15 min           |
| 6    | Claim owner access & set up your church          | 10 min           |
| 7    | Add the extras (giving, texts, AI; all optional) | 15 min           |
| 8    | Check everything and go live 🎉                  | 10 min           |

---

## Step 1: Make your accounts (~15 min)

Create a free account at each service below. Just sign up for now. The later
steps tell you what to do inside each one. You can skip the "optional" rows if
you don't want those features yet.

| Service            | What it's for                            | Needed?  | Sign up at              |
| ------------------ | ---------------------------------------- | -------- | ----------------------- |
| **Supabase**       | Your database                            | Yes      | https://supabase.com    |
| **Vercel**         | Puts the website on the internet         | Yes      | https://vercel.com      |
| **GitHub**         | Stores the code (Vercel reads from here) | Yes      | https://github.com      |
| **Resend**         | Sends your emails                        | Yes      | https://resend.com      |
| **Stripe**         | Online giving                            | Optional | https://stripe.com      |
| **Twilio**         | Text messages                            | Optional | https://twilio.com      |
| **OpenRouter**     | The AI assistant                         | Optional | https://openrouter.ai   |
| **Google/YouTube** | Auto-import sermons                      | Optional | (your church's YouTube) |

> [!TIP]
> Use your church's **main email** for every account. That way, no matter
> who helps you later, all the sign-ins are easy to find in one inbox.

---

## Step 2: Set up the database (Supabase) (~20 min)

The database is where everything lives: people, events, sermons, giving
records. We set it up first so the website has something to connect to.

### 2a. Create the project

1. Log in to **Supabase** and click **New Project**.
2. Give it a name (like "First Church").
3. Supabase asks you to **create a database password**.

   > [!WARNING]
   > Save this password in your notes **right now**. Supabase will not
   > show it to you again.

4. Pick the region closest to your church, then click **Create new project**.
   Wait about 2 minutes while it builds.

### 2b. Copy your 4 Supabase values

Click **Project Settings** (the gear icon ⚙️). Then:

1. Click **API Keys**. Copy these two into your notes:
   - the **Publishable key**: starts with `sb_publishable_`
   - a **Secret key**: open the **Secret keys** tab, click **Create new
     secret key** if there is none, and copy it. It starts with `sb_secret_`.
     (Older projects show an **anon** and a **service_role** key under a
     "Legacy API keys" tab instead. Those work exactly the same way: anon is
     your publishable key, service_role is your secret key.)
2. Click **Data API**. Copy the **Project URL**: it looks like
   `https://abcd1234.supabase.co`.
3. Click **General**. Copy the **Reference ID**: a short code like `abcd1234`.

You should now have **4 things** in your notes: the URL, the publishable key,
the secret key, and the Reference ID.

> [!WARNING]
> The **secret key** is the master key to your whole database.
> Never email it, never text it, never post it anywhere public. It only ever
> gets pasted into Vercel (Step 3). Nowhere else (the by-hand fallback in Step 5c
> is the one exception, and you will probably never need it).

### 2c. Load the database tables

Right now your database is an empty filing cabinet. This step installs all the
drawers and folders (called "tables"). It uses a free tool that runs on your
computer. Don't worry. It's all copy and paste.

> [!NOTE]
> This is the most computer-y step in the whole guide. If it feels like
> too much, this is exactly the kind of step an AI assistant with the project
> open can do for you (see the tip at the top). Or ask a tech-comfortable
> friend; it is about 5 minutes for someone who has done it before.

1. Install **Node.js** (if you don't have it) from https://nodejs.org: pick
   the button that says **"LTS."** Install it like any normal program.
2. Open your computer's command window:
   - **Mac:** open the app called **Terminal**.
   - **Windows:** open the app called **PowerShell**.
3. In that window, type this and press Enter (it installs the Supabase tool):
   ```
   npm install -g supabase
   ```
4. Now go into the project folder you were given. Type `cd `, then drag the
   project folder onto the window, and press Enter.
5. Run these four lines **one at a time** (press Enter after each). Where you
   see `YOUR_REF`, type your **Reference ID** from step 2b instead:
   ```
   supabase login
   supabase link --project-ref YOUR_REF
   supabase db push
   supabase db query --linked --file supabase/seed.sql
   ```
   What they do: `login` connects the tool to your account, `link` points it
   at your project, `db push` installs all the tables, and the last line adds
   a little starter content.

> [!TIP]
> ✅ **Check your work:** in Supabase, click **Table Editor** (in the left
> menu). You should see lots of tables with names like `profiles`, `events`,
> `sermons`, and `donations`. If you see them, this step worked. 🎉

---

## Step 3: Put the website online (Vercel) (~15 min)

Now we take the code from GitHub and put it on the internet.

### 3a. Connect the code

1. Make sure the project code is in **your GitHub account** (the fork you
   made in "Before you start").
2. Log in to **Vercel** → click **Add New… → Project** → pick your GitHub
   repo → click **Import**.

### 3b. Fill in the settings (before clicking Deploy)

On the import screen:

1. **Framework Preset:** choose **Other**.
2. **Build Command:** type `npm run build`.
3. Open the **Environment Variables** section. This is **Home 1** from the
   #1 rule. Add each row below. The Name goes on the left, and you paste the
   value on the right. Use the values you saved in Step 2:

   | Name                            | Value to paste                                                                                                       |
   | ------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
   | `VITE_SUPABASE_URL`             | your Supabase **Project URL**                                                                                        |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | your Supabase **publishable** key                                                                                    |
   | `SUPABASE_URL`                  | your Supabase **Project URL** (yes, the same one again)                                                              |
   | `SUPABASE_PUBLISHABLE_KEY`      | your Supabase **publishable** key (same one again)                                                                   |
   | `SUPABASE_SERVICE_ROLE_KEY`     | your Supabase **secret** key                                                                                         |
   | `CRON_SECRET`                   | **make up a long random password** (20+ letters and numbers)                                                         |
   | `PUBLIC_SITE_URL`               | your site's address, like `https://mychurch.org` (or the `.vercel.app` address for now; you can change it in Step 4) |

   One more, `SUPABASE_AUTH_HOOK_SECRET`, is added in Step 5c, because
   Supabase generates it for you there.

> [!TIP]
> Type the Names **exactly** as shown, capital letters and underscores
> and all. Computers are picky: `SUPABASE_URL` works, `Supabase_Url` doesn't.
> `CRON_SECRET` protects the automatic daily scheduler (Step 5d);
> `PUBLIC_SITE_URL` is used in the links people are sent back to after
> paying and in registration confirmations.

### 3c. Deploy!

Click **Deploy** and wait a couple of minutes. When it finishes, Vercel gives
you a web address like `your-project.vercel.app`.

> [!TIP]
> ✅ **Check your work:** click that address. Your website should open.
> **You are on the internet!** 🎉 (It shows starter content for now. You'll
> make it yours in Step 6.)

---

## Step 4: Add your church's web address (~10 min, plus waiting)

Right now your site lives at `something.vercel.app`. Let's use your real
address, like `mychurch.org`.

> [!TIP]
> **You can save this step for last.** Everything else works on the
> `.vercel.app` address, so it is fine to do Steps 5 to 8 first and come back
> here. The waiting part (DNS) then happens after everything else is done.
> If you do, come back to Step 5c afterwards and update the Supabase URL
> settings and the email worker to your real address.

1. In Vercel, open your project → **Settings → Domains**.
2. Type your church's domain (like `mychurch.org`) and click **Add**.
3. Vercel shows you one or two **DNS records**: think of them as change-of-
   address cards for the internet. Log in to wherever you bought your domain
   (GoDaddy, Namecheap, etc.) and add those records **exactly** as Vercel
   shows them.

> [!NOTE]
> The internet can take a while to notice a new address, from a few
> minutes up to a few hours. If your domain doesn't work right away, wait and
> try again. This is normal.

> [!TIP]
> **Keeping your current website? Use a subdomain.** If you only want the
> **member system (CRM)** and your current site (Wix, Squarespace, etc.)
> should stay right where it is on `church.com`:
>
> 1. In Vercel → **Settings → Domains**, add a **subdomain** like
>    `login.church.com` instead of the main domain.
> 2. At your domain company, add the **CNAME** record Vercel shows for it.
> 3. On your existing website, add a **"Member Login"** button that links to
>    `https://login.church.com`.
>
> Your members keep using your current site, and the button takes them to the
> member system. If you ever want to switch to this platform's website too,
> just change the domain in Vercel. Nothing else changes. (Also see the
> on/off switches in Step 7.)

---

## Step 5: Turn on email (Resend) (~15 min)

Email makes sign-ups, password resets, and newsletters work. It runs through a
service called **Resend**. There are three small parts to this step.

> [!IMPORTANT]
> **The order matters here, so read this first.** Part 5b needs you to be
> signed in, and you create that account in Step 6a. So the working order is:
> **5a → 6a (create your account and claim it) → 5b → 5c → 5d → 5e**, then
> the rest of Step 6. For that very first sign-up, use the **same email
> address you used for your Supabase account**: until 5c is done, Supabase's
> own mailer will only deliver the confirmation email to a member of your
> Supabase team. And do not turn on the email hook (5c) before 5b is saved,
> or account emails wait in a queue with nothing to send them and are dropped
> after 15 minutes.

### 5a. Get your Resend key

1. Log in to **Resend** → click **API Keys** → **Create API Key**. Copy it
   into your notes (it starts with `re_`).
2. In Resend → **Domains**, add your church's domain and follow Resend's
   directions to verify it. This makes emails come **from your church's
   address** instead of a stranger's.

> [!NOTE]
> Not verified yet? You can test first using Resend's built-in sender,
> `onboarding@resend.dev`, and verify your real domain later.

### 5b. Put the Resend key in the app

This key goes in **Home 2**, inside the app.

1. Go to your live site and add `/admin` to the end of the address
   (like `mychurch.org/admin`), then sign in.

   > [!NOTE]
   > No login yet? That's normal: you create it in **Step 6a**. Jump
   > there now, come back here, and carry on with 5b.

2. Go to **Settings → Integrations → Resend** and fill in:
   - **API Key:** your `re_…` key
   - **From Address:** like `First Church <hello@mychurch.org>`
3. Click **Save**.

### 5c. Turn on sign-up and password-reset emails (the "email hook")

This part connects Supabase to your site so account emails can send. Four
small pieces: two in Supabase, one in Vercel, and one the site does itself.

1. **Tell Supabase where your site lives.** In **Supabase → Authentication →
   URL Configuration**:
   - **Site URL:** `https://YOUR-DOMAIN` (your real domain, or your
     `.vercel.app` address for now; come back and change it after Step 4).
   - **Redirect URLs:** click **Add URL** and enter `https://YOUR-DOMAIN/**`
     (the two stars matter). Save.

   Without this, every confirmation and password-reset link sends people to
   `localhost:3000`, which is a dead page.

2. **Turn on the email hook.** In **Supabase → Authentication → Hooks**, find
   **Send Email Hook** and turn it on. Hook type **HTTPS**.
   - **URL:** `https://YOUR-DOMAIN/api/email/auth/webhook`
   - **Secret:** click **Generate secret**. Copy the whole thing (it starts
     with `v1,whsec_`) into your notes. Click **Save** (or **Create**).

3. **Give the same secret to Vercel.** In **Vercel → your project → Settings
   → Environment Variables**, add a variable named `SUPABASE_AUTH_HOOK_SECRET`
   with that `v1,whsec_…` value, for all environments. Then **Deployments →
   the top deployment → ⋯ → Redeploy**, so the site picks it up.

   > [!WARNING]
   > It must be the **exact same** secret, character for character,
   > `v1,whsec_` and all. This is the #1 cause of "my emails never arrive."
   > Copy-paste it; don't retype it, and don't invent your own.

4. One last piece: emails wait in a short line (a "queue") before sending,
   and a once-a-minute job moves the line. **The site sets this up by
   itself** the moment you claim owner access in Step 6a, so normally there
   is nothing to do here.

   > [!TIP]
   > ✅ **Check your work:** after Step 6a, open **Admin → Settings →
   > Diagnostics**. The **Email worker (every minute)** line should be green.
   > If it is red, press the **Set up now** button under it. If it names a
   > different address, you changed domains: press **Set up now** again.

   <details>
   <summary>Only if Set up now fails: do it by hand in Supabase</summary>

   Go to **Supabase → SQL Editor**, paste the snippet below, replace the
   **two** `YOUR…` parts (your domain, and your secret key from Step 2b), and
   click **Run**:

   ```sql
   select cron.schedule(
     'process-email-queue', '* * * * *',
     $$ select net.http_post(
          url := 'https://YOUR-DOMAIN/api/email/queue/process',
          headers := jsonb_build_object('Authorization', 'Bearer YOUR_SERVICE_ROLE_KEY')
        ); $$
   );
   ```

   You are just replacing two words and clicking Run. An AI assistant with the
   project open can do it for you.

   </details>

### 5d. Turn on the scheduler (reminders and scheduled pushes)

The scheduler sends four things: the push notification for an announcement you
scheduled for later, the day-before reminder to people signed up to serve, the
"you have a follow-up due" reminders for workflows, and the background-check
expiry warnings.

**If your site is on Vercel, this is already done.** The repository ships a
`vercel.json` with a **daily** cron entry (17:00 UTC, late enough in the day to
catch the morning reminders of every US time zone), so a fresh deploy schedules
itself. There is nothing to set up.

> [!IMPORTANT]
> **Why daily, and not more often?** Vercel's free **Hobby** plan allows a cron
> job to run **at most once a day**, and it does not just ignore a more frequent
> one: it **fails the whole deployment**. So the shipped schedule is daily,
> which deploys on every plan.
>
> What that costs you: anything scheduled for a specific time (an announcement
> you scheduled for Friday at 9am) goes out on the next daily pass rather than
> at that exact time. Reminders still arrive on the right day. You can always
> press **Run now** in Admin → Settings → Scheduler to send everything due
> immediately.
>
> **On the Vercel Pro plan**, change the one line in `vercel.json` to
> `"schedule": "0 * * * *"` for hourly and redeploy. Nothing else needs to
> change.

One required step, and one to confirm it worked:

1. **Required.** In **Vercel → your project → Settings → Environment
   Variables**, add a variable named `CRON_SECRET` with any long random value
   (for example, the output of a password generator). Apply it to all
   environments and redeploy. Vercel then signs every cron call with it and
   nothing else can trigger the scheduler. Until you do, the scheduler rejects
   every cron call and no reminders, scheduled announcements or queued email go
   out — **Admin → Settings → Diagnostics** flags this as an error.
2. Check it is working: **Admin → Settings → Scheduler** shows when the
   automatic run last called in, separately from the **Run now** button.

**If you are not on Vercel** (or you moved the site after buying it outright),
set up any cron service to call the worker. Once an hour is right: nobody else
imposes the daily limit Vercel's free plan does.

- **Supabase's own scheduler.** In **Supabase → SQL Editor**, paste this,
  replace the **two** `YOUR…` parts (same values as 5c), and click **Run**:

  ```sql
  select cron.schedule(
    'run-scheduled-jobs', '0 * * * *',
    $$ select net.http_post(
         url := 'https://YOUR-DOMAIN/api/jobs/run',
         headers := jsonb_build_object('Authorization', 'Bearer YOUR_SERVICE_ROLE_KEY')
       ); $$
  );
  ```

- **A plain cron job on any server.** Add one line to your crontab:

  ```
  0 * * * * curl -fsS -X POST https://YOUR-DOMAIN/api/jobs/run -H "Authorization: Bearer YOUR_SERVICE_ROLE_KEY" >/dev/null
  ```

- **Anything else** (GitHub Actions, cron-job.org, your host's scheduler):
  make a `POST` to `https://YOUR-DOMAIN/api/jobs/run` once an hour with the
  header `Authorization: Bearer YOUR_SERVICE_ROLE_KEY`. That is your secret key,
  the one from **Supabase → Project Settings → API Keys**. Keep it secret: it is a
  full-access key.

**Check it is running:** go to **Admin → Settings → Scheduler**. The panel shows
when the automatic cron last called in, when the worker last ran (including by
hand), what is queued, and anything that failed with a **Retry** button.

> [!TIP]
> **If the scheduler is not running** (the panel says the automatic scheduler
> has never called in, or has not called in for hours): nothing is lost, jobs
> wait in the queue. Click **Run now** on that panel to send everything that is
> due, then fix the cron. On Vercel, check **Settings → Cron Jobs** lists
> `/api/jobs/run` and look at its recent invocations. With Supabase's scheduler,
> run `select * from cron.job;` in the SQL Editor to see whether
> `run-scheduled-jobs` exists, and `select * from cron.job_run_details order by
start_time desc limit 10;` to see whether it is erroring (a wrong domain or
> key shows up here). Re-run the snippet above to recreate it.

### 5e. Set your time zone

**Admin → Settings → Church Info → Time zone.** Everything scheduled follows
this clock: the reminders above, scheduled announcements, and the service day
that children's check-in files attendance under. It defaults to US Eastern, so a
West Coast church that skips this step gets its reminders at 6am.

> [!TIP]
> ✅ **Check your work:** after Step 6 is done, go to your login page and
> click **"Forgot password."** A reset email should arrive within a minute or
> two. If it doesn't, re-check 5b and 5c, especially that matching secret.

---

## Step 6: Claim owner access & set up your church (~10 min)

Time to make the site **yours**.

### 6a. Create your account and claim it

1. Go to **`https://YOUR-DOMAIN/onboarding`** and **sign up** for an account.
   If you're setting this up **for** a church, use the church's own email.
2. Enter your **owner claim code** and click **"Claim owner access."** This
   makes you the **owner**: the top role that can change anything.

> [!IMPORTANT]
> The owner claim code is the `OWNER_CLAIM_CODE` you set when you deployed
> (the Deploy button asks for it). It is what stops a stranger who finds
> your new site from claiming it before you do. If you didn't set one, add
> it in **Vercel → your project → Settings → Environment Variables** (any
> random value of at least 12 characters, e.g. from a password manager),
> **redeploy**, then come back here. Ran `npm run setup`? It already
> claimed the site for you; just sign in.

### 6b. Fill in your church's info

On that same page, fill in your church's name, contact info, service times,
social media links, and search-engine info. Click **Save & go to dashboard**.

Everything you typed flows across the whole site right away: the public
pages, the member portal, emails, and texts. No rebuilding, no waiting.

### 6c. Make it look and sound like your church

Everything on the public site is editable in **Admin → Settings**: no code,
no rebuilds:

- **Settings → Homepage:** upload your welcome (banner) photos, set how long
  each shows, edit the headline/welcome paragraph, the "Worship. Grow. Serve."
  cards, the services intro, and the closing invitation, and show/hide whole
  homepage sections your church doesn't use.
- **Settings → About Page:** your mission statement, "What We Believe" cards,
  and story sections (each section can include a photo).
- **Settings → Pages:** the Plan Your Visit page (first-visit questions, your
  own parking map + directions) and the banner headings on every public page.
- **Settings → Branding:** logo (circle, square, or original shape), five
  brand colors, and font pairing; changes apply live.
- Anything you typed during onboarding is editable later under
  **Settings → Church Info** (re-running `/onboarding` also works and is safe).

> [!NOTE]
> **For your tech helper:** the neutral starting look (what the site shows
> for the split second before your settings load) lives in
> `src/config/church.config.ts`. Everything in Admin → Settings overrides it,
> so most churches never touch that file.

### 6d. Invite your team

Go to **Admin → Settings → Roles** to invite staff. Give helpers the
**Editor** role: they can edit content, but can't touch settings or member
data.

> [!TIP]
> **Setting this up for a church that is not you?** Once the church has a
> login, open **Admin → Settings → Roles**, click **"Make owner"** on their
> account, and (if you want) remove your own owner role. Then, as the new
> owner, open **Admin → Settings → Ownership** and click **"Select
> everything that is set"** → **"Clear selected and re-prompt"** to rotate
> the integration secrets, and re-enter fresh keys under Integrations.
> That step is required, not optional: every backup taken before the
> handoff contains the old keys. The full checklist is in
> [`docs/HANDOFF.md`](HANDOFF.md).

---

## Step 7: Add the extras (all optional) (~15 min)

Each extra takes a key. All of these keys go in **Home 2**:
**Admin → Settings → Integrations**. Add only the ones you want; you can
always come back later.

### Online giving (Stripe)

1. In **Stripe → Developers → API keys**, copy two keys: the **Publishable
   key** (starts with `pk_`) and the **Secret key** (starts with `sk_`).
2. In the app: **Settings → Stripe** → paste both → **Save**.
3. Now tell Stripe where to send receipts. In **Stripe → Developers →
   Webhooks → Add endpoint**:
   - **URL:** `https://YOUR-DOMAIN/api/public/stripe-webhook`
   - **Events:** pick `checkout.session.completed`, `invoice.paid`,
     `payment_intent.succeeded`, and `payment_intent.payment_failed` (the last
     two are how the site learns whether a bank-transfer gift cleared).
4. After creating it, Stripe shows a **Signing secret** (starts with
   `whsec_`). Copy it, then in the app: **Settings → Stripe → Webhook
   Signing Secret** → paste → **Save**.
5. Fill in **Settings → Church Info** (name, address, EIN/tax number) so
   giving receipts look right.

> [!WARNING]
> All three Stripe values matter. If gifts go through but never show up
> in your admin area, the **Signing secret** is usually the missing piece.

### Text messages (Twilio)

1. In **Twilio**, copy your **Account SID**, **Auth Token**, and your Twilio
   **phone number**.
2. In the app: **Settings → Twilio** → paste all three → **Save**.

### AI assistant (OpenRouter)

1. In **OpenRouter → Keys**, create a key (starts with `sk-or-`).
2. In the app: **Settings → AI Assistant (LLM)** → paste the **API Key** →
   **Save**. (Leave "Base URL" and "Model" empty; the built-in choices are
   good.)

### Auto-import sermons (YouTube)

1. In the app: **Settings → YouTube** → paste your channel ID or `@handle` →
   **Save**.

### Serving with children (background checks)

Anyone who serves with children should have a background check on file.
The platform tracks them, it does not run them: use whichever provider your
insurer or denomination requires, then record the result under
**Admin → Background Checks** (status, date, expiry; three years is the
default). On each **Volunteer Slot** that involves children, turn on
**"Requires a cleared background check"**. From then on only people marked
Cleared can sign up for that slot, on the website and in the app alike, and
staff are emailed before a clearance expires (choose who under
**Settings → Notifications**).

### The church app (phones)

Your members can add your church to their phone's home screen like an app.
There is nothing to submit to an app store; it is part of your website.

1. Go to **Admin → Church App**.
2. **App identity & icon:** check the name and the short home-screen label,
   then upload a square logo image (at least 512×512 pixels). The app makes
   every icon size for you. Until you upload one, the icon is your initials
   on your brand color, which works fine.
3. **Push notifications:** click **Generate keys** (the owner does this once).
   That's it. People turn notifications on from the app under
   **More → Notifications**.
4. **QR code & poster:** click **Download poster** and print it. Put it in the
   lobby and the bulletin. Anyone who scans it lands on a page that shows the
   right steps for their phone.
5. **Sections:** turn off any tab your church doesn't use.
6. **Groups and announcements** have their own pages in the admin menu:
   **Groups** (create groups, assign a leader) and **Announcements** (write a
   post, choose who sees it, send a push).

> [!TIP]
> Read [`CHURCH_APP_GUIDE.md`](CHURCH_APP_GUIDE.md) for how to announce the
> app to your congregation and what to tell someone whose iPhone isn't
> showing the install option.

### Choose which parts of the platform are on

**Admin → Settings → Modules & Plan** has two big switches. Only the
**owner** can see and flip them, and changes happen right away, no
redeploying:

- **Public website**: the pages visitors see (home, sermons, events…).
  Turn it **off** if you're keeping your own website and only want the member
  system. Visitors then get sent to the login page. (Pair this with the
  subdomain setup from Step 4.)
- **CRM**: the back office (people, giving, check-in, communications,
  member app). Turn it **off** for a website-only setup.
- **Church app**: the phone app at `/app`. Included with the CRM; turn it
  **off** if you don't want to offer it yet.

Below the two big switches, **Website pages** lets you show or hide individual
public pages in the site menu (Sermons, Give, Missions, Retreats, Facilities) ,
handy when your church doesn't use one of them.

Flip a switch, reload the page, and that whole area appears or disappears.
This is also how a church upgrades later, from website-only to the full
platform, with one click.

---

## Step 8: Check everything and go live (~10 min)

Go down this list and check each box:

- [ ] The website opens at your domain.
- [ ] You can sign in and see `/admin`.
- [ ] **Email test:** click "Forgot password" on the login page: the reset
      email arrives. (If not, re-check Step 5.)
- [ ] **Content test:** add an event in **Admin → Events**: it shows up on
      the public Events page.
- [ ] **Giving test (if you set up Stripe):** make a small gift on `/give` :
      it shows up in **Admin → Giving**, and you get a receipt.
- [ ] You invited at least one staff member (**Admin → Settings → Roles**).
- [ ] **App test:** open `https://YOUR-DOMAIN/app/install` on your own phone
      and add it to your home screen. Turn on notifications under
      **More → Notifications** and press **Send a test** in
      **Admin → Church App → Push notifications**.

If every box is checked, **congratulations, you're live!** 🎉

---

## Appendix: The Key Map (where every key goes)

| Key / value                          | Where you get it               | Where it goes (its "home")                                                     |
| ------------------------------------ | ------------------------------ | ------------------------------------------------------------------------------ |
| Supabase **Project URL**             | Supabase → Settings → Data API | Vercel env: `VITE_SUPABASE_URL` **and** `SUPABASE_URL`                         |
| Supabase **publishable** key         | Supabase → Settings → API Keys | Vercel env: `VITE_SUPABASE_PUBLISHABLE_KEY` **and** `SUPABASE_PUBLISHABLE_KEY` |
| Supabase **secret** key              | Supabase → Settings → API Keys | Vercel env: `SUPABASE_SERVICE_ROLE_KEY`                                        |
| **Auth hook secret**                 | Supabase generates it (5c)     | Vercel env: `SUPABASE_AUTH_HOOK_SECRET` **and** Supabase → Auth → Hooks        |
| **Cron secret**                      | You invent it                  | Vercel env: `CRON_SECRET`                                                      |
| **Public site URL**                  | Your domain (Step 4)           | Vercel env: `PUBLIC_SITE_URL`                                                  |
| **Resend** API key + from address    | Resend → API Keys              | App: Settings → Integrations → Resend                                          |
| **Stripe** publishable + secret keys | Stripe → Developers → API keys | App: Settings → Integrations → Stripe                                          |
| **Stripe** webhook signing secret    | Stripe → Developers → Webhooks | App: Settings → Integrations → Stripe                                          |
| **Twilio** SID + token + number      | Twilio dashboard               | App: Settings → Integrations → Twilio                                          |
| **OpenRouter (AI)** key              | OpenRouter → Keys              | App: Settings → Integrations → AI Assistant                                    |
| **YouTube** channel ID               | Your YouTube channel           | App: Settings → Integrations → YouTube                                         |
| **Push notification keys**           | Generated by the app itself    | Admin → Church App → Push notifications (click **Generate keys** once)         |

**The short version:** Supabase keys → **Vercel**. Everything else → **inside
the app**.

---

## If you get stuck

| What's wrong                         | Where to look                                       |
| ------------------------------------ | --------------------------------------------------- |
| Emails never arrive                  | Step 5, especially the matching secret in 5c        |
| Can't sign in / no reset email       | Do Step 6 first, then re-check Step 5               |
| A gift went through but doesn't show | Step 7, the Stripe **Signing secret**               |
| My domain doesn't open the site      | Step 4. DNS can take a few hours; check the records |
| A color or setting "didn't change"   | Refresh the page (hold **Shift** while refreshing)  |

Still stuck? Write down **which Step and letter** you're on (like "Step 5c")
and what you see on the screen. Then:

- **Ask your AI assistant** with the project open. Paste in the step and what
  you see; it has the same docs you do and can usually sort it out.
- **Think it's a bug in the platform?** Open an issue on GitHub:
  https://github.com/KingdomLab-team/church-system/issues
- **Rather have someone set it up for you?** This project is free and there
  is no support desk behind it. Kingdom Lab will set it up for your church
  for a one-time fee, on your own accounts so you still own everything:
  https://www.kingdomlab.io/church-setup
- **Want to learn it with help?** Hand It to AI is Kingdom Lab's free community.
  It has a free course on this setup. A paid membership adds live calls. Optional:
  https://www.kingdomlab.io/community
