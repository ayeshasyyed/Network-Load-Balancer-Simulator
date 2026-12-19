# Viva Questions & Answers — Network Load Balancer Simulator

A collection of common Computer Networks and project-specific viva questions with clear, beginner-friendly answers.

---

## Section 1: Load Balancing & Networking Fundamentals

### 1. What is a Network Load Balancer, and why is it needed?
A load balancer sits between clients and a pool of backend servers, distributing incoming network traffic across multiple servers. It improves **scalability** (no single server gets overloaded), **high availability** (if one server fails, traffic shifts to healthy servers), and **maintainability** (servers can be stopped and updated without taking the whole service offline).

### 2. Which OSI layer does your Load Balancer operate on?
Our load balancer (`backend/load_balancer.py`) operates at **Layer 4 (Transport Layer)** using TCP sockets (`socket.AF_INET`, `socket.SOCK_STREAM`). It routes raw TCP traffic based on IP addresses and port numbers (`9000` → `9001`, `9002`, `9003`) without needing to parse HTTP headers.

### 3. How does the Round Robin algorithm work in your project?
The load balancer keeps a list of the three backend servers and an index variable `current_server` starting at `0`. Each time a request arrives, it selects `BACKENDS[current_server]` and updates the index with modulo arithmetic:
```python
current_server = (current_server + 1) % len(BACKENDS)
```
This cycles evenly: `0 → 1 → 2 → 0 → 1 → 2` (Server 1 → Server 2 → Server 3).

### 4. What are other load balancing algorithms besides Round Robin?
- **Weighted Round Robin:** Assigns more requests to stronger servers with higher weights.
- **Least Connections:** Sends each new request to the server with the fewest active connections.
- **IP Hash:** Hashes the client's IP address so the same client consistently hits the same backend server (session persistence).
- **Least Response Time:** Routes to the server responding the fastest.

### 5. Why did you use TCP (`SOCK_STREAM`) instead of UDP (`SOCK_DGRAM`)?
TCP provides **reliable, ordered, connection-oriented delivery** with error checking, acknowledgments, and automatic retransmissions. For request/response client-server communication and health checks, we need guaranteed delivery and clear failure detection (`ConnectionRefusedError` / `RST`).

### 6. Explain the TCP Three-Way Handshake observed in Wireshark.
Before sending application data, TCP establishes a connection in three steps:
1. **SYN:** Client sends a synchronize packet with an initial sequence number.
2. **SYN-ACK:** Server acknowledges the client's SYN and sends its own sequence number.
3. **ACK:** Client acknowledges the server's SYN, and the connection becomes `ESTABLISHED`.

### 7. Why does a single client request create TWO TCP connections in Wireshark?
Our load balancer acts as a **TCP proxy**:
1. The client opens a TCP connection to the load balancer (`ephemeral_port → 9000`).
2. The load balancer opens a second TCP connection to the chosen backend server (`ephemeral_port → 9001/9002/9003`), forwards the message, receives the reply, and relays it back to the client.

---

## Section 2: Health Monitoring, Fault Tolerance & Linux Sockets

### 8. How does your health checker detect whether a backend server is ONLINE or OFFLINE?
Every 2 seconds (in `load_balancer.py`) and every 3 seconds (in `health_checker.py`), a TCP connection is opened to each backend port with a short timeout (`1.5–2s`), sends `"HEALTH_CHECK"`, and verifies the reply is `"OK"`. If the connection is refused, times out, or fails (`OSError`), the server is marked `OFFLINE`.

### 9. How does your Load Balancer guarantee requests are never sent to an offline server?
1. **Proactive skipping:** Before connecting to a backend, `forward_request()` checks `server_status` (protected by a `threading.Lock`). Any server marked `OFFLINE` is skipped immediately.
2. **Immediate failover:** If a server crashes *right between* two health check cycles, the `try/except OSError` block catches the error, immediately marks that server `OFFLINE` in memory and SQLite, and retries the next healthy server in the same request so the client still gets a successful response.

### 10. What happens if ALL three backend servers go offline?
After checking all 3 entries in `BACKENDS` and finding none available, `load_balancer.py` returns `"503 Service Unavailable: All backend servers are offline"` to the client and records the request in SQLite with `status = "FAILED"` and `selected_server = "None"`. The Flask API returns HTTP status code `503`.

