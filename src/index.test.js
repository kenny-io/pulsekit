import test from "node:test";
import assert from "node:assert/strict";

import { createMonitor } from "./index.js";

/** A controllable clock so tests never sleep. */
function fakeClock(start = 1_000) {
  let current = start;
  return {
    now: () => current,
    advance: (ms) => {
      current += ms;
    },
  };
}

test("status follows the heartbeat interval", () => {
  const clock = fakeClock();
  const monitor = createMonitor({ intervalMs: 100, now: clock.now });

  assert.equal(monitor.status("api"), "unknown");
  monitor.beat("api");
  assert.equal(monitor.status("api"), "up");
  assert.equal(monitor.isUp("api"), true);

  clock.advance(101);
  assert.equal(monitor.status("api"), "down");
  assert.equal(monitor.lastSeen("api"), 101);
});

test("per-service interval overrides the default", () => {
  const clock = fakeClock();
  const monitor = createMonitor({ intervalMs: 100, now: clock.now });

  monitor.beat("slow-batch", { intervalMs: 1_000 });
  monitor.beat("api");
  clock.advance(500);

  assert.equal(monitor.status("slow-batch"), "up");
  assert.equal(monitor.status("api"), "down");
  assert.equal(monitor.stats("slow-batch").intervalMs, 1_000);
});

test("watchers see up and down transitions", () => {
  const clock = fakeClock();
  const monitor = createMonitor({ intervalMs: 100, now: clock.now });
  const events = [];
  const unsubscribe = monitor.watch((event) => events.push(event));

  monitor.beat("api");
  clock.advance(150);
  assert.deepEqual(monitor.sweep(), ["api"]);
  // A second sweep must not re-notify an already-down service.
  assert.deepEqual(monitor.sweep(), []);
  monitor.beat("api");

  assert.deepEqual(
    events.map((event) => `${event.name}:${event.from}->${event.to}`),
    ["api:unknown->up", "api:up->down", "api:down->up"],
  );

  unsubscribe();
  monitor.beat("other");
  assert.equal(events.length, 3);
});

test("stats counts beats and timestamps", () => {
  const clock = fakeClock(5_000);
  const monitor = createMonitor({ now: clock.now });

  monitor.beat("worker");
  clock.advance(10);
  monitor.beat("worker");

  const stats = monitor.stats("worker");
  assert.equal(stats.beats, 2);
  assert.equal(stats.firstBeatAt, 5_000);
  assert.equal(stats.lastBeatAt, 5_010);
  assert.equal(monitor.stats("nope"), null);
});

test("snapshots round-trip through toJSON/restore", () => {
  const clock = fakeClock();
  const first = createMonitor({ intervalMs: 100, now: clock.now });
  first.beat("api", { intervalMs: 250 });
  first.beat("worker");

  const second = createMonitor({ intervalMs: 100, now: clock.now });
  second.restore(JSON.parse(JSON.stringify(first)));

  assert.equal(second.status("api"), "up");
  assert.equal(second.stats("api").intervalMs, 250);
  assert.equal(second.summary().total, 2);
  assert.throws(() => second.restore({ version: 2 }), TypeError);
});

test("summary, forget and beatMany", () => {
  const clock = fakeClock();
  const monitor = createMonitor({ intervalMs: 100, now: clock.now });

  monitor.beatMany(["a", "b", "c"]);
  clock.advance(50);
  monitor.beat("a");
  clock.advance(75);

  assert.deepEqual(monitor.summary(), { up: 1, down: 2, total: 3 });
  assert.equal(monitor.forget("c"), true);
  assert.equal(monitor.forget("c"), false);
  assert.equal(monitor.summary().total, 2);
});
