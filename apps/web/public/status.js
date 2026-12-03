(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const set = (id, value) => { const el = $(id); if (el) el.textContent = value; };

  function formatDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "—";
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${minutes}m`;
    return `${Math.max(1, minutes)}m`;
  }

  function formatTime(value) {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
  }

  async function refresh() {
    const dot = $("overallDot");
    try {
      const response = await fetch("/api/health", { headers: { accept: "application/json" }, cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      const healthy = response.ok && data.ok === true;
      dot.className = "dot " + (healthy ? "ok" : "bad");
      set("overallText", healthy ? "All systems operational" : "Service degraded");
      set("overallDetail", healthy ? "The Relay web service is responding normally." : "The health endpoint reported a problem.");
      set("webStatus", healthy ? "Operational" : "Unavailable");
      set("cloudStatus", data.cloud?.enabled ? "Enabled" : "Disabled");
      set("schedulerStatus", data.cloud?.lastTenantPulseAt
        ? `${data.cloud.lastTenantPulseCount ?? 0} tenants · ${formatTime(data.cloud.lastTenantPulseAt)}`
        : "No recent pulse");
      set("releaseStatus", data.gitSha || "—");
      set("uptimeStatus", formatDuration(Number(data.uptimeSeconds)));
      set("checkedStatus", formatTime(data.timestamp || new Date().toISOString()));
    } catch {
      dot.className = "dot bad";
      set("overallText", "Status unavailable");
      set("overallDetail", "The status page could not reach the health endpoint.");
      set("webStatus", "Unavailable");
      set("checkedStatus", formatTime(new Date().toISOString()));
    }
  }

  void refresh();
  window.setInterval(() => { void refresh(); }, 60_000);
})();
