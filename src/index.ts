import { settle, step } from "./alert.ts";
import { render, type Card, type Check, type Day } from "./page.ts";

// Real URLs live in the TARGETS secret, so this public repo never names client domains.
// `display` is the only address the page shows; leave it out to keep a target anonymous.
type Target = { id: string; name: string; group: string; url: string; expectBody?: string; display?: string };

interface Env {
  DB: D1Database;
  TARGETS: string;
  TELEGRAM_TOKEN: string;
  TELEGRAM_CHAT_ID: string;
}

const DAYS = 90;
// One check per minute: the bars show the last hour.
const RECENT_CHECKS = 60;
const TIMEOUT_MS = 10_000;

function isTarget(v: unknown): v is Target {
  if (typeof v !== "object" || v === null) return false;
  const t = v as Record<string, unknown>;
  const optional = (k: string) => t[k] === undefined || typeof t[k] === "string";
  return ["id", "name", "group", "url"].every((k) => typeof t[k] === "string") && optional("expectBody") && optional("display");
}

function parseTargets(raw: string): Target[] {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || !parsed.every(isTarget)) throw new Error("TARGETS secret is not a valid target list");
  return parsed;
}

async function check(t: Target): Promise<{ ok: boolean; latency: number; cause: string }> {
  const start = Date.now();
  try {
    const res = await fetch(t.url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "user-agent": "status-monitor" } });
    const body = await res.text();
    const latency = Date.now() - start;
    if (!res.ok) return { ok: false, latency, cause: `http ${res.status}` };
    // A health path that falls back to the SPA answers 200 with HTML; the exact body catches it.
    if (t.expectBody !== undefined && body.trim() !== t.expectBody) return { ok: false, latency, cause: "unexpected body" };
    return { ok: true, latency, cause: "" };
  } catch (e) {
    const cause = e instanceof Error && e.name === "TimeoutError" ? "timeout" : "network error";
    return { ok: false, latency: Date.now() - start, cause };
  }
}

async function telegram(env: Env, text: string): Promise<boolean> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text }),
    });
    if (!res.ok) console.error(`telegram answered ${res.status}`);
    return res.ok;
  } catch {
    console.error("telegram unreachable");
    return false;
  }
}

async function monitor(env: Env, t: Target, now: Date): Promise<void> {
  const r = await check(t);
  const row = await env.DB.prepare("SELECT fails, alerted FROM state WHERE target = ?")
    .bind(t.id)
    .first<{ fails: number; alerted: number }>();
  const prev = { fails: row?.fails ?? 0, alerted: row?.alerted === 1 };
  const { next, alert } = step(prev, r.ok);

  let sent = true;
  if (alert === "down") sent = await telegram(env, `DOWN: ${t.name} (${r.cause}) at ${now.toISOString()}`);
  if (alert === "recovered") sent = await telegram(env, `RECOVERED: ${t.name} at ${now.toISOString()}`);
  const state = settle(prev, next, sent);

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO state (target, fails, alerted, last_latency, last_check) VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(target) DO UPDATE SET fails = ?2, alerted = ?3, last_latency = ?4, last_check = ?5`,
    ).bind(t.id, state.fails, state.alerted ? 1 : 0, r.latency, now.toISOString()),
    env.DB.prepare(
      `INSERT INTO daily (target, day, total, ok) VALUES (?1, ?2, 1, ?3)
       ON CONFLICT(target, day) DO UPDATE SET total = total + 1, ok = ok + ?3`,
    ).bind(t.id, now.toISOString().slice(0, 10), r.ok ? 1 : 0),
    env.DB.prepare("INSERT OR REPLACE INTO checks (target, ts, ok, latency) VALUES (?, ?, ?, ?)")
      .bind(t.id, now.toISOString(), r.ok ? 1 : 0, r.latency),
  ]);
}

async function page(env: Env, now: Date): Promise<Response> {
  const targets = parseTargets(env.TARGETS);
  const since = new Date(now.getTime() - (DAYS - 1) * 86_400_000).toISOString().slice(0, 10);
  const [states, daily, recent] = await Promise.all([
    env.DB.prepare("SELECT target, fails, last_latency, last_check FROM state").all<{
      target: string; fails: number; last_latency: number | null; last_check: string | null;
    }>(),
    env.DB.prepare("SELECT target, day, total, ok FROM daily WHERE day >= ?").bind(since).all<Day & { target: string }>(),
    env.DB.prepare("SELECT target, ts, ok, latency FROM checks ORDER BY ts").all<Check & { target: string }>(),
  ]);

  const cards: Card[] = targets.map((t) => {
    const s = states.results.find((r) => r.target === t.id);
    return {
      name: t.name,
      group: t.group,
      display: t.display,
      // Same rule as the alert: one failed check is not shown as down.
      down: (s?.fails ?? 0) >= 2,
      latency: s?.last_latency ?? null,
      lastCheck: s?.last_check ?? null,
      days: daily.results.filter((d) => d.target === t.id),
      recent: recent.results.filter((c) => c.target === t.id),
    };
  });

  return new Response(render(cards, now, DAYS, RECENT_CHECKS), {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=30" },
  });
}

export default {
  async scheduled(_event: ScheduledController, env: Env): Promise<void> {
    const now = new Date();
    const results = await Promise.allSettled(parseTargets(env.TARGETS).map((t) => monitor(env, t, now)));
    const recentCutoff = new Date(now.getTime() - RECENT_CHECKS * 60_000).toISOString();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM daily WHERE day < date('now', ?)").bind(`-${DAYS} days`),
      env.DB.prepare("DELETE FROM checks WHERE ts <= ?").bind(recentCutoff),
    ]);
    const failed = results.filter((r) => r.status === "rejected");
    if (failed.length > 0) throw new AggregateError(failed.map((r) => r.reason), "some targets were not recorded");
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== "GET" || url.pathname !== "/") return new Response("Not found", { status: 404 });
    return page(env, new Date());
  },
} satisfies ExportedHandler<Env>;
