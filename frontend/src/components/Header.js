"use client";

export default function Header({
  health,
  apiError,
  isRefreshing,
  autoRefresh,
  lastUpdated,
  onToggleAutoRefresh,
  onManualRefresh,
}) {
  const getSystemBadge = () => {
    if (apiError) {
      return {
        label: "API DISCONNECTED",
        classes: "bg-rose-500/15 text-rose-300 border-rose-500/40",
        dot: "bg-rose-500",
      };
    }

    if (!health) {
      return {
        label: "CONNECTING...",
        classes: "bg-slate-700/40 text-slate-300 border-slate-600/50",
        dot: "bg-slate-400 animate-pulse",
      };
    }

    if (health.status === "HEALTHY") {
      return {
        label: `HEALTHY (${health.online_servers}/${health.total_servers} ONLINE)`,
        classes: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
        dot: "bg-emerald-400 animate-pulse",
      };
    }

    if (health.status === "DEGRADED") {
      return {
        label: `DEGRADED (${health.online_servers}/${health.total_servers} ONLINE)`,
        classes: "bg-amber-500/15 text-amber-300 border-amber-500/40",
        dot: "bg-amber-400 animate-pulse",
      };
    }

    return {
      label: "SYSTEM OFFLINE",
      classes: "bg-rose-500/15 text-rose-300 border-rose-500/40",
      dot: "bg-rose-500",
    };
  };

  const badge = getSystemBadge();
  const lbOnline = health?.load_balancer?.status === "ONLINE";

  return (
    <header className="border-b border-slate-800/80 bg-slate-900/70 backdrop-blur-md sticky top-0 z-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
            <svg
              className="w-6 h-6"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.8}
                d="M5 12h14M12 5l7 7-7 7M4 6h4M4 18h4"
              />
            </svg>
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              Network Load Balancer Simulator
            </h1>
            <p className="text-xs sm:text-sm text-slate-400">
              TCP Round Robin Load Balancer &bull; Real-Time Health &amp; Traffic Monitor
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border ${badge.classes}`}
          >
            <span className={`h-2 w-2 rounded-full ${badge.dot}`} />
            {badge.label}
          </span>

          {!apiError && health?.load_balancer && (
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-mono border ${
                lbOnline
                  ? "bg-cyan-500/10 text-cyan-300 border-cyan-500/30"
                  : "bg-rose-500/10 text-rose-300 border-rose-500/30"
              }`}
            >
              LB {health.load_balancer.host}:{health.load_balancer.port} &bull;{" "}
              {health.load_balancer.status}
            </span>
          )}

          <button
            type="button"
            onClick={onToggleAutoRefresh}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
              autoRefresh
                ? "bg-slate-800 text-cyan-300 border-cyan-500/40 hover:bg-slate-700"
                : "bg-slate-800/60 text-slate-400 border-slate-700 hover:bg-slate-800"
            }`}
          >
            {autoRefresh ? "Auto-Refresh: ON (2.5s)" : "Auto-Refresh: PAUSED"}
          </button>

          <button
            type="button"
            onClick={onManualRefresh}
            disabled={isRefreshing}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white transition"
          >
            {isRefreshing ? "Refreshing..." : "Refresh Now"}
          </button>

          {lastUpdated && (
            <span className="text-xs font-mono text-slate-500">
              Updated {lastUpdated}
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
