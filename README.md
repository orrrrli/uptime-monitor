# uptime-monitor

Uptime monitor and public status page for my production apps, on one Cloudflare Worker. Live at https://status.orlando.codes.

- A cron trigger checks every target once a minute (10 s timeout; health endpoints must return an exact body, so a SPA fallback answering 200 with HTML counts as down).
- Two failed checks in a row send one Telegram "DOWN" message; the next healthy check sends one "RECOVERED". A single failure (a deploy swapping a container) stays silent. A failed Telegram call is retried on the next run.
- The same Worker serves the status page: one card per app with its state, last latency and 90 days of daily uptime bars.
- It runs on Cloudflare, outside the server it watches, so it still alerts when that server is down.

Storage is D1, not KV: one upsert per target per minute is about 4,300 writes a day, over the KV free limit (1,000) and well under D1's (100,000).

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

`TARGETS` is a JSON array. Real URLs stay in the secret; the page shows only `name`, `group` and the optional `display`:

```json
[
  { "id": "shop", "name": "Shop", "group": "E-commerce", "url": "https://shop.example.com/", "display": "shop.example.com" },
  { "id": "api", "name": "Client platform", "group": "SaaS", "url": "https://app.example.com/api/health", "expectBody": "{\"status\":\"healthy\"}" }
]
```

### Telegram bot

1. In Telegram, message `@BotFather`, send `/newbot`, pick a name. It answers with the token (`TELEGRAM_TOKEN`).
2. Send any message to your new bot.
3. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` and copy `result[0].message.chat.id` (`TELEGRAM_CHAT_ID`).

## Test

```bash
pnpm test      # alert rules (Node's built-in runner, no extra deps)
pnpm dev       # local Worker; trigger the cron with curl "http://localhost:8787/__scheduled"
```
