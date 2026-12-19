"use client";

export default function StatsCards({ stats, isLoading }) {
  const total = stats?.total_requests ?? 0;
  const successful = stats?.successful_requests ?? 0;
  const failed = stats?.failed_requests ?? 0;
  const successRate = stats?.success_rate ?? 0;

  const cards = [
    {
      label: "Total Requests",
      value: isLoading ? "—" : total.toLocaleString(),
      subtext: "All TCP requests logged in SQLite",
      accent: "text-cyan-400",
      border: "border-cyan-500/20",
    },
    {
      label: "Successful Requests",
      value: isLoading ? "—" : successful.toLocaleString(),
      subtext: "Handled by online backend servers",
      accent: "text-emerald-400",
      border: "border-emerald-500/20",
    },
    {
      label: "Failed Requests",
      value: isLoading ? "—" : failed.toLocaleString(),
      subtext: "503 errors when all servers offline",
      accent: "text-rose-400",
      border: "border-rose-500/20",
    },
    {
      label: "Success Rate",
      value: isLoading ? "—" : `${successRate.toFixed(2)}%`,
      subtext: "Successful / total requests",
      accent: "text-indigo-400",
      border: "border-indigo-500/20",
      showBar: true,
    },
  ];

  return (
    <section aria-label="Load Balancer Statistics">
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-white">
          Load Balancer Statistics
        </h2>
        <p className="text-xs text-slate-400">
          Live metrics queried from SQLite via GET /api/stats
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((card) => (
          <div
            key={card.label}
            className={`rounded-2xl bg-slate-900/80 border ${card.border} p-5`}
          >
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              {card.label}
            </p>
            <p className={`text-3xl font-bold font-mono mt-2 ${card.accent}`}>
              {card.value}
            </p>
            {card.showBar && !isLoading && (
              <div className="mt-3 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, successRate))}%` }}
                />
              </div>
            )}
            <p className="text-xs text-slate-500 mt-2">{card.subtext}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
