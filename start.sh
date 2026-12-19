#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_DIR="$PROJECT_DIR/logs"
PID_FILE="$PROJECT_DIR/.project_pids"

mkdir -p "$LOG_DIR"
touch "$PID_FILE"

echo "============================================================"
echo "  Starting Network Load Balancer Simulator"
echo "============================================================"

# --- 1. Select & prepare Python virtual environment ---
if [ -x "$PROJECT_DIR/venv/bin/python" ] && "$PROJECT_DIR/venv/bin/python" --version >/dev/null 2>&1; then
    # Standard Ubuntu virtual environment
    # shellcheck disable=SC1091
    source "$PROJECT_DIR/venv/bin/activate"
    PYTHON_BIN="$PROJECT_DIR/venv/bin/python"
    echo "[Python] Using virtual environment: $PYTHON_BIN ($($PYTHON_BIN --version))"

    if ! "$PYTHON_BIN" -c "import flask" >/dev/null 2>&1; then
        echo "[Python] Flask not found in venv. Installing backend/requirements.txt..."
        "$PROJECT_DIR/venv/bin/pip" install -r "$PROJECT_DIR/backend/requirements.txt"
    fi
else
    if [ ! -d "$PROJECT_DIR/venv" ] && command -v python3 >/dev/null 2>&1; then
        echo "[Python] Creating virtual environment in venv/..."
        python3 -m venv "$PROJECT_DIR/venv" || true
    fi

    if [ -x "$PROJECT_DIR/venv/bin/python" ] && "$PROJECT_DIR/venv/bin/python" --version >/dev/null 2>&1; then
        # shellcheck disable=SC1091
        source "$PROJECT_DIR/venv/bin/activate"
        PYTHON_BIN="$PROJECT_DIR/venv/bin/python"
        if ! "$PYTHON_BIN" -c "import flask" >/dev/null 2>&1; then
            "$PROJECT_DIR/venv/bin/pip" install -r "$PROJECT_DIR/backend/requirements.txt"
        fi
    else
        PYTHON_BIN="$(command -v python3)"
        echo "[Python] Using system python3: $PYTHON_BIN ($($PYTHON_BIN --version))"
    fi
fi

# --- Helpers ---
is_port_open() {
    local port="$1"
    "$PYTHON_BIN" - "$port" <<'PY'
import socket, sys
port = int(sys.argv[1])
try:
    with socket.create_connection(("127.0.0.1", port), timeout=0.5):
        sys.exit(0)
except OSError:
    sys.exit(1)
PY
}

is_dashboard_on_port() {
    local port="$1"
    "$PYTHON_BIN" - "$port" <<'PY'
import sys, urllib.request
port = int(sys.argv[1])
try:
    with urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=2) as resp:
        body = resp.read().decode(errors="ignore")
        sys.exit(0 if "Network Load Balancer Simulator" in body else 1)
except Exception:
    sys.exit(1)
PY
}

wait_for_port() {
    local name="$1"
    local port="$2"
    local retries="${3:-30}"
    for _ in $(seq 1 "$retries"); do
        if is_port_open "$port"; then
            return 0
        fi
        sleep 0.2
    done
    echo "[ERROR] $name did not start listening on port $port."
    return 1
}

record_pid() {
    local name="$1"
    local pid="$2"
    echo "${name}:${pid}" >> "$PID_FILE"
}

start_python_service() {
    local name="$1"
    local script="$2"
    local port="$3"
    local log_file="$4"

    if [ "$port" != "0" ] && is_port_open "$port"; then
        echo "[OK] $name already listening on port $port (skipping duplicate start)."
        return 0
    fi

    echo "[Start] Starting $name ($script)..."
    nohup "$PYTHON_BIN" -u "$PROJECT_DIR/$script" > "$log_file" 2>&1 < /dev/null &
    local pid=$!
    record_pid "$name" "$pid"

    if [ "$port" != "0" ]; then
        if wait_for_port "$name" "$port" 35; then
            echo "[OK] $name is running on port $port (PID $pid)"
        else
            echo "[ERROR] Check log: $log_file"
            tail -n 15 "$log_file" || true
            exit 1
        fi
    else
        sleep 0.3
        if kill -0 "$pid" 2>/dev/null; then
            echo "[OK] $name is running (PID $pid)"
        else
            echo "[ERROR] $name exited unexpectedly. Check log: $log_file"
            tail -n 15 "$log_file" || true
            exit 1
        fi
    fi
}

