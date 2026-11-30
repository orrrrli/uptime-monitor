import { test } from "node:test";
import assert from "node:assert/strict";
import { step, settle, type State } from "../src/alert.ts";

const healthy: State = { fails: 0, alerted: false };

function run(checks: boolean[], telegramWorks = true) {
  let state = healthy;
  const sent: string[] = [];
  for (const ok of checks) {
    const { next, alert } = step(state, ok);
    if (alert && telegramWorks) sent.push(alert);
    state = settle(state, next, alert === null || telegramWorks);
  }
  return { state, sent };
}

test("quiet while healthy", () => assert.deepEqual(run([true, true, true]).sent, []));

test("one failure is silent", () => assert.deepEqual(run([true, false, true]).sent, []));

test("two failures send one down, no repeats while down", () =>
  assert.deepEqual(run([false, false, false, false]).sent, ["down"]));

test("recovery sends one recovered", () =>
  assert.deepEqual(run([false, false, true, true]).sent, ["down", "recovered"]));

test("failed Telegram call is retried on the next run", () => {
  const { state } = run([false, false], false);
  assert.equal(state.alerted, false);
  const retry = step(state, false);
  assert.equal(retry.alert, "down");
});

test("failed recovered message is retried", () => {
  const down: State = { fails: 3, alerted: true };
  const { next, alert } = step(down, true);
  assert.equal(alert, "recovered");
  const kept = settle(down, next, false);
  assert.equal(step(kept, true).alert, "recovered");
});
