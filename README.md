# uptime-monitor

Uptime monitor and public status page for my production apps, on one Cloudflare Worker. Live at **https://status.orlando.codes**.

It runs on Cloudflare, outside the server it watches, so it still alerts when that server is down.

## Architecture

```mermaid
flowchart LR
  cron(["Cron trigger<br/>every minute"]) --> worker["Worker<br/>src/index.ts"]
  worker -- "HTTPS GET, 10 s timeout<br/>exact body or it is down" --> apps["Monitored apps<br/>(URLs in the TARGETS secret)"]
  worker -- "state · daily · checks" --> d1[("D1")]
  worker -- "after 2 failures in a row" --> tg["Telegram bot<br/>DOWN · RECOVERED"]
  visitor(["Visitor"]) -- "GET /" --> worker
  d1 -- "reads" --> worker
  worker -- "HTML" --> page["status.orlando.codes"]
```

One Worker has two entry points:

- **`scheduled`** (the cron): checks every target, updates the alert state, sends Telegram messages, and writes the result to D1.
- **`fetch`** (`GET /`): reads D1 and renders the status page. It never calls the monitored apps, so visitors cannot trigger checks.

| File | What it does |
|---|---|
| `src/index.ts` | Both entry points: checks, alerts, D1 writes and retention, page data. |
| `src/alert.ts` | The alert rules, with no I/O, so they can be tested alone. |
| `src/page.ts` | The status page HTML and CSS. |
| `schema.sql` | The D1 tables. |
| `test/alert.test.ts` | Tests for the alert rules. |

## Alert rules

```mermaid
stateDiagram-v2
  direction LR
  [*] --> Healthy
  Healthy --> OneFailure: check fails (no message)
  OneFailure --> Healthy: check passes (no message)
  OneFailure --> Down: second failure, send DOWN
  Down --> Down: still failing (no message)
  Down --> Healthy: check passes, send RECOVERED
```

- One failed check stays silent. A deploy that swaps a container fails one check, and that is noise.
- If the Telegram call fails, the state is not marked as sent, so the next run sends the alert again.
- A health endpoint must return the exact `expectBody`. A single-page app answers unknown paths with `index.html` and a 200, so a broken API behind it would otherwise look healthy.

## Data

| Table | Rows | Used for |
|---|---|---|
| `state` | one per target | alert state, last latency, last check time |
| `daily` | one per target per UTC day, kept 90 days | 90-day uptime and "monitoring since" |
| `checks` | one per target per minute, kept 60 minutes | the per-minute bars |

Storage is D1, not KV. Each run writes about 3 rows per target and deletes the expired ones, about 17,000 rows a day for 3 targets. That is over the KV free limit (1,000 writes a day) and well under D1's (100,000).

## Privacy

The repo is public, but the targets are not. Their real URLs live in the `TARGETS` Worker secret. The page shows only each target's `name`, `group` and, when set, `display`, so a client's domain appears only where the owner agreed.

## Setup

```bash
pnpm install
pnpm wrangler d1 create status          # paste the database_id into wrangler.jsonc
pnpm wrangler d1 execute status --remote --file schema.sql
pnpm wrangler secret put TARGETS
pnpm wrangler secret put TELEGRAM_TOKEN
pnpm wrangler secret put TELEGRAM_CHAT_ID
pnpm deploy
```

`TARGETS` is a JSON array:

```json
[
  { "id": "shop", "name": "Shop", "group": "E-commerce", "url": "https://shop.example.com/", "display": "shop.example.com" },
  { "id": "api", "name": "Client platform", "group": "SaaS", "url": "https://app.example.com/api/health", "expectBody": "{\"status\":\"healthy\"}" }
]
```

### Telegram bot

1. In Telegram, message `@BotFather` (blue check mark), send `/newbot`, pick a name. It answers with the token (`TELEGRAM_TOKEN`).
2. Send any message to your new bot.
3. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` and copy `result[0].message.chat.id` (`TELEGRAM_CHAT_ID`).

## Test

```bash
pnpm test      # alert rules (Node's built-in runner, no extra deps)
pnpm dev       # local Worker; trigger the cron with curl "http://localhost:8787/__scheduled"
```
