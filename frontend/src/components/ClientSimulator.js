"use client";

import { useState } from "react";
import { simulateRequest } from "../lib/api";

export default function ClientSimulator({ apiDisconnected, onRequestSent }) {
  const [message, setMessage] = useState("Hello from Dashboard Client");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState(null);
  const [lastResult, setLastResult] = useState(null);

  const handleSend = async (count) => {
    const trimmed = message.trim();
    if (!trimmed) {
      setError("Please enter a client message before sending.");
      return;
    }

    setIsSending(true);
    setError(null);

    try {
      const { data } = await simulateRequest(trimmed, count);
      setLastResult(count === 1 ? { type: "single", payload: data } : { type: "batch", payload: data });
      if (onRequestSent) {
        await onRequestSent();
      }
    } catch (err) {
      setError(err.message || "Failed to send request.");
      setLastResult(null);
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    handleSend(1);
  };

  return (
    <section
      aria-label="Client Request Simulator"
      className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 flex flex-col justify-between"
    >
      <div>
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-white">Client Simulator</h2>
          <p className="text-xs text-slate-400">
            Send real TCP requests through Load Balancer port 9000 via POST /api/simulate
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label
              htmlFor="client-message"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Client Request Message
            </label>
            <input
              id="client-message"
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Type a message (e.g., Request from Student Client)"
              disabled={isSending}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-500 focus:outline-none px-3.5 py-2.5 text-sm text-white placeholder-slate-500"
            />
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="submit"
              disabled={isSending || apiDisconnected}
              className="flex-1 min-w-[140px] px-4 py-2.5 rounded-xl text-sm font-semibold bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed text-white transition"
            >
              {isSending ? "Sending..." : "Send Request"}
            </button>

            <button
              type="button"
              onClick={() => handleSend(5)}
              disabled={isSending || apiDisconnected}
              className="px-4 py-2.5 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed text-white transition"
            >
              {isSending ? "Sending..." : "Send 5 Requests"}
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-4 rounded-xl bg-rose-500/15 border border-rose-500/40 p-3 text-xs text-rose-200">
            <p className="font-semibold text-rose-300 mb-0.5">Request Error</p>
            <p>{error}</p>
          </div>
        )}

        {lastResult && lastResult.type === "single" && (
          <div
            className={`mt-4 rounded-xl border p-4 text-xs space-y-2 ${
              lastResult.payload.status === "SUCCESS"
                ? "bg-emerald-500/10 border-emerald-500/35"
                : "bg-rose-500/10 border-rose-500/35"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white">
                Latest Response
                {lastResult.payload.request_id
                  ? ` (#${lastResult.payload.request_id})`
                  : ""}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  lastResult.payload.status === "SUCCESS"
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-rose-500/20 text-rose-300"
                }`}
              >
                {lastResult.payload.status}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Selected Backend</span>
              <span className="font-mono font-semibold text-cyan-300">
                {lastResult.payload.selected_server}
              </span>
            </div>
            <div className="rounded-lg bg-slate-950/90 border border-slate-800 p-2.5 font-mono text-slate-200 break-words">
              {lastResult.payload.response}
            </div>
          </div>
        )}

        {lastResult && lastResult.type === "batch" && (
          <div className="mt-4 rounded-xl bg-slate-950/90 border border-slate-800 p-4 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white">
                Batch Result ({lastResult.payload.count} requests)
              </span>
              <span className="font-mono text-slate-300">
                <span className="text-emerald-400">
                  {lastResult.payload.successful} OK
                </span>{" "}
                /{" "}
                <span className="text-rose-400">
                  {lastResult.payload.failed} FAILED
                </span>
              </span>
            </div>
            <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
              {(lastResult.payload.results || []).map((item, idx) => (
                <div
                  key={item.request_id || idx}
                  className="flex items-center justify-between gap-2 rounded-lg bg-slate-900 px-2.5 py-1.5 font-mono"
                >
                  <span className="text-cyan-300 shrink-0">
                    {item.selected_server}
                  </span>
                  <span className="text-slate-300 truncate flex-1">
                    {item.response}
                  </span>
                  <span
                    className={
                      item.status === "SUCCESS"
                        ? "text-emerald-400 shrink-0"
                        : "text-rose-400 shrink-0"
                    }
                  >
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <p className="mt-4 text-[11px] text-slate-500">
        Tip: Stop one backend server above and send requests to watch automatic
        Round Robin failover in real time.
      </p>
    </section>
  );
}
