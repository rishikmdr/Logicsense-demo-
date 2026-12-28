# The data

LogiSense keeps everything in one Postgres database, uploaded files included. The tables are defined in `lib/schema.ts`. Without a database address the app runs in memory and forgets everything when it stops.

## What each table holds

**The work**

| Table | Holds |
| --- | --- |
| `messages` | Every email, WhatsApp message, call note and upload, in and out, exactly as it arrived |
| `files` | Uploaded and attached files, with their contents |
| `enquiries` | What one vendor asked for. Each enquiry belongs to one load |
| `loads` | The real cargo to move. A split load is several loads that point to their parent |
| `matches` | Possible duplicates: an enquiry and the load it may belong to, and who decided |
| `quotes`, `quote_recipients` | Each version of a price, and who received it |
| `bookings` | The vendor who won the load |
| `legs` | Each part of the journey, with its partner and agreed cost |
| `voyages`, `allocations` | Ships, trains and trucks with space, and the loads sharing them |
| `tracking_events` | Everything reported about a load on the move |
| `alerts` | Things that need attention |
| `load_documents`, `load_checks` | Papers and checks a load needs |
| `notes`, `handovers` | What people tell each other |

**The money**

| Table | Holds |
| --- | --- |
| `invoices` | What vendors owe us |
| `partner_bills` | What partners charge us |
| `payments` | Money in or out. Each belongs to one invoice or one bill |
| `charges`, `claims` | Extra costs, and loss or damage |
| `rates`, `surcharges` | Partner prices and extras |
| `targets` | Sales targets for each quarter |

**People, partners and settings**: `users`, `personas`, `user_personas`, `branches`, `sessions`, `vendors`, `clients`, `partners`, `partner_documents`, `cargo_types`, `locations`, `rules`, `settings`, `api_keys`, `vehicles`, `fuel_entries`, `maintenance`.

**The record**: `history` (who did what, when and why), `approvals` (requests and answers), `agent_runs` (each piece of AI work and its QA result), `ask_log` (questions asked). `schema_migrations` lists the database changes already made.

`load_money` is not a table. It works out the income and cost of each load, so every page shows the same figures.

## How they relate

```
message -> enquiry -> load -> quote -> booking
                       |-> legs -> tracking events, partner bills -> payments
                       |-> invoices -> payments
                       |-> allocations -> voyage
                       |-> papers, checks, alerts, notes, history
```

## What the database makes sure of

- **Nothing twice.** One active booking and one accepted quote for a load. One freight invoice and one advance invoice that is not cancelled. One enquiry from a message. One copy of an incoming message. One bill with the same number from a partner. One record of the same payment.
- **Only known values.** Every status is checked, and money can't be negative or paid beyond the total.
- **No loose ends.** A load, vendor or partner that is in use can't be deleted. Switch it off instead.
- **History stays.** The database refuses to change or delete `history`. Someone with full control of the database server could still remove that protection, so limit who has it.
- **Exact money and time.** Money is stored as exact decimals. Times include their time zone. "Today" is the day in `COMPANY_TZ`, normally `Asia/Kolkata`.

## Starting and updating

The app sets up the database when it is first used. Each change runs completely or not at all, and never twice. If several servers start together, they take turns. Example data is added only to a new database, and only if `DEMO_DATA` is not `off`.

To change the tables, add a new entry at the end of the list in `lib/schema.ts`. Never edit an entry that a real database has already run. Changing large tables takes time: the last two entries took about 95 seconds with 100,000 loads. Back up first and do it at a quiet hour.

## How long to keep it

The app deletes only expired sign-ins by itself. These are suggestions. Ask your accountant and lawyer before deleting anything.

| Data | Keep |
| --- | --- |
| Loads, bookings, invoices, bills, payments, claims | At least 8 years |
| History and approvals | As long as the loads. History can't be deleted |
| Messages and files | As long as the load they belong to |
| Resolved alerts, AI work | 2 years |
| Questions asked | 1 year |

To clear old extras:

```sql
delete from ask_log where created_at < now() - interval '1 year';
delete from agent_runs where created_at < now() - interval '2 years';
delete from alerts where status = 'resolved' and created_at < now() - interval '2 years';
```

## Back up

Run this every night, and copy the file to another place:

```sh
docker compose exec -T db pg_dump -U logisense -d logisense -Fc > logisense-$(date +%F).dump
```

The backup does not include the `.env` file. Keep a copy of that too. The file holds private business data, so store it safely.

## Restore

This fills a second database first, so a damaged backup can't harm the one in use. Use the name of your backup file.

```sh
docker compose exec -T db createdb -U logisense logisense_restored
docker compose exec -T db pg_restore -U logisense -d logisense_restored --no-owner --single-transaction < logisense-2026-01-31.dump
```

If there was no error, swap them:

```sh
docker compose stop app
docker compose exec -T db psql -U logisense -d postgres -c 'alter database logisense rename to logisense_old' -c 'alter database logisense_restored rename to logisense'
docker compose start app
```

When you are sure all is well, delete the old one with `docker compose exec -T db dropdb -U logisense logisense_old`.

Tested on Postgres 17 with the `db` service from `docker-compose.yml`: every row of all 47 tables matched after the restore, and history was still protected. A backup cut short was refused and left nothing behind. The `app` container was not part of that test. With 100,000 loads, on Postgres 15, the backup took 24 seconds and 184 MB, and the restore 55 seconds.

## Speed

Measured on Postgres 15 with 100,683 loads, 301,406 enquiries, 300,012 messages, 1,080,327 tracking events and 1,003,762 history entries: 1.8 GB. Times are milliseconds to get the data for a page, not to draw it. "Before" is the first three migrations and the pages as they were then. It is the middle of 3 tries on a busy machine. "After" is the middle of 5 tries on a quieter one, so small differences mean nothing. An empty cell means that person may not open the page. "Over 30,000" means it was stopped after 30 seconds.

