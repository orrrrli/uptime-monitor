export type Day = { day: string; total: number; ok: number };
export type Card = {
  name: string;
  group: string;
  display?: string;
  down: boolean;
  latency: number | null;
  lastCheck: string | null;
  days: Day[];
};

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

function ago(iso: string | null, now: Date): string {
  if (iso === null) return "never";
  const s = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  return `${Math.round(s / 3600)}h ago`;
}

function bar(day: string, d: Day | undefined): string {
  if (d === undefined || d.total === 0) return `<span class="bar none" title="${day}: no data"></span>`;
  const ratio = d.ok / d.total;
  const level = ratio === 1 ? "up" : ratio >= 0.99 ? "partial" : "down";
  return `<span class="bar ${level}" title="${day}: ${(ratio * 100).toFixed(2)}%"></span>`;
}

function card(c: Card, now: Date, days: number): string {
  const byDay = new Map(c.days.map((d) => [d.day, d]));
  const bars: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(now.getTime() - i * 86_400_000).toISOString().slice(0, 10);
    bars.push(bar(day, byDay.get(day)));
  }
  const total = c.days.reduce((n, d) => n + d.total, 0);
  const ok = c.days.reduce((n, d) => n + d.ok, 0);
  const uptime = total === 0 ? "-" : `${((ok / total) * 100).toFixed(2)}%`;
  const sub = [c.group, c.display].filter((x) => x !== undefined).map((x) => escape(x)).join(" &middot; ");

  return `<article class="card">
  <header>
    <div><h2>${escape(c.name)}</h2><p class="sub">${sub}</p></div>
    <span class="badge ${c.down ? "is-down" : "is-up"}">${c.down ? "Down" : "Healthy"}</span>
  </header>
  <p class="meta"><span>${uptime} uptime</span><span>${c.latency === null ? "" : `~${c.latency}ms`}</span></p>
  <div class="bars" role="img" aria-label="Daily uptime, last ${days} days">${bars.join("")}</div>
  <p class="meta"><span>${days} days ago</span><span>checked ${ago(c.lastCheck, now)}</span></p>
</article>`;
}

export function render(cards: Card[], now: Date, days: number): string {
  const down = cards.filter((c) => c.down).length;
  const summary = down === 0 ? "All systems operational" : `${down} of ${cards.length} down`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="60">
<title>Status</title>
<style>
:root {
  --bg: #f6f7f9; --surface: #fff; --border: #e2e5ea; --text: #0f172a; --muted: #64748b;
  --up: #22c55e; --partial: #f59e0b; --down: #ef4444; --none: #cbd5e1;
}
@media (prefers-color-scheme: dark) {
  :root { --bg: #030712; --surface: #0b1120; --border: #1e293b; --text: #f1f5f9; --muted: #94a3b8; --none: #334155; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.4 system-ui, sans-serif; }
main { max-width: 1100px; margin: 0 auto; padding: 32px 16px; }
h1 { margin: 0; font-size: 2rem; }
.lead { margin: 4px 0 24px; color: var(--muted); }
.grid { display: grid; gap: 16px; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 20px; }
.card header { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
h2 { margin: 0; font-size: 1.1rem; }
.sub { margin: 2px 0 0; color: var(--muted); font-size: .9rem; }
.badge { border-radius: 999px; padding: 2px 10px; font-size: .85rem; font-weight: 600; color: #fff; white-space: nowrap; }
.is-up { background: var(--up); } .is-down { background: var(--down); }
.meta { display: flex; justify-content: space-between; margin: 12px 0 6px; color: var(--muted); font-size: .85rem; }
.bars { display: flex; gap: 2px; height: 36px; }
.bar { flex: 1; border-radius: 2px; background: var(--none); }
.bar.up { background: var(--up); } .bar.partial { background: var(--partial); } .bar.down { background: var(--down); }
</style>
</head>
<body>
<main>
  <h1>Status</h1>
  <p class="lead">${summary}. Checked every minute.</p>
  <section class="grid">${cards.map((c) => card(c, now, days)).join("")}</section>
</main>
</body>
</html>`;
}
