import os
import signal
import socket
import subprocess
import sys
import threading
import time
from flask import Flask, jsonify, request

from database import (
    get_connection,
    get_request_logs,
    get_server_health,
    get_stats,
    init_db,
    log_request,
    update_server_health,
)

# --- Configuration ---
API_HOST = "127.0.0.1"
API_PORT = 5000

LOAD_BALANCER_HOST = "127.0.0.1"
LOAD_BALANCER_PORT = 9000

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))

BACKENDS = [
    {
        "id": 1,
        "name": "Server 1",
        "host": "127.0.0.1",
        "port": 9001,
        "script": "backend_server.py",
    },
    {
        "id": 2,
        "name": "Server 2",
        "host": "127.0.0.1",
        "port": 9002,
        "script": "backend_server2.py",
    },
    {
        "id": 3,
        "name": "Server 3",
        "host": "127.0.0.1",
        "port": 9003,
        "script": "backend_server3.py",
    },
]

ALLOWED_ORIGINS = {
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:3001",
    "http://127.0.0.1:3001",
}

# Keeps track of backend server processes started through this API
managed_processes = {}

# Short TTL cache prevents duplicate TCP probes when /api/health and /api/servers
# are polled at the same time by the dashboard
_servers_cache_lock = threading.Lock()
_servers_cache_data = None
_servers_cache_time = 0.0
SERVERS_CACHE_TTL = 1.0  # seconds

app = Flask(__name__)


# --- CORS Support for Next.js Frontend (localhost:3000 / localhost:3001) ---
@app.after_request
def add_cors_headers(response):
    origin = request.headers.get("Origin")
    if origin and (
        origin in ALLOWED_ORIGINS
        or origin.startswith("http://localhost:")
        or origin.startswith("http://127.0.0.1:")
    ):
        response.headers["Access-Control-Allow-Origin"] = origin
    else:
        response.headers["Access-Control-Allow-Origin"] = "http://localhost:3001"
    response.headers["Vary"] = "Origin"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    response.headers["Access-Control-Max-Age"] = "600"
    return response


# --- Helper Functions ---
def check_backend_online(host, port, timeout=1.5):
    """Send HEALTH_CHECK to a backend server and verify it replies OK."""
    try:
        with socket.create_connection((host, port), timeout=timeout) as conn:
            conn.sendall(b"HEALTH_CHECK")
            reply = conn.recv(1024).strip()
            return reply == b"OK"
    except OSError:
        return False


def check_load_balancer_online(timeout=1.5):
    """Return True if the TCP load balancer is accepting connections on port 9000."""
    try:
        with socket.create_connection(
            (LOAD_BALANCER_HOST, LOAD_BALANCER_PORT), timeout=timeout
        ):
            return True
    except OSError:
        return False


def invalidate_servers_cache():
    """Clear the cached server health list after a start/stop action."""
    global _servers_cache_data, _servers_cache_time
    with _servers_cache_lock:
        _servers_cache_data = None
        _servers_cache_time = 0.0


def refresh_and_get_servers(force=False):
    """Check live status of all 3 backend servers, sync SQLite, and return details."""
    global _servers_cache_data, _servers_cache_time

    with _servers_cache_lock:
        now = time.monotonic()
        if (
            not force
            and _servers_cache_data is not None
            and (now - _servers_cache_time) < SERVERS_CACHE_TTL
        ):
            return _servers_cache_data

        for backend in BACKENDS:
            is_online = check_backend_online(backend["host"], backend["port"])
            update_server_health(
                backend["name"], backend["host"], backend["port"], is_online
            )

        db_rows = {row["server_name"]: row for row in get_server_health()}
        servers = []

        for backend in BACKENDS:
            row = db_rows.get(backend["name"], {})
            servers.append(
                {
                    "id": backend["id"],
                    "name": backend["name"],
                    "ip": backend["host"],
                    "host": backend["host"],
                    "port": backend["port"],
                    "status": row.get("status", "OFFLINE"),
                    "last_checked": row.get("last_checked"),
                }
            )

        _servers_cache_data = servers
        _servers_cache_time = time.monotonic()
        return servers


