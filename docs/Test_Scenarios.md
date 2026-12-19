# Test Scenarios — Network Load Balancer Simulator

Use these step-by-step test scenarios to verify every feature of the simulator or demonstrate the system during your project presentation/viva.

---

## Prerequisites

Make sure all services are running in separate terminals from the project root:
- Backend Server 1 (`backend/backend_server.py` on port `9001`)
- Backend Server 2 (`backend/backend_server2.py` on port `9002`)
- Backend Server 3 (`backend/backend_server3.py` on port `9003`)
- Load Balancer (`backend/load_balancer.py` on port `9000`)
- Flask REST API (`backend/app.py` on port `5000`)
- Next.js Dashboard (`cd frontend && npm run dev` on `http://localhost:3000`)

---

## Scenario 1: Normal Round Robin Load Balancing

**Objective:** Confirm requests are distributed evenly across all three healthy backend servers.

**Steps:**
1. Open `http://localhost:3000` and verify the header badge shows **`HEALTHY (3/3 ONLINE)`** and all 3 server cards show green **`ONLINE`**.
2. Run the CLI client:
   ```bash
   source venv/bin/activate && python backend/client.py
   ```
   *(Or use the dashboard **Client Simulator** and click **Send 5 Requests**.)*

**Expected Result:**
- Responses cycle evenly across `Backend Server 1`, `Backend Server 2`, and `Backend Server 3`.
- Total Requests, Successful Requests, the Recharts Request Distribution bar chart, and the Request Logs table all update automatically within 2.5 seconds.

---

## Scenario 2: Single Backend Server Failure & Automatic Failover

**Objective:** Verify that stopping one backend server causes zero failed client requests and that offline servers are skipped.

**Steps:**
1. Click **Stop Server** on **Server 2** in the dashboard (or press `Ctrl+C` in Server 2's terminal).
2. Wait 2–3 seconds and observe the dashboard.
3. Run `python backend/client.py` (or click **Send 5 Requests** in the Client Simulator).

**Expected Result:**
- Server 2 card changes to red **`OFFLINE`**.
- Header status changes to amber **`DEGRADED (2/3 ONLINE)`**.
- Load Balancer logs `[Health] Server 2 (127.0.0.1:9002) went OFFLINE` and skips Server 2.
- All client requests succeed (`HTTP 200` / `SUCCESS`) and alternate only between **Server 1** and **Server 3**.

---

## Scenario 3: Automatic Server Recovery

**Objective:** Verify that restarting a stopped server automatically restores it to the Round Robin pool without restarting the Load Balancer.

**Steps:**
1. Click **Start Server** on **Server 2** in the dashboard (or run `python backend/backend_server2.py`).
2. Wait ~2.5 seconds for the background health monitor to detect recovery.
3. Send 6 requests from the Client Simulator or `python backend/client.py`.

**Expected Result:**
- Server 2 restarts cleanly without `Address already in use` (thanks to `SO_REUSEADDR`).
- Server 2 card changes back to green **`ONLINE`** and header returns to **`HEALTHY (3/3 ONLINE)`**.
- Load Balancer logs `[Health] Server 2 (127.0.0.1:9002) back ONLINE`.
- Requests distribute across all three servers (`Server 1`, `Server 2`, `Server 3`) again.

---

## Scenario 4: Multiple Server Failure (2 of 3 Offline)

**Objective:** Verify the system continues operating reliably with only one healthy backend server remaining.

**Steps:**
1. Stop both **Server 2** and **Server 3**.
2. Wait 2–3 seconds.
3. Send 5 requests via the Client Simulator or `python backend/client.py`.

**Expected Result:**
- Header shows **`DEGRADED (1/3 ONLINE)`**; Server 2 and Server 3 show red **`OFFLINE`**; Server 1 shows green **`ONLINE`**.
- All 5 requests succeed and are handled by **Server 1**.

---

## Scenario 5: Complete Backend Outage (`503 Service Unavailable`)

**Objective:** Verify graceful error handling and failed request logging when all backend servers are down.

**Steps:**
1. Stop **Server 1**, **Server 2**, and **Server 3**.
2. Wait 2–3 seconds.
3. Click **Send Request** in the Client Simulator (or test via `curl`):
   ```bash
   curl -i -X POST http://127.0.0.1:5000/api/simulate \
     -H "Content-Type: application/json" \
     -d '{"message": "Outage Test"}'
   ```

**Expected Result:**
- Header shows **`SYSTEM OFFLINE`** and all 3 cards show red **`OFFLINE`**.
- API returns **`HTTP 503`** with `"status": "FAILED"`, `"selected_server": "None"`, and `"503 Service Unavailable: All backend servers are offline"`.
- **Failed Requests** count increases and **Success Rate** recalculates accurately.
- Request Logs table shows the new row with a red **`FAILED`** badge.

---

## Scenario 6: Flask API Disconnection & Reconnection

**Objective:** Verify the dashboard handles backend API downtime gracefully without crashing or showing stale statuses.

**Steps:**
1. Stop `backend/app.py` (`Ctrl+C` in Terminal 6).
2. Wait 2–3 seconds while viewing `http://localhost:3000`.
3. Restart `backend/app.py` (`python backend/app.py`).
4. Wait 2–3 seconds (or click **Retry Connection**).

**Expected Result:**
- While API is down: header shows **`API DISCONNECTED`**, a red **Flask API Connection Error** banner appears with a **Retry Connection** button, server badges switch to neutral **`UNKNOWN`**, and action buttons are disabled.
- After API restarts: dashboard reconnects automatically, error banner disappears, and live `ONLINE`/`OFFLINE` statuses and stats reappear.

---

## Scenario 7: Invalid API Input Validation

**Objective:** Confirm the Flask API rejects malformed requests with proper HTTP status codes.

**Steps:**
```bash
# Missing message field -> expects HTTP 400
curl -i -X POST http://127.0.0.1:5000/api/simulate \
  -H "Content-Type: application/json" -d '{}'

# Invalid limit query parameter -> expects HTTP 400
curl -i "http://127.0.0.1:5000/api/logs?limit=abc"

# Unknown endpoint -> expects HTTP 404
curl -i http://127.0.0.1:5000/api/unknown
```

**Expected Result:**
- Each invalid call returns clean JSON `{"error": "..."}` with the matching HTTP `400` or `404` status code.

---

## Scenario 8: SQLite Database Verification

**Objective:** Confirm dashboard numbers match the underlying SQLite database `backend/load_balancer.db`.

**Steps:**
```bash
source venv/bin/activate
python -c "
import sys, json
sys.path.insert(0, 'backend')
import database
print('Health:', json.dumps(database.get_server_health(), indent=2))
print('Stats:', json.dumps(database.get_stats(), indent=2))
print('Latest 5 Logs:', json.dumps(database.get_request_logs(5), indent=2))
"
```

**Expected Result:**
- `total_requests`, `successful_requests`, `failed_requests`, and per-server `distribution` match the dashboard KPI cards and chart exactly.
- `server_health` matches the `ONLINE`/`OFFLINE` badges shown on the dashboard.
