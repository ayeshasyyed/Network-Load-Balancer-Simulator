"use client";

import { useCallback, useEffect, useState } from "react";
import Header from "../components/Header";
import ServerStatusCards from "../components/ServerStatusCards";
import StatsCards from "../components/StatsCards";
import DistributionChart from "../components/DistributionChart";
import ClientSimulator from "../components/ClientSimulator";
import RequestLogsTable from "../components/RequestLogsTable";
import {
  API_BASE_URL,
  fetchHealth,
  fetchLogs,
  fetchServers,
  fetchStats,
  startBackendServer,
  stopBackendServer,
} from "../lib/api";

const REFRESH_INTERVAL_MS = 2500;

export default function DashboardPage() {
  const [health, setHealth] = useState(null);
  const [servers, setServers] = useState([]);
  const [stats, setStats] = useState(null);
  const [logs, setLogs] = useState([]);
  const [logLimit, setLogLimit] = useState(25);

  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastUpdated, setLastUpdated] = useState("");
  const [apiError, setApiError] = useState(null);

  const [actionLoading, setActionLoading] = useState(null);
  const [actionError, setActionError] = useState(null);

  const loadDashboardData = useCallback(
    async (showSpinner = false) => {
      if (showSpinner) {
        setIsRefreshing(true);
      }

      try {
        const [healthData, serversData, statsData, logsData] =
          await Promise.all([
            fetchHealth(),
            fetchServers(),
            fetchStats(),
            fetchLogs(logLimit),
          ]);

        setHealth(healthData);
        setServers(serversData.servers || []);
        setStats(statsData);
        setLogs(logsData.logs || []);
        setApiError(null);
        setLastUpdated(new Date().toLocaleTimeString());
      } catch (err) {
        setApiError(
          err.message || `Unable to reach Flask API at ${API_BASE_URL}.`
        );
      } finally {
        setIsInitialLoading(false);
        setIsRefreshing(false);
      }
    },
    [logLimit]
  );

  useEffect(() => {
    loadDashboardData(true);
  }, [loadDashboardData]);

  useEffect(() => {
    if (!autoRefresh) {
      return undefined;
    }
    const timer = setInterval(() => {
      loadDashboardData(false);
    }, REFRESH_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [autoRefresh, loadDashboardData]);

  const handleStartServer = async (serverId) => {
    setActionLoading(serverId);
    setActionError(null);
    try {
      await startBackendServer(serverId);
      await loadDashboardData(false);
    } catch (err) {
      setActionError(err.message || `Could not start Server ${serverId}.`);
    } finally {
      setActionLoading(null);
    }
  };

  const handleStopServer = async (serverId) => {
    setActionLoading(serverId);
    setActionError(null);
    try {
      await stopBackendServer(serverId);
      await loadDashboardData(false);
    } catch (err) {
      setActionError(err.message || `Could not stop Server ${serverId}.`);
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <Header
        health={health}
        apiError={apiError}
        isRefreshing={isRefreshing}
        autoRefresh={autoRefresh}
        lastUpdated={lastUpdated}
        onToggleAutoRefresh={() => setAutoRefresh((prev) => !prev)}
        onManualRefresh={() => loadDashboardData(true)}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {apiError && (
          <div
            role="alert"
            className="rounded-2xl bg-rose-500/10 border border-rose-500/40 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
          >
            <div>
              <h2 className="text-sm font-semibold text-rose-300">
                Flask API Connection Error
              </h2>
              <p className="text-xs text-rose-200/90 mt-1">{apiError}</p>
              <p className="text-xs font-mono text-slate-400 mt-1.5">
                Start API: source venv/bin/activate &amp;&amp; python backend/app.py
              </p>
            </div>
            <button
              type="button"
              onClick={() => loadDashboardData(true)}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white shrink-0 transition"
            >
              Retry Connection
            </button>
          </div>
        )}

        <ServerStatusCards
          servers={servers}
          distribution={stats?.distribution}
          logs={logs}
          actionLoading={actionLoading}
          actionError={actionError}
          apiDisconnected={Boolean(apiError)}
          onStartServer={handleStartServer}
          onStopServer={handleStopServer}
        />

        <StatsCards stats={stats} isLoading={isInitialLoading} />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <DistributionChart
            distribution={stats?.distribution}
            isLoading={isInitialLoading}
          />
          <ClientSimulator
            apiDisconnected={Boolean(apiError)}
            onRequestSent={() => loadDashboardData(false)}
          />
        </div>

        <RequestLogsTable
          logs={logs}
          limit={logLimit}
          isLoading={isInitialLoading}
          onLimitChange={setLogLimit}
        />
      </main>

      <footer className="border-t border-slate-800/80 py-4 text-center text-xs text-slate-500">
        Network Load Balancer Simulator &bull; Dashboard &rarr; Flask API (
        {API_BASE_URL}) &rarr; TCP Load Balancer (127.0.0.1:9000)
      </footer>
    </div>
  );
}