def find_backend_by_id(server_id):
    """Look up backend config dictionary by numeric ID (1, 2, or 3)."""
    for backend in BACKENDS:
        if backend["id"] == server_id:
            return backend
    return None


def parse_server_from_response(response_text):
    """Determine which backend server answered based on its response text."""
    for backend in BACKENDS:
        if f"Backend {backend['name']}" in response_text:
            return backend["name"]
    return "None"


def get_latest_log_id():
    """Return the highest request_logs.id currently stored in SQLite."""
    with get_connection() as conn:
        row = conn.execute("SELECT COALESCE(MAX(id), 0) AS max_id FROM request_logs").fetchone()
        return row["max_id"] if row else 0


def lookup_log_by_client_address(client_address, min_id=0):
    """Find the newly created SQLite log row for a given client_address."""
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT id, timestamp, selected_server, response, status
            FROM request_logs
            WHERE client_address = ? AND id > ?
            ORDER BY id DESC
            LIMIT 1
            """,
            (client_address, min_id),
        ).fetchone()
        return dict(row) if row else None


def find_pids_for_script(script_name):
    """Safely find PIDs owned by the current user running a specific backend script."""
    matching_pids = []
    my_uid = os.getuid()

    for entry in os.listdir("/proc"):
        if not entry.isdigit():
            continue
        pid = int(entry)
        if pid == os.getpid():
            continue

        try:
            stat_info = os.stat(f"/proc/{pid}")
            if stat_info.st_uid != my_uid:
                continue

            with open(f"/proc/{pid}/cmdline", "rb") as cmd_file:
                raw_parts = cmd_file.read().split(b"\x00")
            parts = [p.decode(errors="ignore") for p in raw_parts if p]

            if any(os.path.basename(part) == script_name for part in parts):
                matching_pids.append(pid)
        except OSError:
            continue

    return matching_pids


def send_request_through_load_balancer(message):
    """Forward one TCP request through port 9000 and return structured result."""
    last_id_before = get_latest_log_id()
    try:
        with socket.create_connection(
            (LOAD_BALANCER_HOST, LOAD_BALANCER_PORT), timeout=5
        ) as client_socket:
            local_ip, local_port = client_socket.getsockname()
            client_address = f"{local_ip}:{local_port}"

            client_socket.sendall(message.encode())
            response_bytes = client_socket.recv(1024)
            response_text = response_bytes.decode(errors="replace").strip()

        # Give SQLite a tiny moment if the load balancer is finishing its INSERT
        log_row = None
        for _ in range(10):
            log_row = lookup_log_by_client_address(client_address, min_id=last_id_before)
            if log_row is not None:
                break
            time.sleep(0.03)

        if log_row is not None:
            return {
                "request_id": log_row["id"],
                "timestamp": log_row["timestamp"],
                "request_message": message,
                "selected_server": log_row["selected_server"],
                "response": log_row["response"],
                "status": log_row["status"],
            }

        # Fallback if SQLite row was not found immediately
        is_failed = response_text.startswith("503") or not response_text
        status = "FAILED" if is_failed else "SUCCESS"
        selected_server = "None" if is_failed else parse_server_from_response(response_text)

        return {
            "request_id": None,
            "timestamp": None,
            "request_message": message,
            "selected_server": selected_server,
            "response": response_text or "Empty response from Load Balancer",
            "status": status,
        }

    except OSError as error:
        # Load balancer on port 9000 itself is unreachable — record failure in SQLite
        error_response = f"Load Balancer unreachable on {LOAD_BALANCER_HOST}:{LOAD_BALANCER_PORT} ({error})"
        request_id = log_request(
            client_address="api-client",
            request_message=message,
            selected_server="None",
            response=error_response,
            status="FAILED",
        )
        return {
            "request_id": request_id,
            "timestamp": None,
            "request_message": message,
            "selected_server": "None",
            "response": error_response,
            "status": "FAILED",
        }


# --- REST API Endpoints ---
@app.route("/api/health", methods=["GET"])
def api_health():
    """Return overall system status and live status of all 3 backend servers."""
    lb_online = check_load_balancer_online()
    servers = refresh_and_get_servers()
    online_count = sum(1 for server in servers if server["status"] == "ONLINE")

    if lb_online and online_count == len(servers):
        overall_status = "HEALTHY"
    elif lb_online and online_count > 0:
        overall_status = "DEGRADED"
    else:
        overall_status = "OFFLINE"

    return jsonify(
        {
            "status": overall_status,
            "load_balancer": {
                "host": LOAD_BALANCER_HOST,
                "port": LOAD_BALANCER_PORT,
                "status": "ONLINE" if lb_online else "OFFLINE",
            },
            "online_servers": online_count,
            "total_servers": len(servers),
            "servers": servers,
        }
    ), 200


@app.route("/api/servers", methods=["GET"])
def api_servers():
    """Return individual details and live ONLINE/OFFLINE status for all 3 servers."""
    servers = refresh_and_get_servers()
    return jsonify({"servers": servers}), 200


@app.route("/api/stats", methods=["GET"])
def api_stats():
    """Return total, successful, failed request counts and per-server distribution."""
    raw_stats = get_stats()
    total = raw_stats["total_requests"]
    success = raw_stats["successful_requests"]
    failed = raw_stats["failed_requests"]
    success_rate = round((success / total) * 100, 2) if total > 0 else 0.0

    # Ensure all 3 backend servers always appear in the distribution array
    counts_by_server = {
        item["server"]: item["requests"] for item in raw_stats["distribution"]
    }
    distribution = [
        {
            "server": backend["name"],
            "port": backend["port"],
            "requests": counts_by_server.get(backend["name"], 0),
        }
        for backend in BACKENDS
    ]

    return jsonify(
        {
            "total_requests": total,
            "successful_requests": success,
            "failed_requests": failed,
            "success_rate": success_rate,
            "distribution": distribution,
        }
    ), 200


@app.route("/api/logs", methods=["GET"])
def api_logs():
    """Return recent request logs from SQLite (newest first)."""
    limit_param = request.args.get("limit", default="50")

    try:
        limit = int(limit_param)
        if limit < 1 or limit > 500:
            raise ValueError("limit out of range")
    except ValueError:
        return jsonify(
            {"error": "Invalid 'limit' query parameter. Use an integer between 1 and 500."}
        ), 400

    logs = get_request_logs(limit=limit)
    return jsonify({"count": len(logs), "logs": logs}), 200


@app.route("/api/simulate", methods=["POST"])
def api_simulate():
    """Accept a JSON request, forward it through the Load Balancer, and return the result."""
    if not request.is_json:
        return jsonify(
            {"error": "Request body must be valid JSON with 'Content-Type: application/json'."}
        ), 400

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Invalid JSON payload."}), 400

    message = payload.get("message")
    if not isinstance(message, str) or not message.strip():
        return jsonify(
            {"error": "Field 'message' is required and must be a non-empty string."}
        ), 400

    count = payload.get("count", 1)
    if not isinstance(count, int) or isinstance(count, bool) or count < 1 or count > 20:
        return jsonify(
            {"error": "Field 'count' must be an integer between 1 and 20."}
        ), 400

    clean_message = message.strip()

    if count == 1:
        result = send_request_through_load_balancer(clean_message)
        http_code = 200 if result["status"] == "SUCCESS" else 503
        return jsonify(result), http_code

    results = []
    for index in range(1, count + 1):
        numbered_message = f"{clean_message} #{index}"
        results.append(send_request_through_load_balancer(numbered_message))

    succeeded = sum(1 for item in results if item["status"] == "SUCCESS")
    http_code = 200 if succeeded > 0 else 503
    return jsonify(
        {
            "count": len(results),
            "successful": succeeded,
            "failed": len(results) - succeeded,
            "results": results,
        }
    ), http_code


@app.route("/api/servers/<int:server_id>/start", methods=["POST"])
def api_start_server(server_id):
    """Safely start one of the 3 backend TCP servers."""
    backend = find_backend_by_id(server_id)
    if not backend:
        return jsonify({"error": "Invalid server ID. Use 1, 2, or 3."}), 404

    if check_backend_online(backend["host"], backend["port"]):
        update_server_health(backend["name"], backend["host"], backend["port"], True)
        return jsonify(
            {
                "message": f"{backend['name']} is already ONLINE.",
                "server": backend["name"],
                "port": backend["port"],
                "status": "ONLINE",
            }
        ), 200

    script_path = os.path.join(BACKEND_DIR, backend["script"])
    proc = subprocess.Popen(
        [sys.executable, script_path],
        cwd=BACKEND_DIR,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    managed_processes[server_id] = proc

    # Wait up to 2 seconds for the server to bind and respond to HEALTH_CHECK
    started = False
    for _ in range(20):
        if check_backend_online(backend["host"], backend["port"], timeout=0.5):
            started = True
            break
        time.sleep(0.1)

    update_server_health(backend["name"], backend["host"], backend["port"], started)
    invalidate_servers_cache()

    if not started:
        return jsonify(
            {
                "error": f"Failed to start {backend['name']} on port {backend['port']}.",
                "server": backend["name"],
                "status": "OFFLINE",
            }
        ), 500

    return jsonify(
        {
            "message": f"{backend['name']} started successfully.",
            "server": backend["name"],
            "port": backend["port"],
            "status": "ONLINE",
        }
    ), 200


@app.route("/api/servers/<int:server_id>/stop", methods=["POST"])
def api_stop_server(server_id):
    """Safely stop one of the 3 backend TCP servers."""
    backend = find_backend_by_id(server_id)
    if not backend:
        return jsonify({"error": "Invalid server ID. Use 1, 2, or 3."}), 404

    if not check_backend_online(backend["host"], backend["port"]):
        update_server_health(backend["name"], backend["host"], backend["port"], False)
        return jsonify(
            {
                "message": f"{backend['name']} is already OFFLINE.",
                "server": backend["name"],
                "port": backend["port"],
                "status": "OFFLINE",
            }
        ), 200

    # Stop managed process first if this API started it
    proc = managed_processes.pop(server_id, None)
    if proc is not None and proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=2)
        except subprocess.TimeoutExpired:
            proc.kill()

    # Also gracefully stop any external terminal instance of that exact backend script
    if check_backend_online(backend["host"], backend["port"]):
        for pid in find_pids_for_script(backend["script"]):
            try:
                os.kill(pid, signal.SIGTERM)
            except OSError:
                pass

    # Wait up to 2 seconds for the server port to close
    stopped = False
    for _ in range(20):
        if not check_backend_online(backend["host"], backend["port"], timeout=0.5):
            stopped = True
            break
        time.sleep(0.1)

    update_server_health(backend["name"], backend["host"], backend["port"], not stopped)
    invalidate_servers_cache()

    if not stopped:
        return jsonify(
            {
                "error": f"Could not stop {backend['name']} on port {backend['port']}.",
                "server": backend["name"],
                "status": "ONLINE",
            }
        ), 500

    return jsonify(
        {
            "message": f"{backend['name']} stopped successfully.",
            "server": backend["name"],
            "port": backend["port"],
            "status": "OFFLINE",
        }
    ), 200


# --- Error Handlers ---
@app.errorhandler(404)
def handle_not_found(_error):
    return jsonify({"error": "Endpoint not found."}), 404


@app.errorhandler(405)
def handle_method_not_allowed(_error):
    return jsonify({"error": "HTTP method not allowed for this endpoint."}), 405


@app.errorhandler(500)
def handle_internal_error(_error):
    return jsonify({"error": "Internal server error."}), 500


if __name__ == "__main__":
    init_db()
    print(f"Flask REST API running on http://{API_HOST}:{API_PORT}")
    app.run(host=API_HOST, port=API_PORT, debug=False, threaded=True)
