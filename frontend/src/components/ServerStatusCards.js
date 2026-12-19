"use client";

export default function ServerStatusCards({
  servers,
  distribution,
  logs,
  actionLoading,
  actionError,
  apiDisconnected,
  onStartServer,
  onStopServer,
}) {
  const countsByServer = {};
  (distribution || []).forEach((item) => {
    countsByServer[item.server] = item.requests;
  });

  const latestResponseByServer = {};
  (logs || []).forEach((log) => {
    if (
      log.selected_server &&
      log.selected_server !== "None" &&
      !latestResponseByServer[log.selected_server]
    ) {
      latestResponseByServer[log.selected_server] = {
        response: log.response,
        timestamp: log.timestamp,
      };
    }
  });

  const fallbackServers = [
    { id: 1, name: "Server 1", ip: "127.0.0.1", port: 9001, status: "UNKNOWN" },
    { id: 2, name: "Server 2", ip: "127.0.0.1", port: 9002, status: "UNKNOWN" },
    { id: 3, name: "Server 3", ip: "127.0.0.1", port: 9003, status: "UNKNOWN" },
  ];

  const items = servers && servers.length > 0 ? servers : fallbackServers;

  return (
    <section aria-label="Backend Server Status">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
        <div>
          <h2 className="text-lg font-semibold text-white">
            Backend TCP Servers
          </h2>
          <p className="text-xs text-slate-400">
            Live status and safe start/stop controls for ports 9001, 9002, and 9003
          </p>
        </div>
        {actionError && (
          <div className="text-xs text-rose-300 bg-rose-500/15 border border-rose-500/40 rounded-lg px-3 py-1.5">
            {actionError}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {items.map((server) => {
          const effectiveStatus = apiDisconnected ? "UNKNOWN" : server.status;
          const isOnline = effectiveStatus === "ONLINE";
          const isUnknown = effectiveStatus === "UNKNOWN";
          const isBusy = actionLoading === server.id;
          const handledCount = countsByServer[server.name] ?? 0;
          const latestInfo = latestResponseByServer[server.name];

          return (
            <div
              key={server.id}
              className={`rounded-2xl border p-5 transition bg-slate-900/80 ${
                isOnline
                  ? "border-emerald-500/30 shadow-lg shadow-emerald-950/20"
                  : isUnknown
                  ? "border-slate-800"
                  : "border-rose-500/35 shadow-lg shadow-rose-950/20"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-white">
                    {server.name}
                  </h3>
                  <p className="text-xs font-mono text-slate-400 mt-0.5">
                    {server.ip || server.host}:{server.port}
                  </p>
                </div>

                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                    isOnline
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                      : isUnknown
                      ? "bg-slate-700/40 text-slate-300 border-slate-600/50"
                      : "bg-rose-500/15 text-rose-300 border-rose-500/40"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isOnline
                        ? "bg-emerald-400 animate-pulse"
                        : isUnknown
                        ? "bg-slate-400"
                        : "bg-rose-500"
                    }`}
                  />
                  {effectiveStatus}
                </span>
              </div>

              <div className="mt-4 space-y-2 text-xs">
                <div className="flex justify-between text-slate-400">
                  <span>Port</span>
                  <span className="font-mono text-slate-200">{server.port}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Requests Handled</span>
                  <span className="font-mono font-semibold text-cyan-300">
                    {handledCount}
                  </span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Last Checked</span>
                  <span className="font-mono text-slate-300">
                    {server.last_checked || "—"}
                  </span>
                </div>
              </div>

              <div className="mt-4 rounded-xl bg-slate-950/80 border border-slate-800/90 p-3">
                <p className="text-[11px] uppercase tracking-wider text-slate-500 mb-1">
                  Last Recorded Response
                </p>
                <p className="text-xs font-mono text-slate-200 truncate">
                  {latestInfo ? latestInfo.response : "No responses recorded yet"}
                </p>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onStartServer(server.id)}
                  disabled={apiDisconnected || isOnline || isBusy}
                  className="px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed text-white transition"
                >
                  {isBusy && !isOnline ? "Starting..." : "Start Server"}
                </button>
                <button
                  type="button"
                  onClick={() => onStopServer(server.id)}
                  disabled={apiDisconnected || !isOnline || isBusy}
                  className="px-3 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed text-white transition"
                >
                  {isBusy && isOnline ? "Stopping..." : "Stop Server"}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
