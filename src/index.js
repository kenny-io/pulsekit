/**
 * pulsekit — tiny heartbeat and uptime monitoring toolkit.
 *
 * A monitor tracks named services. Each service reports heartbeats via
 * `beat()`; a service that misses its interval is considered down. Status is
 * evaluated lazily on read, so an idle monitor costs nothing — opt into
 * `watchIntervalMs` when you want transition callbacks pushed to you.
 */

/**
 * Create a new monitor.
 *
 * @param {object} [options]
 * @param {number} [options.intervalMs=30000] - Default max ms between heartbeats before a service is marked down.
 * @param {number} [options.watchIntervalMs] - When set, sweep for down transitions on this cadence and notify watchers. The timer is unref'd and never keeps a process alive.
 * @param {() => number} [options.now=Date.now] - Clock override, useful in tests.
 * @returns {object} monitor
 */
export function createMonitor(options = {}) {
  const defaultIntervalMs = options.intervalMs ?? 30_000;
  const now = options.now ?? Date.now;
  const services = new Map();
  const watchers = new Set();
  let sweepTimer = null;

  const computeStatus = (entry) => {
    const interval = entry.intervalMs ?? defaultIntervalMs;
    return now() - entry.lastBeat <= interval ? "up" : "down";
  };

  const notify = (name, from, to) => {
    const event = { name, from, to, at: now() };
    for (const listener of watchers) listener(event);
  };

  const monitor = {
    /**
     * Record a heartbeat for a service. Registers the service on first beat.
     * @param {string} name - Unique service name.
     * @param {object} [beatOptions]
     * @param {number} [beatOptions.intervalMs] - Per-service interval override.
     */
    beat(name, beatOptions = {}) {
      const existing = services.get(name);
      const previous = existing ? computeStatus(existing) : "unknown";
      const entry = existing ?? { firstBeat: now(), beats: 0 };
      entry.lastBeat = now();
      entry.beats += 1;
      entry.notifiedStatus = "up";
      if (beatOptions.intervalMs !== undefined) {
        entry.intervalMs = beatOptions.intervalMs;
      }
      services.set(name, entry);
      if (previous !== "up") notify(name, previous, "up");
    },

    /**
     * Record heartbeats for several services at once.
     * @param {Array<string>} names
     */
    beatMany(names) {
      for (const name of names) this.beat(name);
    },

    /**
     * Get the status of a single service.
     * @param {string} name
     * @returns {"up" | "down" | "unknown"}
     */
    status(name) {
      const entry = services.get(name);
      return entry ? computeStatus(entry) : "unknown";
    },

    /**
     * Convenience boolean: true only when the service is currently "up".
     * @param {string} name
     * @returns {boolean}
     */
    isUp(name) {
      return this.status(name) === "up";
    },

    /**
     * Milliseconds since a service's last heartbeat, or null if unknown.
     * @param {string} name
     * @returns {number | null}
     */
    lastSeen(name) {
      const entry = services.get(name);
      return entry ? now() - entry.lastBeat : null;
    },

    /**
     * List all known services with their current status.
     * @returns {Array<{ name: string, status: "up" | "down" }>}
     */
    services() {
      return [...services.keys()].map((name) => ({
        name,
        status: this.status(name),
      }));
    },

    /**
     * Lifetime counters for one service, or null if unknown.
     * @param {string} name
     * @returns {{ beats: number, firstBeatAt: number, lastBeatAt: number, intervalMs: number } | null}
     */
    stats(name) {
      const entry = services.get(name);
      if (!entry) return null;
      return {
        beats: entry.beats,
        firstBeatAt: entry.firstBeat,
        lastBeatAt: entry.lastBeat,
        intervalMs: entry.intervalMs ?? defaultIntervalMs,
      };
    },

    /**
     * Stop tracking a service. Its status becomes "unknown".
     * @param {string} name
     * @returns {boolean} true if the service was being tracked
     */
    forget(name) {
      return services.delete(name);
    },

    /**
     * Aggregate counts across all known services.
     * @returns {{ up: number, down: number, total: number }}
     */
    summary() {
      let up = 0;
      let down = 0;
      for (const name of services.keys()) {
        if (this.status(name) === "up") up += 1;
        else down += 1;
      }
      return { up, down, total: up + down };
    },

    /**
     * Subscribe to status transitions ({ name, from, to, at }).
     *
     * "up" transitions fire synchronously from `beat()`. "down" transitions
     * are detected by sweeps — automatic when `watchIntervalMs` is set, or on
     * explicit `sweep()` calls.
     *
     * @param {(event: { name: string, from: string, to: string, at: number }) => void} listener
     * @returns {() => void} unsubscribe
     */
    watch(listener) {
      watchers.add(listener);
      return () => watchers.delete(listener);
    },

    /**
     * Evaluate every service now and notify watchers of new "down"
     * transitions. Returns the names that went down since the last check.
     * @returns {Array<string>}
     */
    sweep() {
      const wentDown = [];
      for (const [name, entry] of services) {
        const current = computeStatus(entry);
        if (current === "down" && entry.notifiedStatus !== "down") {
          entry.notifiedStatus = "down";
          wentDown.push(name);
          notify(name, "up", "down");
        } else if (current === "up") {
          entry.notifiedStatus = "up";
        }
      }
      return wentDown;
    },

    /**
     * Serializable snapshot of the monitor for handoff across restarts.
     * @returns {object}
     */
    toJSON() {
      return {
        version: 1,
        services: [...services.entries()].map(([name, entry]) => ({
          name,
          lastBeat: entry.lastBeat,
          firstBeat: entry.firstBeat,
          beats: entry.beats,
          ...(entry.intervalMs !== undefined
            ? { intervalMs: entry.intervalMs }
            : {}),
        })),
      };
    },

    /**
     * Load services from a `toJSON()` snapshot, merging over current state.
     * @param {object} snapshot
     */
    restore(snapshot) {
      if (!snapshot || snapshot.version !== 1 || !Array.isArray(snapshot.services)) {
        throw new TypeError("pulsekit: unrecognized snapshot shape");
      }
      for (const item of snapshot.services) {
        services.set(item.name, {
          lastBeat: item.lastBeat,
          firstBeat: item.firstBeat,
          beats: item.beats,
          ...(item.intervalMs !== undefined
            ? { intervalMs: item.intervalMs }
            : {}),
        });
      }
    },

    /** Stop the automatic sweep timer, if one was started. */
    stop() {
      if (sweepTimer) clearInterval(sweepTimer);
      sweepTimer = null;
    },
  };

  if (options.watchIntervalMs) {
    sweepTimer = setInterval(() => monitor.sweep(), options.watchIntervalMs);
    // Never keep the host process alive just to watch heartbeats.
    if (typeof sweepTimer.unref === "function") sweepTimer.unref();
  }

  return monitor;
}
