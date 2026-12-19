"use client";

import { useEffect, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";

const BAR_COLORS = ["#06b6d4", "#6366f1", "#10b981"];

export default function DistributionChart({ distribution, isLoading }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const chartData =
    distribution && distribution.length > 0
      ? distribution
      : [
          { server: "Server 1", port: 9001, requests: 0 },
          { server: "Server 2", port: 9002, requests: 0 },
          { server: "Server 3", port: 9003, requests: 0 },
        ];

  const totalHandled = chartData.reduce((sum, item) => sum + item.requests, 0);

  return (
    <section
      aria-label="Request Distribution Chart"
      className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 flex flex-col justify-between"
    >
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-white">
            Request Distribution
          </h2>
          <p className="text-xs text-slate-400">
            Successful requests handled by each backend server
          </p>
        </div>
        <span className="text-xs font-mono text-slate-400 bg-slate-950 border border-slate-800 px-2.5 py-1 rounded-lg">
          Total: {totalHandled}
        </span>
      </div>

      <div className="h-64 w-full">
        {isLoading || !mounted ? (
          <div className="h-full w-full flex items-center justify-center text-sm text-slate-500">
            Loading chart...
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              margin={{ top: 10, right: 16, left: 0, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis
                dataKey="server"
                stroke="#94a3b8"
                tick={{ fill: "#cbd5e1", fontSize: 12 }}
              />
              <YAxis
                allowDecimals={false}
                stroke="#94a3b8"
                tick={{ fill: "#cbd5e1", fontSize: 12 }}
              />
              <Tooltip
                cursor={{ fill: "rgba(51, 65, 85, 0.35)" }}
                contentStyle={{
                  backgroundColor: "#0f172a",
                  border: "1px solid #334155",
                  borderRadius: "0.75rem",
                  color: "#f8fafc",
                  fontSize: "12px",
                }}
                formatter={(value) => [`${value} requests`, "Handled"]}
              />
              <Bar dataKey="requests" radius={[8, 8, 0, 0]} maxBarSize={68}>
                {chartData.map((entry, idx) => (
                  <Cell
                    key={entry.server}
                    fill={BAR_COLORS[idx % BAR_COLORS.length]}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="mt-4 pt-4 border-t border-slate-800/80 grid grid-cols-3 gap-3">
        {chartData.map((item, idx) => {
          const share =
            totalHandled > 0
              ? ((item.requests / totalHandled) * 100).toFixed(1)
              : "0.0";
          return (
            <div
              key={item.server}
              className="rounded-xl bg-slate-950/70 border border-slate-800/80 p-3 text-center"
            >
              <div className="flex items-center justify-center gap-1.5 text-xs text-slate-300 font-medium">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: BAR_COLORS[idx % BAR_COLORS.length] }}
                />
                {item.server}
              </div>
              <p className="text-lg font-mono font-bold text-white mt-1">
                {item.requests}
              </p>
              <p className="text-[11px] font-mono text-slate-400">{share}% share</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
