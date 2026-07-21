/**
 * pulsekit — tiny heartbeat and uptime monitoring toolkit.
 *
 * A monitor tracks named services. Each service reports heartbeats via
 * `beat()`; a service that misses its interval is considered down.
 */

/**
 * Create a new monitor.
 *
 * @param {object} [options]
 * @param {number} [options.intervalMs=30000] - Max ms between heartbeats before a service is marked down.
 * @returns {object} monitor with beat/status/services methods
 */
export function createMonitor(options = {}) {
  const intervalMs = options.intervalMs ?? 30_000;
  const services = new Map();

  return {
    /**
     * Record a heartbeat for a service. Registers the service on first beat.
     * @param {string} name - Unique service name.
     */
    beat(name) {
      services.set(name, { lastBeat: Date.now() });
    },

    /**
     * Get the status of a single service.
     * @param {string} name
     * @returns {"up" | "down" | "unknown"}
     */
    status(name) {
      const entry = services.get(name);
      if (!entry) return "unknown";
      return Date.now() - entry.lastBeat <= intervalMs ? "up" : "down";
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
     * Stop tracking a service. Its status becomes "unknown".
     * @param {string} name
     * @returns {boolean} true if the service was being tracked
     */
    forget(name) {
      return services.delete(name);
    },

    /**
     * Record a heartbeat for several services at once.
     * @param {Array<string>} names
     */
    beatMany(names) {
      for (const name of names) this.beat(name);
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
      return entry ? Date.now() - entry.lastBeat : null;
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
  };
}
