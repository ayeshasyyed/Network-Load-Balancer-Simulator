"use client";

export default function RequestLogsTable({
  logs,
  limit,
  isLoading,
  onLimitChange,
}) {
  return (
    <section
      aria-label="Recent Request Logs"
      className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Request Logs</h2>
          <p className="text-xs text-slate-400">
            Live SQLite history via GET /api/logs (newest requests first)
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <label htmlFor="log-limit" className="text-slate-400">
            Show latest:
          </label>
          <select
            id="log-limit"
            value={limit}
            onChange={(e) => onLimitChange(Number(e.target.value))}
            className="rounded-lg bg-slate-950 border border-slate-700 text-slate-200 px-2.5 py-1.5 focus:border-cyan-500 focus:outline-none"
          >
            <option value={10}>10</option>
            <option value={25}>25</option>
            <option value={50}>50</option>
            <option value={100}>100</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-800/90">
        <table className="min-w-full divide-y divide-slate-800 text-left text-xs">
          <thead className="bg-slate-950/90 text-slate-400 uppercase tracking-wider text-[11px]">
            <tr>
              <th className="px-4 py-3 font-semibold">ID</th>
              <th className="px-4 py-3 font-semibold">Timestamp</th>
              <th className="px-4 py-3 font-semibold">Client Address</th>
              <th className="px-4 py-3 font-semibold">Message</th>
              <th className="px-4 py-3 font-semibold">Selected Server</th>
              <th className="px-4 py-3 font-semibold">Response</th>
              <th className="px-4 py-3 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70 bg-slate-900/40">
            {isLoading ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                  Loading request logs...
                </td>
              </tr>
            ) : !logs || logs.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                  No requests logged yet. Use the Client Simulator above or run
                  backend/client.py.
                </td>
              </tr>
            ) : (
              logs.map((log) => {
                const isSuccess = log.status === "SUCCESS";
                return (
                  <tr
                    key={log.id}
                    className="hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="px-4 py-3 font-mono text-slate-300 whitespace-nowrap">
                      #{log.id}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-400 whitespace-nowrap">
                      {log.timestamp}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-400 whitespace-nowrap">
                      {log.client_address || "—"}
                    </td>
                    <td className="px-4 py-3 text-slate-200 max-w-[180px] truncate">
                      {log.request_message || "—"}
                    </td>
                    <td className="px-4 py-3 font-mono whitespace-nowrap">
                      <span
                        className={
                          log.selected_server && log.selected_server !== "None"
                            ? "text-cyan-300 font-medium"
                            : "text-slate-500"
                        }
                      >
                        {log.selected_server || "None"}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-300 max-w-[260px] truncate">
                      {log.response}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                          isSuccess
                            ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                            : "bg-rose-500/15 text-rose-300 border-rose-500/35"
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
