export type State = { fails: number; alerted: boolean };
export type Alert = "down" | "recovered" | null;

// One failed check (a deploy swapping a container) stays silent; two in a row alert.
export const FAILS_BEFORE_ALERT = 2;

export function step(prev: State, ok: boolean): { next: State; alert: Alert } {
  if (ok) return { next: { fails: 0, alerted: false }, alert: prev.alerted ? "recovered" : null };
  const fails = prev.fails + 1;
  if (fails >= FAILS_BEFORE_ALERT && !prev.alerted) return { next: { fails, alerted: true }, alert: "down" };
  return { next: { fails, alerted: prev.alerted }, alert: null };
}

// A Telegram call that failed leaves `alerted` as it was, so the next run sends the alert again.
export function settle(prev: State, next: State, sent: boolean): State {
  return sent ? next : { ...next, alerted: prev.alerted };
}
