# pulsekit

Tiny heartbeat and uptime monitoring toolkit for Node.js services. Zero
dependencies, lazy evaluation, and an opt-in watcher for push-style alerts.

## Install

```bash
npm install pulsekit
```

## Usage

```js
import { createMonitor } from "pulsekit";

const monitor = createMonitor({ intervalMs: 30_000, watchIntervalMs: 5_000 });

monitor.watch(({ name, from, to, at }) => {
  if (to === "down") page(`${name} stopped beating`);
});

// Somewhere in each service's loop:
monitor.beat("payments-api");
monitor.beat("nightly-batch", { intervalMs: 90 * 60_000 }); // its own cadence

// Later:
monitor.status("payments-api"); // "up" | "down" | "unknown"
monitor.summary(); // { up: 2, down: 0, total: 2 }
```

## API

### Heartbeats

- `createMonitor(options?)` — `intervalMs` (default `30000`) is the default max gap between heartbeats; `watchIntervalMs` starts an unref'd sweep timer for down detection; `now` injects a clock for tests.
- `monitor.beat(name, options?)` — record a heartbeat; registers the service on first call. `options.intervalMs` sets a per-service interval override.
- `monitor.beatMany(names)` — record heartbeats for several services in one call.

### Reading status

- `monitor.status(name)` — `"up"`, `"down"`, or `"unknown"` for unregistered services.
- `monitor.isUp(name)` — convenience boolean, `true` only when the status is `"up"`.
- `monitor.lastSeen(name)` — milliseconds since the last heartbeat, or `null` for unknown services.
- `monitor.services()` — list all known services with their status.
- `monitor.summary()` — aggregate counts: `{ up, down, total }`.
- `monitor.stats(name)` — lifetime counters: `{ beats, firstBeatAt, lastBeatAt, intervalMs }`, or `null`.

### Transitions

- `monitor.watch(listener)` — subscribe to `{ name, from, to, at }` transition events; returns an unsubscribe function. Up transitions fire from `beat()`; down transitions come from sweeps.
- `monitor.sweep()` — evaluate all services now, notify watchers of new downs, and return the names that went down. Called automatically on `watchIntervalMs` when configured.
- `monitor.stop()` — stop the automatic sweep timer.

### Persistence

- `monitor.toJSON()` — serializable snapshot (works with `JSON.stringify`).
- `monitor.restore(snapshot)` — load a snapshot, merging over current state. Lets heartbeat history survive restarts.

### Housekeeping

- `monitor.forget(name)` — stop tracking a service; returns `true` if it was tracked.

## Testing

```bash
npm test
```

The monitor takes a `now` option so tests can drive the clock without
sleeping — see `src/index.test.js`.

## License

MIT