# --- 2. Start Backend TCP Servers (9001, 9002, 9003) ---
start_python_service "Backend Server 1" "backend/backend_server.py" 9001 "$LOG_DIR/server1.log"
start_python_service "Backend Server 2" "backend/backend_server2.py" 9002 "$LOG_DIR/server2.log"
start_python_service "Backend Server 3" "backend/backend_server3.py" 9003 "$LOG_DIR/server3.log"

# --- 3. Start Load Balancer (9000) & Health Checker ---
start_python_service "Load Balancer" "backend/load_balancer.py" 9000 "$LOG_DIR/load_balancer.log"

if ! pgrep -u "$(id -u)" -f "backend/health_checker.py" >/dev/null 2>&1; then
    start_python_service "Health Checker" "backend/health_checker.py" 0 "$LOG_DIR/health_checker.log"
else
    echo "[OK] Health Checker is already running."
fi

# --- 4. Start Flask REST API (5000) ---
start_python_service "Flask REST API" "backend/app.py" 5000 "$LOG_DIR/flask_api.log"

# --- 5. Start Next.js Frontend (3000 or 3001 safely) ---
CHOSEN_PORT="${FRONTEND_PORT:-}"

if [ -z "$CHOSEN_PORT" ]; then
    if is_port_open 3001 && is_dashboard_on_port 3001; then
        CHOSEN_PORT=3001
        echo "[OK] Frontend dashboard is already running on http://localhost:3001"
    elif ! is_port_open 3000; then
        CHOSEN_PORT=3000
    elif is_dashboard_on_port 3000; then
        CHOSEN_PORT=3000
        echo "[OK] Frontend dashboard is already running on http://localhost:3000"
    elif ! is_port_open 3001; then
        echo "[Info] Port 3000 is occupied by another process. Using port 3001 safely."
        CHOSEN_PORT=3001
    else
        # Find next available port starting from 3002
        CHOSEN_PORT=3002
        while is_port_open "$CHOSEN_PORT"; do
            CHOSEN_PORT=$((CHOSEN_PORT + 1))
        done
        echo "[Info] Ports 3000 and 3001 are occupied. Using port $CHOSEN_PORT safely."
    fi
fi

if ! is_port_open "$CHOSEN_PORT"; then
    if ! command -v npm >/dev/null 2>&1; then
        echo "[ERROR] Node.js / npm not found in PATH. Install Node.js LTS (e.g. sudo apt install nodejs npm)."
        exit 1
    fi

    if [ ! -d "$PROJECT_DIR/frontend/node_modules" ]; then
        echo "[Frontend] Installing npm dependencies..."
        (cd "$PROJECT_DIR/frontend" && npm install)
    fi

    echo "[Start] Starting Next.js Dashboard on port $CHOSEN_PORT..."
    (
        cd "$PROJECT_DIR/frontend"
        nohup npx next dev -p "$CHOSEN_PORT" > "$LOG_DIR/frontend.log" 2>&1 < /dev/null &
        echo "Frontend Dashboard:$!" >> "$PID_FILE"
    )

    if wait_for_port "Frontend Dashboard" "$CHOSEN_PORT" 75; then
        echo "[OK] Frontend Dashboard is running on http://localhost:$CHOSEN_PORT"
    else
        echo "[ERROR] Frontend failed to start. Check log: $LOG_DIR/frontend.log"
        tail -n 20 "$LOG_DIR/frontend.log" || true
        exit 1
    fi
fi

echo ""
echo "============================================================"
echo "  All Components Running!"
echo "============================================================"
echo "  Frontend Dashboard : http://localhost:$CHOSEN_PORT"
echo "  Flask REST API     : http://127.0.0.1:5000"
echo "  Load Balancer      : 127.0.0.1:9000"
echo "  Backend Server 1   : 127.0.0.1:9001"
echo "  Backend Server 2   : 127.0.0.1:9002"
echo "  Backend Server 3   : 127.0.0.1:9003"
echo "  Logs Directory     : $LOG_DIR"
echo "============================================================"
echo "  To stop all project services, run: ./stop.sh"
echo "============================================================"