### 11. How does automatic server recovery work?
Because the background health-check thread keeps probing every backend server continuously, as soon as a stopped server starts listening again and replies `"OK"` to `"HEALTH_CHECK"`, its status flips from `OFFLINE` back to `ONLINE`, and Round Robin automatically includes it again.

### 12. Why did you set `SO_REUSEADDR` on the server sockets?
When a TCP server closes an active connection on Linux, the kernel places the socket in the **`TIME_WAIT`** state for a short period (typically 60 seconds) to handle delayed packets. Without `SO_REUSEADDR`, restarting a backend server right after stopping it raises `OSError: [Errno 98] Address already in use`. Setting `SO_REUSEADDR` allows immediate, safe restarts on Ubuntu Linux.

### 13. What TCP flag appears in Wireshark when a backend server is stopped?
When a client or health checker sends a `SYN` packet to a closed port (e.g., `9002` when Server 2 is stopped), the Linux kernel immediately replies with a **`RST, ACK`** (TCP Reset) packet, which Python raises as `ConnectionRefusedError`.

### 14. Why do we capture on the `lo` (Loopback) interface in Wireshark?
All components communicate locally over `127.0.0.1` (`localhost`). Loopback packets never leave the computer's physical Wi-Fi/Ethernet NIC (`eth0`/`wlan0`) — they stay inside the Linux kernel's virtual loopback interface `lo`.

---

## Section 3: Database, REST API & Dashboard

### 15. Why did you choose SQLite, and what is WAL mode?
SQLite is built directly into Python (`sqlite3`), requires zero separate database server installation, and stores everything in a single portable file (`backend/load_balancer.db`). Enabling **WAL (Write-Ahead Logging)** mode (`PRAGMA journal_mode=WAL;`) allows `load_balancer.py`, `health_checker.py`, and `app.py` to read and write concurrently without locking each other out.

### 16. What tables are stored in `backend/load_balancer.db`?
1. **`request_logs`:** Stores `id`, `timestamp`, `client_address`, `request_message`, `selected_server`, `response`, and `status` (`SUCCESS`/`FAILED`).
2. **`server_health`:** Stores `server_name`, `host`, `port`, `status` (`ONLINE`/`OFFLINE`), and `last_checked`.

### 17. Why do we need a Flask REST API between the Next.js Dashboard and the TCP Load Balancer?
Web browsers cannot open raw TCP sockets directly (nor read local SQLite files directly). The Flask API on port `5000` provides HTTP/JSON endpoints (`/api/health`, `/api/servers`, `/api/stats`, `/api/logs`, `/api/simulate`, and `/api/servers/<id>/{start,stop}`) that bridge the browser to SQLite and the TCP load balancer.

### 18. What is CORS, and why did you configure it in `backend/app.py`?
**CORS (Cross-Origin Resource Sharing)** is a browser security policy that blocks JavaScript on one origin (`http://localhost:3000`) from reading responses from another origin (`http://localhost:5000`) unless the server explicitly permits it. In `backend/app.py`, an `@app.after_request` hook adds `Access-Control-Allow-Origin: http://localhost:3000` along with allowed methods and headers.

### 19. How does `/api/simulate` avoid duplicate SQLite log entries?
When `POST /api/simulate` forwards a message to `127.0.0.1:9000`, `load_balancer.py` handles the request and inserts the log row into `request_logs`. `app.py` then looks up that exact logged row using the TCP socket's local `IP:port` (`client_address`) rather than inserting a second row. (`app.py` only inserts a `FAILED` row directly if the Load Balancer on port `9000` itself is unreachable.)

### 20. How does the Next.js dashboard keep its data live and handle API failures?
The dashboard uses `useEffect` + `setInterval` to poll `/api/health`, `/api/servers`, `/api/stats`, and `/api/logs` in parallel every **2.5 seconds** (and refreshes immediately after clicking **Send Request**, **Start Server**, or **Stop Server**). If the Flask API goes down, the `fetch` error is caught gracefully: the header shows `API DISCONNECTED`, an error banner with a **Retry Connection** button is displayed, and server badges switch to `UNKNOWN` until the API reconnects.
