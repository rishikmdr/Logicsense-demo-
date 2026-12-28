# LogiSense

LogiSense runs loads for a logistics company that owns no transport and hires partners to move cargo by road, rail, sea and air.

It follows each load from the first enquiry to delivery and payment:

- **Enquiries** arrive by email, WhatsApp, phone notes, files or other systems. LogiSense reads them and asks for what is missing.
- **One load, many vendors.** When several vendors ask about the same hidden client's load, it spots that, and never tells one vendor about another.
- **Prices, quotes and bookings**, with company rules and approvals.
- **Watching loads** on the way, with alerts for delays, papers and partners who have gone quiet.
- **Money and company figures**, shown only to people who may see them.

A team of AI agents does the reading, comparing and answering. A QA agent checks their work before a person or vendor sees it. See [docs/agents.md](docs/agents.md).

## Start with Docker

You need Docker Desktop. In this folder, run:

```sh
docker compose up -d --build
```

Then open <http://localhost:3000>. The first start downloads about 115 MB of packages, plus the `node:22-alpine` and `postgres:17-alpine` images if you don't have them. Later starts take seconds.

It starts with an example company, so there is something in every screen. All names in it are made up. Nothing is ever sent to the example vendors.

| To | Run |
|---|---|
| Stop (your data stays) | `docker compose down` |
| Start again | `docker compose up -d` |
| See what it is doing | `docker compose logs -f app` |
| Put the example company back to the start | `docker compose exec app node scripts/docker-reset.mjs` |
| Delete everything, data included | `docker compose down -v` |

If port 3000 is taken, put `LOGISENSE_PORT=3001` in a file called `.env`. Only this computer can open the page. Docker makes the database password by itself, and the database can't be reached from outside.

## Sign in

With the example company, pick a person on the sign-in page. No password is needed. Each person has a different job, so each sees different screens. Try an executive, the operations head and the chief executive.

Without the example company, sign in with an email and password. An administrator adds people under **Administration > People**.

## Settings

Every setting is explained in [.env.example](.env.example). Copy it to `.env`, fill in what you need, and start again:

```sh
cp .env.example .env
docker compose up -d
```

**Administration > Connections** shows what is connected and any problem it had.

### Claude

Without Claude, a simpler built-in reader does the work.

- **On your own computer without Docker:**

  ```sh
  ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
  ```

- **Docker and Vercel:** set `ANTHROPIC_API_KEY` to a key from the Claude Console.

LogiSense uses Claude Opus 5.6 (`claude-opus-5-6`). That model needs 30-day data retention, so it does not work for an organisation set to keep no data. Refusal fallbacks are on: if the model declines a request, Anthropic tries another Claude model within the same request. `CLAUDE_CALLS_PER_HOUR` limits use.

### Email

- **Sending:** set `SMTP_URL` and `EMAIL_FROM`.
- **Receiving:** make an access key under **Administration > Connections**, then have your mail system pass emails to `/api/intake/email`. That page shows an example.

### WhatsApp

1. In a Meta developer account, set up WhatsApp Business Platform and add your number.
2. Set `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_APP_SECRET` and `WHATSAPP_VERIFY_TOKEN`.
3. In Meta's settings, enter `https://your-address/api/intake/whatsapp` and the same verify token, then subscribe to `messages`.

Meta must be able to reach LogiSense over https, so receiving does not work on `localhost`. WhatsApp allows free-form replies only within 24 hours of the person's last message.

### Ship positions

Set `VESSELFINDER_KEY`, and give each ship its IMO or MMSI number on the Ships page. VesselFinder charges for each lookup, so LogiSense asks about a ship at most every 30 minutes.

### An online database

Set `DATABASE_URL` to any Postgres database. Tables are made on the first start. Restarting does not add or remove data.

## Put it on Vercel

1. In Vercel, import this repository.
2. Under **Storage**, add a Postgres database, such as Neon, and connect it to the project. This sets `DATABASE_URL` or `POSTGRES_URL`.
3. Under **Settings > Environment Variables**, add `ANTHROPIC_API_KEY`, and for real use the three settings in the next section.
4. Deploy again, so the settings take effect.

Good to know:

- **The example company has no passwords.** Anyone with the link can sign in as anyone. Never put real data in it.
- Without a database, data is lost whenever Vercel restarts the app.
- Loads are checked when someone opens Monitoring, not all the time. With Docker they are checked every two minutes.
- Vercel refuses uploads over 4.5 MB.

## First real use

Start with an empty database. LogiSense doesn't turn the example company into a real one. Put this in `.env`, or in Vercel's settings. The password needs 10 characters or more, with letters and a number:

```sh
DEMO_DATA=off
ADMIN_EMAIL=you@example.com
ADMIN_PASSWORD=choose-your-own
```

If you tried the example company in Docker first, delete it with `docker compose down -v`. Then run `docker compose up -d` and sign in. In **Administration**, add your company details, exchange rates, branches and people. Bring in vendors, partners and rates from Excel, using the templates on those pages.

Once you can sign in, remove `ADMIN_PASSWORD` from the settings.

To let others on your network or the internet use the Docker version, put a web server with https in front of it and set `COOKIE_SECURE=true`.

## Back up and restore

```sh
docker compose exec -T db pg_dump -U logisense -Fc logisense > logisense.dump
```

The backup holds everything, uploaded files included. Keep it somewhere safe. To put it back, replacing what is there now:

```sh
docker compose stop app
docker compose exec -T db pg_restore -U logisense -d logisense --clean --if-exists < logisense.dump
docker compose start app
```

With an online database, use your provider's backups.

## Develop

You need Node 22 or newer.

```sh
npm install
npm run dev
```

Open <http://localhost:3000>. Without `DATABASE_URL`, the example company is kept in memory and starts afresh each time.

```sh
npm run typecheck
npm test
```

The tests contact nobody: email, WhatsApp and VesselFinder are fake servers on your computer. Set `TEST_DATABASE_URL` to also run them on a real Postgres database.

Two larger checks use a running copy:

- `npx tsx tests/qa/run.ts --build` runs a whole simulated company for two minutes: 166 people take 322 enquiries for 132 loads through to payment on a real Postgres database, and every total is checked. It needs Postgres 16 on this computer.
- `npx tsx tests/ui/browsers.ts <driver address> <firefox|webkit> <folder> [phone]` opens every menu page and does one job in Firefox (geckodriver) or in Safari's engine (WebKitWebDriver).
- `npx tsx tests/ui/corrections.ts` clicks through the corrections a person can make, such as credit notes and a change of carrier. Add `phone` for a phone screen.

| Folder | What is in it |
|---|---|
| `app`, `components` | Screens and web addresses |
| `lib/work` | Everything that changes data |
| `lib/views` | Everything the screens read |
| `lib/ai` | The agent team |
| `lib/connect` | Email, WhatsApp and ship positions |
| `lib/demo.ts` | The example company |
| `scripts` | Docker start, reset and helpers |

## The map

The borders in `lib/map` are Natural Earth's public domain map in its India version (`ne_10m_admin_0_countries_ind`), made simpler so it loads fast.
