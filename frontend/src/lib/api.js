const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

async function requestJson(path, options = {}) {
  const url = `${API_BASE_URL}${path}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);

  const headers = { ...(options.headers || {}) };
  if (options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  let response;
  try {
    response = await fetch(url, {
      cache: "no-store",
      signal: controller.signal,
      ...options,
      headers,
    });
  } catch (_networkError) {
    throw new Error(
      `Cannot connect to Flask API at ${API_BASE_URL}. Make sure backend/app.py is running.`
    );
  } finally {
    clearTimeout(timeoutId);
  }

  let data = null;
  try {
    data = await response.json();
  } catch (_parseError) {
    data = null;
  }

  return { ok: response.ok, status: response.status, data };
}

export async function fetchHealth() {
  const res = await requestJson("/api/health");
  if (!res.ok) {
    throw new Error(res.data?.error || `Health check failed (HTTP ${res.status})`);
  }
  return res.data;
}

export async function fetchServers() {
  const res = await requestJson("/api/servers");
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to load servers (HTTP ${res.status})`);
  }
  return res.data;
}

export async function fetchStats() {
  const res = await requestJson("/api/stats");
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to load statistics (HTTP ${res.status})`);
  }
  return res.data;
}

export async function fetchLogs(limit = 25) {
  const res = await requestJson(`/api/logs?limit=${encodeURIComponent(limit)}`);
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to load logs (HTTP ${res.status})`);
  }
  return res.data;
}

export async function simulateRequest(message, count = 1) {
  const res = await requestJson("/api/simulate", {
    method: "POST",
    body: JSON.stringify({ message, count }),
  });

  // Note: HTTP 503 still returns structured failure data (e.g., all servers offline)
  if ((!res.ok && res.status !== 503) || !res.data) {
    throw new Error(res.data?.error || `Simulation failed (HTTP ${res.status})`);
  }

  return { status: res.status, data: res.data };
}

export async function startBackendServer(serverId) {
  const res = await requestJson(`/api/servers/${serverId}/start`, {
    method: "POST",
  });
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to start Server ${serverId}`);
  }
  return res.data;
}

export async function stopBackendServer(serverId) {
  const res = await requestJson(`/api/servers/${serverId}/stop`, {
    method: "POST",
  });
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to stop Server ${serverId}`);
  }
  return res.data;
}

export { API_BASE_URL };
