# System Architecture — Network Load Balancer Simulator

This document explains how all components of the **Network Load Balancer Simulator** work together, how TCP packets flow through the system, and how data is stored and displayed.

---

## 1. High-Level Architecture Diagram

```mermaid
flowchart LR
    UI["Next.js Dashboard\n(http://localhost:3000)"]
    CLI["CLI Client Simulator\n(backend/client.py)"]
    API["Flask REST API\n(127.0.0.1:5000)"]
    LB["Round Robin TCP Load Balancer\n(127.0.0.1:9000)"]
    HC["Health Checker\n(backend/health_checker.py)"]
    DB[("SQLite Database\nbackend/load_balancer.db")]
    S1["Backend Server 1\n(127.0.0.1:9001)"]
    S2["Backend Server 2\n(127.0.0.1:9002)"]
    S3["Backend Server 3\n(127.0.0.1:9003)"]

    UI -->|"HTTP/JSON (CORS)"| API
    API -->|"TCP Request"| LB
    CLI -->|"TCP Request"| LB
    LB -->|"Forward TCP"| S1
    LB -->|"Forward TCP"| S2
    LB -->|"Forward TCP"| S3
    HC -->|"HEALTH_CHECK"| S1
    HC -->|"HEALTH_CHECK"| S2
    HC -->|"HEALTH_CHECK"| S3
    LB -->|"Write Logs & Health"| DB
    HC -->|"Write Health"| DB
    API -->|"Read Stats/Logs & Sync Health"| DB
```

---

## 2. Port Map

| Service | Protocol | Host & Port | Role |
|---|---|---|---|
| Next.js Frontend | HTTP | `localhost:3000` | Web dashboard for monitoring & simulation |
| Flask REST API | HTTP/JSON | `127.0.0.1:5000` | Bridge between UI, SQLite database, and TCP layer |
| Load Balancer | Raw TCP | `127.0.0.1:9000` | Receives client requests and forwards via Round Robin |
| Backend Server 1 | Raw TCP | `127.0.0.1:9001` | Processes forwarded requests, replies `Hello from Backend Server 1!` |
| Backend Server 2 | Raw TCP | `127.0.0.1:9002` | Processes forwarded requests, replies `Hello from Backend Server 2!` |
| Backend Server 3 | Raw TCP | `127.0.0.1:9003` | Processes forwarded requests, replies `Hello from Backend Server 3!` |

---

## 3. Request Flow (End-to-End Sequence)

```mermaid
sequenceDiagram
    participant C as Client (CLI or Dashboard)
    participant A as Flask API (:5000)
    participant LB as Load Balancer (:9000)
    participant B as Selected Backend (:9001-9003)
    participant DB as SQLite (load_balancer.db)

    C->>A: POST /api/simulate {"message": "Hello"}
    A->>LB: TCP Connect + Send "Hello"
    LB->>LB: Select next ONLINE server (Round Robin)
    LB->>B: TCP Connect + Forward "Hello"
    B-->>LB: Reply "Hello from Backend Server X!"
    LB-->>A: Return Backend Reply
    LB->>DB: INSERT into request_logs (SUCCESS)
    A->>DB: Read logged request_id & details
    A-->>C: HTTP 200 JSON {selected_server, response, status}
```

*(When using `backend/client.py`, the client connects directly to the Load Balancer on port `9000`, skipping the Flask API layer.)*

---

## 4. Core Networking Mechanisms

### 4.1 Round Robin Algorithm (`backend/load_balancer.py`)
- Maintains a circular pointer `current_server` initialized to `0`.
- On each incoming request, it picks `BACKENDS[current_server]` and advances `current_server = (current_server + 1) % len(BACKENDS)`.
- With all 3 servers healthy, requests follow the exact sequence: **Server 1 → Server 2 → Server 3 → Server 1 → ...**

### 4.2 Health Monitoring & Failover
- **Proactive monitoring:** A background daemon thread in `load_balancer.py` (every 2 seconds) and `health_checker.py` (every 3 seconds) open a TCP socket to each backend server, send `"HEALTH_CHECK"`, and expect `"OK"`.
- **Skipping offline servers:** Before opening a connection to forward client data, `load_balancer.py` checks its thread-safe `server_status` map. Any server marked `OFFLINE` is skipped immediately.
- **Reactive failover:** If a server crashes in the short window *between* health checks, the `OSError` (`ConnectionRefusedError` / timeout) is caught, that server is immediately marked `OFFLINE` in memory and in SQLite, and the loop moves on to the next healthy server so the client still receives a valid response.
- **Complete outage handling:** If all 3 servers are offline, the load balancer returns `"503 Service Unavailable: All backend servers are offline"` and logs the request as `FAILED`.
- **Automatic recovery:** Once a stopped server is started again, the next health check receives `"OK"`, updates its status to `ONLINE`, and Round Robin automatically includes it again.
- **Safe socket restarts (`SO_REUSEADDR`):** All TCP servers (`9000–9003`) enable `socket.SO_REUSEADDR` so they can be stopped and restarted immediately on Linux without hitting `TIME_WAIT` (`Address already in use`) errors.

---

## 5. SQLite Database Schema (`backend/load_balancer.db`)

SQLite is configured with **WAL (Write-Ahead Logging)** mode (`PRAGMA journal_mode=WAL;`) so the load balancer, health checker, and Flask API can safely read and write concurrently without database lock errors.

### Table 1: `request_logs`
| Column | Type | Description |
|---|---|---|
| `id` | `INTEGER PRIMARY KEY AUTOINCREMENT` | Unique request ID |
| `timestamp` | `TEXT NOT NULL` | Local timestamp (`YYYY-MM-DD HH:MM:SS`) |
| `client_address` | `TEXT` | Source `IP:ephemeral_port` of the TCP client |
| `request_message` | `TEXT` | Message sent by the client |
| `selected_server` | `TEXT` | `Server 1`, `Server 2`, `Server 3`, or `None` |
| `response` | `TEXT NOT NULL` | Backend reply or 503 error message |
| `status` | `TEXT NOT NULL` | `SUCCESS` or `FAILED` |

### Table 2: `server_health`
| Column | Type | Description |
|---|---|---|
| `server_name` | `TEXT PRIMARY KEY` | `Server 1`, `Server 2`, or `Server 3` |
| `host` | `TEXT NOT NULL` | Server IP (`127.0.0.1`) |
| `port` | `INTEGER NOT NULL` | Server port (`9001`, `9002`, or `9003`) |
| `status` | `TEXT NOT NULL` | `ONLINE` or `OFFLINE` |
| `last_checked` | `TEXT NOT NULL` | Timestamp of the most recent health probe |

---

## 6. Frontend Dashboard Design (`frontend/`)

- **Auto-refresh polling:** Fetches `/api/health`, `/api/servers`, `/api/stats`, and `/api/logs` in parallel every **2.5 seconds** (can be paused or triggered manually).
- **Zero hardcoded/fake data:** Every badge, counter, Recharts bar, and table row comes directly from live Flask API responses.
- **Graceful error handling:** If the Flask API stops, the header switches to `API DISCONNECTED`, server badges switch to neutral `UNKNOWN` (preventing stale green statuses), and an error banner provides a `Retry Connection` button.
