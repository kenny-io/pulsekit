# pulsekit

Tiny heartbeat and uptime monitoring toolkit for Node.js services.

## Install

```bash
npm install pulsekit
```

## Usage

```js
import { createMonitor } from "pulsekit";

const monitor = createMonitor({ intervalMs: 30_000 });

// Somewhere in each service's loop:
monitor.beat("payments-api");

// Later:
monitor.status("payments-api"); // "up" | "down" | "unknown"
monitor.services(); // [{ name: "payments-api", status: "up" }]
```

## API

- `createMonitor(options?)` — create a monitor. `options.intervalMs` (default `30000`, i.e. 30 seconds) is the max gap between heartbeats before a service is marked down. Choose roughly 2-3x your expected beat cadence.
- `monitor.beat(name)` — record a heartbeat; registers the service on first call.
- `monitor.beatMany(names)` — record heartbeats for several services in one call.
- `monitor.status(name)` — `"up"`, `"down"`, or `"unknown"` for unregistered services.
- `monitor.services()` — list all known services with their status.
- `monitor.forget(name)` — stop tracking a service; returns `true` if it was tracked.
- `monitor.summary()` — aggregate counts: `{ up, down, total }`.
- `monitor.lastSeen(name)` — milliseconds since the last heartbeat, or `null` for unknown services.
- `monitor.isUp(name)` — convenience boolean, `true` only when the status is `"up"`.

## License

MIT
