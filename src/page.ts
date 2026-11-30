export type Day = { day: string; total: number; ok: number };
export type Check = { ts: string; ok: number; latency: number };
export type Card = {
  name: string;
  group: string;
  display?: string;
  down: boolean;
  latency: number | null;
  lastCheck: string | null;
  days: Day[];
  /** Oldest first. */
  recent: Check[];
};

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

const hhmm = (iso: string) => `${iso.slice(11, 16)} UTC`;

function ago(iso: string | null, now: Date): string {
  if (iso === null) return "never";
  const s = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  return `${Math.round(s / 3600)}h ago`;
}

// Left-pads with empty slots so a fresh target still shows a full-width strip that fills from the right.
function bars(recent: Check[], slots: number): string {
  const last = recent.slice(-slots);
  const empty = Array.from({ length: slots - last.length }, () => `<span class="bar none" title="No data"></span>`);
  const filled = last.map((c) =>
    c.ok === 1
      ? `<span class="bar up" title="${hhmm(c.ts)} · ${c.latency}ms"></span>`
      : `<span class="bar down" title="${hhmm(c.ts)} · failed"></span>`,
  );
  return [...empty, ...filled].join("");
}

function card(c: Card, now: Date, days: number, slots: number): string {
  const total = c.days.reduce((n, d) => n + d.total, 0);
  const ok = c.days.reduce((n, d) => n + d.ok, 0);
  const uptime = total === 0 ? "-" : `${((ok / total) * 100).toFixed(2)}%`;
  const since = c.days.reduce<string | null>((min, d) => (min === null || d.day < min ? d.day : min), null);
  const sub = [c.group, c.display].filter((x) => x !== undefined).map((x) => escape(x)).join(" · ");
  const state = c.lastCheck === null ? "pending" : c.down ? "down" : "up";
  const label = { pending: "Pending", down: "Down", up: "Operational" }[state];

  return `<article class="card">
  <header>
    <div><h2>${escape(c.name)}</h2><p class="sub mono">${sub}</p></div>
    <span class="badge ${state}"><i></i>${label}</span>
  </header>
  <dl class="stats mono">
    <div><dt>uptime ${days}d</dt><dd>${uptime}</dd></div>
    <div><dt>latency</dt><dd>${c.latency === null ? "-" : `${c.latency}ms`}</dd></div>
    <div><dt>checked</dt><dd>${ago(c.lastCheck, now)}</dd></div>
  </dl>
  <div class="bars" role="img" aria-label="Checks in the last ${slots} minutes">${bars(c.recent, slots)}</div>
  <p class="axis mono"><span>${slots} min ago</span><span>now</span></p>
  ${since === null ? "" : `<p class="since mono">monitoring since ${since}</p>`}
</article>`;
}

