#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PID_FILE="$PROJECT_DIR/.project_pids"

echo "============================================================"
echo "  Stopping Network Load Balancer Simulator"
echo "============================================================"

stop_pid_safely() {
    local name="$1"
    local pid="$2"

    if ! kill -0 "$pid" 2>/dev/null; then
        return 0
    fi

    # Verify the PID actually belongs to this project before stopping it
    if [ -r "/proc/$pid/cmdline" ]; then
        local cmdline
        cmdline="$(tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null || true)"
        if [[ "$cmdline" != *"$PROJECT_DIR"* && "$cmdline" != *"backend_server"* && "$cmdline" != *"load_balancer.py"* && "$cmdline" != *"health_checker.py"* && "$cmdline" != *"app.py"* && "$cmdline" != *"next"* ]]; then
            echo "[Skip] PID $pid does not belong to this project; leaving it untouched."
            return 0
        fi
    fi

    # Stop direct child processes first (e.g. next-server spawned by npx/next)
    if command -v pgrep >/dev/null 2>&1; then
        for child in $(pgrep -P "$pid" 2>/dev/null || true); do
            kill -TERM "$child" 2>/dev/null || true
        done
    fi

    kill -TERM "$pid" 2>/dev/null || true

    for _ in $(seq 1 15); do
        if ! kill -0 "$pid" 2>/dev/null; then
            echo "[Stopped] $name (PID $pid)"
            return 0
        fi
        sleep 0.1
    done

    kill -KILL "$pid" 2>/dev/null || true
    echo "[Stopped] $name (PID $pid)"
}

if [ -f "$PID_FILE" ]; then
    while IFS=: read -r name pid; do
        [ -z "${pid:-}" ] && continue
        stop_pid_safely "$name" "$pid"
    done < "$PID_FILE"
    rm -f "$PID_FILE"
else
    echo "[Info] No .project_pids file found."
fi

# Also cleanly stop any backend_server*.py started dynamically via the dashboard UI
python3 - "$PROJECT_DIR" <<'PY'
import os, signal, sys

project_dir = os.path.abspath(sys.argv[1])
targets = {"backend_server.py", "backend_server2.py", "backend_server3.py"}
my_uid = os.getuid()

for entry in os.listdir("/proc"):
    if not entry.isdigit():
        continue
    pid = int(entry)
    if pid == os.getpid():
        continue
    try:
        if os.stat(f"/proc/{pid}").st_uid != my_uid:
            continue
        with open(f"/proc/{pid}/cmdline", "rb") as f:
            parts = [p.decode(errors="ignore") for p in f.read().split(b"\x00") if p]
        if any(
            os.path.basename(p) in targets and (project_dir in p or os.path.exists(os.path.join(project_dir, "backend", os.path.basename(p))))
            for p in parts
        ):
            # Confirm cwd or path matches this project
            cwd = os.readlink(f"/proc/{pid}/cwd")
            if cwd.startswith(project_dir) or any(project_dir in p for p in parts):
                os.kill(pid, signal.SIGTERM)
                print(f"[Stopped] Dashboard-started backend server (PID {pid})")
    except OSError:
        continue
PY

echo "============================================================"
echo "  Project services stopped cleanly."
echo "============================================================"