| Page | With | Chief executive, before | after | Executive, before | after |
| --- | --- | --- | --- | --- | --- |
| lists |  | 3 | 3 | 4 | 2 |
| counts |  | 3 | 3 | 3 | 2 |
| day |  | 42 | 8 | 62 | 10 |
| handover |  | 11 | 7 | 10 | 9 |
| inbox |  | 2 | 1 | 2 | 2 |
| inbox | tab=all | 34 | 30 | 49 | 32 |
| inbox | tab=mine | 119 | 1 | 68 | 23 |
| inbox | tab=late | 2 | 1 | 1 | 1 |
| inbox | tab=updates | 80 | 1 | 82 | 1 |
| inbox | tab=all q=tractors | 486 | 2 | 189 | 2 |
| message | id | 67 | 2 | 58 | 2 |
| message | id | 58 | 3 |  |  |
| enquiries |  | 68 | 33 | 84 | 29 |
| enquiries | status=new | 82 | 12 | 78 | 9 |
| enquiries | missing | 77 | 14 | 73 | 14 |
| enquiries | vendor | 19 | 22 | 14 | 24 |
| enquiries | q=EN-S500 | 386 | 18 | 153 | 16 |
| enquiries | q=coils | 370 | 14 | 154 | 13 |
| decisions |  | 11 | 14 | 7 | 10 |
| loads |  | 30 | 20 | 29 | 16 |
| loads | open | 26 | 20 | 13 | 14 |
| loads | stage=closed | 21 | 21 | 21 | 15 |
| loads | stage=closed offset=50000 | 2204 | 508 | 1283 | 262 |
| loads | mine | 122 | 3 | 92 | 14 |
| loads | trouble | 1193 | 22 | 1210 | 27 |
| loads | vendor open | 22 | 23 | 19 | 32 |
| loads | q=LD-S5000 open | 694 | 164 | 306 | 65 |
| loads | q=Mombasa open | 366 | 111 | 183 | 50 |
| search | q=LD-S777 | 1076 | 159 | 720 | 101 |
| search | q=Bluewave | 915 | 165 | 879 | 120 |
| search | q=zzzz | 718 | 169 | 643 | 140 |
| load | id | 720 | 22 | 206 | 18 |
| price | id | 8 | 9 | 7 | 8 |
| space | id | 7 | 7 |  |  |
| quote | id | 4 | 5 | 4 | 5 |
| vendors |  | 1299 | 25 | 1219 | 24 |
| vendor | id | 14 | 5 | 3 | 9 |
| partners |  | 324 | 167 | 390 | 161 |
| partner | id | 3 | 2 | 4 | 3 |
| rates |  | 26 | 4 |  |  |
| rates | live | 4 | 2 |  |  |
| monitor |  | over 30,000 | 84 | 13,991 | 53 |
| alerts |  | 26 | 6 | 5 | 3 |
| alerts | done | 64 | 4 | 24 | 4 |
| voyages |  | 3 | 2 |  |  |
| voyages | closed | 170 | 176 |  |  |
| voyage.fits | id | 449 | 60 |  |  |
| money |  | 54 | 75 |  |  |
| invoice | id | 41 | 7 |  |  |
| company |  | over 30,000 | 991 |  |  |
| company | period=month | over 30,000 | 905 |  |  |
| company.loads |  | over 30,000 | 276 |  |  |
| company.summary |  | over 30,000 | 1078 |  |  |
| company.behind | what=step | not measured | 22 |  |  |
| company.behind | what=attention | not measured | 8 |  |  |
| company.behind | what=ahead | not measured | 3 |  |  |
| company.behind | what=won | not measured | 53 |  |  |
| company.behind | what=lost | not measured | 23 |  |  |
| company.behind | what=saved | not measured | 34 |  |  |
| company.behind | what=demand | not measured | 331 |  |  |
| history |  | 1 | 1 |  |  |
| history | kind=overrides | 1 | 1 |  |  |
| history | kind=money | 1 | 1 |  |  |
| history | kind=admin | 1 | 1 |  |  |
| history | q=step 9 | 1 | 1 |  |  |
| history | q=zzzz | 875 | 0 |  |  |
| agents |  | 14 | 7 | 31 | 16 |
| agents | load | 1 | 1 | 1 | 1 |
| agents | qa=held | 41 | 17 | 71 | 29 |
| asked |  | 1 | 0 | 1 | 1 |
| fleet |  | 0 | 0 |  |  |
| admin |  | not measured | 4 |  |  |

The two-minute check of everything that moves went from 1,305 to 866 ms.

**Still over 300 ms**

- **Company page and summary, about 1 second.** They work out the profit of every load sold in the last 28 months from its legs, bills and charges. Storing the totals would be faster, but they could then disagree with the bills.
- **Page 500 of closed loads, about half a second.** Nobody is likely to go that deep. Search is faster.
- **The list behind the demand figure, about a third of a second.** It shows every load of the year.

**What helped most**: an index for every link between tables, a word index for search, and letting the database add up figures instead of the app. The word index needs the Postgres extension `pg_trgm`. If the database does not allow it, everything still works, but search is slower.

To measure again, use an empty test database. **The first command deletes everything in it.**

```sh
export TEST_DATABASE_URL=postgres://...
npx tsx tests/data/scale.ts fill
npx tsx tests/data/scale.ts measure
```

## Tests

`npx vitest run tests/data` runs in memory. With `TEST_DATABASE_URL` it uses Postgres, in databases it makes and removes itself, and also tests restarts, four servers starting together, and the reset script.