export function render(cards: Card[], now: Date, days: number, slots: number): string {
  const down = cards.filter((c) => c.down).length;
  const summary = down === 0 ? "All systems operational" : `${down} of ${cards.length} down`;
  const last = cards.map((c) => c.lastCheck).filter((x): x is string => x !== null).sort().at(-1);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="60">
<meta name="description" content="Live uptime of the apps Orlando Castañeda runs in production.">
<title>Status · Orlando Castañeda</title>
<link rel="icon" type="image/png" href="https://orlando.codes/favicon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap">
<style>
/* Same tokens as orlando.codes (dark only). */
:root {
  color-scheme: dark;
  --bg: #07090e; --surface: #101721; --line: rgba(255,255,255,.09); --line-strong: rgba(255,255,255,.2);
  --text: #f5f7fa; --muted: #a9b4c4; --faint: #7d8b9f;
  --accent: #62dfd2; --amber: #f0b45b; --red: #f47174; --empty: rgba(255,255,255,.07);
  --font-body: "IBM Plex Sans", system-ui, sans-serif;
  --font-mono: "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  --radius: 4px;
}
* { box-sizing: border-box; }
body {
  margin: 0; min-height: 100vh; color: var(--text); font: 16px/1.6 var(--font-body);
  background-color: var(--bg);
  background-image: linear-gradient(var(--line) 1px, transparent 1px), linear-gradient(90deg, var(--line) 1px, transparent 1px);
  background-size: 48px 48px; background-attachment: fixed;
  -webkit-font-smoothing: antialiased;
}
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
.mono { font-family: var(--font-mono); }
.wrap { max-width: 72rem; margin: 0 auto; padding-inline: 16px; }
nav { border-bottom: 1px solid var(--line); background: rgba(7,9,14,.85); }
nav .wrap { display: flex; justify-content: space-between; align-items: center; height: 56px; font-size: .9rem; }
nav .brand { color: var(--text); font-weight: 500; }
nav .back { color: var(--muted); }
main { padding: 64px 0 48px; }
.eyebrow { margin: 0; color: var(--accent); font-size: .85rem; }
.eyebrow::before { content: "// "; color: var(--faint); }
h1 { margin: 8px 0 12px; font-size: clamp(2rem, 5vw, 3rem); line-height: 1.1; }
.overall { display: inline-flex; align-items: center; gap: 10px; margin: 0; color: var(--muted); }
.overall i { width: 10px; height: 10px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 4px rgba(98,223,210,.15); }
.overall.bad i { background: var(--red); box-shadow: 0 0 0 4px rgba(244,113,116,.15); }
.updated { margin: 4px 0 40px; color: var(--faint); font-size: .85rem; }
.grid { display: grid; gap: 16px; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); }
.card { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); padding: 20px; }
.card header { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
h2 { margin: 0; font-size: 1.1rem; font-weight: 600; }
.sub { margin: 2px 0 0; color: var(--faint); font-size: .8rem; }
.badge { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; font: 500 .75rem var(--font-mono);
  padding: 3px 8px; border: 1px solid var(--line-strong); border-radius: var(--radius); color: var(--text); }
.badge i { width: 7px; height: 7px; border-radius: 50%; background: var(--faint); }
.badge.up i { background: var(--accent); } .badge.down i { background: var(--red); }
.badge.down { border-color: var(--red); color: var(--red); }
.stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 20px 0 16px; }
.stats dt { color: var(--faint); font-size: .7rem; text-transform: uppercase; letter-spacing: .04em; }
.stats dd { margin: 0; font-size: .95rem; color: var(--text); }
.bars { display: flex; gap: 2px; height: 32px; }
.bar { flex: 1; border-radius: 1px; background: var(--empty); }
.bar.up { background: var(--accent); opacity: .85; } .bar.down { background: var(--red); }
.bar:hover { opacity: 1; outline: 1px solid var(--text); }
.axis { display: flex; justify-content: space-between; margin: 6px 0 0; color: var(--faint); font-size: .7rem; }
.since { margin: 12px 0 0; padding-top: 12px; border-top: 1px solid var(--line); color: var(--faint); font-size: .75rem; }
footer { border-top: 1px solid var(--line); padding: 24px 0 40px; color: var(--faint); font-size: .8rem; }
footer .wrap { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; }
</style>
</head>
<body>
<nav><div class="wrap mono"><a class="brand" href="https://orlando.codes">~/orlando</a><a class="back" href="https://orlando.codes">orlando.codes &rarr;</a></div></nav>
<main class="wrap">
  <p class="eyebrow mono">uptime</p>
  <h1>Production status</h1>
  <p class="overall ${down === 0 ? "" : "bad"}"><i></i>${summary}</p>
  <p class="updated mono">${last === undefined ? "Waiting for the first check" : `Last check ${hhmm(last)} · checked every minute`}</p>
  <section class="grid">${cards.map((c) => card(c, now, days, slots)).join("")}</section>
</main>
<footer><div class="wrap mono"><span>Checked from Cloudflare Workers, outside the servers it watches.</span><a href="https://github.com/orrrrli/uptime-monitor">source on GitHub</a></div></footer>
</body>
</html>`;
}
