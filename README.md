# Network Load Balancer Simulator

A beginner-friendly Computer Networks project demonstrating a **Layer 4 TCP Round Robin Load Balancer** with automatic health monitoring, fault tolerance and failover, SQLite request logging, a Flask REST API, and a real-time Next.js monitoring dashboard.

---

## Features

- **Three Independent TCP Backend Servers** running on ports `9001`, `9002`, and `9003`.
- **Round Robin TCP Load Balancer** on port `9000` that distributes incoming client requests equally among healthy backend servers.
- **Automatic Health Monitoring** that continuously probes all backend servers (`HEALTH_CHECK` → `OK`) and detects failures and recoveries automatically.
- **Fault Tolerance & Failover** that skips offline servers, redirects traffic immediately if a backend goes down mid-request, and returns `503 Service Unavailable` only when all 3 servers are offline.
- **SQLite Request & Health Logging** (`backend/load_balancer.db`) recording every request's ID, timestamp, client address, message, selected server, response, and status (`SUCCESS`/`FAILED`).
- **Flask REST API** on port `5000` exposing real-time health, server list, statistics, request logs, client simulation, and safe start/stop server controls.
- **Next.js + Tailwind CSS + Recharts Dashboard** on port `3000` with live auto-refreshing status cards, KPI metrics, distribution bar chart, interactive client simulator, and request logs table.

---

## Project Structure

```text
Network-Load-Balancer-Simulator/
├── README.md                       # Project overview and quickstart guide
├── start.sh                        # One-command Ubuntu startup script (all services + logs)
├── stop.sh                         # Safe stop script (stops only project services)
├── logs/                           # Runtime logs created by start.sh
├── backend/
│   ├── backend_server.py           # TCP Backend Server 1 (port 9001)
│   ├── backend_server2.py          # TCP Backend Server 2 (port 9002)
│   ├── backend_server3.py          # TCP Backend Server 3 (port 9003)
│   ├── load_balancer.py            # Round Robin TCP Load Balancer (port 9000)
│   ├── health_checker.py           # Standalone continuous health monitor
│   ├── client.py                   # CLI TCP client simulator (sends 9 requests)
│   ├── database.py                 # SQLite database initialization & query helpers
│   ├── app.py                      # Flask REST API (port 5000)
│   ├── requirements.txt            # Python dependencies (Flask)
│   └── load_balancer.db            # SQLite database (auto-created at runtime)
├── frontend/
│   ├── package.json                # Next.js, React, Tailwind CSS, Recharts
│   └── src/
│       ├── app/                    # Next.js App Router layout, styles, main page
│       ├── components/             # Header, ServerStatusCards, StatsCards, DistributionChart, ClientSimulator, RequestLogsTable
│       └── lib/api.js              # Flask REST API client
└── docs/
    ├── Architecture.md             # System architecture, TCP flow, DB schema & API docs
    ├── Wireshark_Guide.md          # Step-by-step Wireshark packet capture & TCP analysis
    ├── Test_Scenarios.md           # Step-by-step manual & failure/recovery test cases
    ├── Viva_Questions.md           # Computer Networks viva questions & clear answers
    └── PHASE_6_TEST_REPORT.md      # Full integration test results
```

---

## Prerequisites (Ubuntu Linux)

- **Python 3.12** with virtual environment (`venv`)
- **Node.js 18+ & npm** (for the Next.js dashboard)
- **Wireshark** (optional, for packet capture demonstration)

---

## Installation & Setup

### 1. Backend Setup (Python Virtual Environment)

```bash
cd /home/asho/Projects/Network-Load-Balancer-Simulator
source venv/bin/activate
pip install -r backend/requirements.txt
```

### 2. Frontend Setup (Next.js Dashboard)

```bash
cd /home/asho/Projects/Network-Load-Balancer-Simulator/frontend
npm install
```

---

## How to Run the Complete Project

### Option 1: One-Command Startup (Recommended on Ubuntu)

From the project root (`/home/asho/Projects/Network-Load-Balancer-Simulator`):

```bash
./start.sh
```

What `./start.sh` does automatically:
- Activates `venv` and installs missing Python packages from `backend/requirements.txt` if needed.
- Installs `frontend/node_modules` if missing.
- Starts Backend Servers 1–3 (`9001–9003`), Load Balancer (`9000`), Health Checker, Flask REST API (`5000`), and the Next.js Dashboard.
- Handles occupied ports safely (if port `3000` is in use, automatically runs on port `3001`, or force port `3001` with `FRONTEND_PORT=3001 ./start.sh`).
- Saves per-service logs inside `logs/` for easy debugging.

To stop all services started by this project (without touching unrelated processes):

```bash
./stop.sh
```

### Option 2: Run Each Component Manually in Separate Terminals

Open separate terminals from the project root directory (`/home/asho/Projects/Network-Load-Balancer-Simulator`):

#### Terminal 1 — Backend Server 1 (Port `9001`)
```bash
source venv/bin/activate && python backend/backend_server.py
```

#### Terminal 2 — Backend Server 2 (Port `9002`)
```bash
source venv/bin/activate && python backend/backend_server2.py
```

#### Terminal 3 — Backend Server 3 (Port `9003`)
```bash
source venv/bin/activate && python backend/backend_server3.py
```

#### Terminal 4 — Round Robin Load Balancer (Port `9000`)
```bash
source venv/bin/activate && python backend/load_balancer.py
```

#### Terminal 5 — Standalone Health Checker (Optional)
```bash
source venv/bin/activate && python backend/health_checker.py
```

#### Terminal 6 — Flask REST API (Port `5000`)
```bash
source venv/bin/activate && python backend/app.py
```

#### Terminal 7 — Next.js Dashboard (Port `3000`, or Port `3001` if `3000` is busy)
```bash
cd frontend && npx next dev -p 3001
```

Now open **http://localhost:3001** (or `http://localhost:3000` if started on `3000`) in your browser.

### Optional CLI Client Test (Terminal 8)
```bash
source venv/bin/activate && python backend/client.py
```

---

## REST API Quick Reference (`http://127.0.0.1:5000`)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Overall system health (`HEALTHY`, `DEGRADED`, `OFFLINE`) + all 3 servers |
| `GET` | `/api/servers` | Individual details (IP, port, status, last checked) for Servers 1–3 |
| `GET` | `/api/stats` | Total, successful, failed requests, success rate, and server distribution |
| `GET` | `/api/logs?limit=25` | Most recent request logs from SQLite (limit `1–500`) |
| `POST` | `/api/simulate` | Send JSON `{"message": "...", "count": 1}` through port `9000` |
| `POST` | `/api/servers/<id>/start` | Safely start Backend Server `1`, `2`, or `3` |
| `POST` | `/api/servers/<id>/stop` | Safely stop Backend Server `1`, `2`, or `3` |

---

## Documentation Guides

- **System Architecture & Design:** [docs/Architecture.md](docs/Architecture.md)
- **Wireshark Packet Capture Guide:** [docs/Wireshark_Guide.md](docs/Wireshark_Guide.md)
- **Test Scenarios & Verification:** [docs/Test_Scenarios.md](docs/Test_Scenarios.md)
- **Viva Questions & Answers:** [docs/Viva_Questions.md](docs/Viva_Questions.md)
- **Phase 6 Integration Test Report:** [docs/PHASE_6_TEST_REPORT.md](docs/PHASE_6_TEST_REPORT.md)
