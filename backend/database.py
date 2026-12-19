import os
import sqlite3
from datetime import datetime

# Store the SQLite database inside the backend/ folder regardless of working directory
DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "load_balancer.db")


class ClosingConnection(sqlite3.Connection):
    """SQLite connection that commits/rolls back AND closes its FDs on exit."""

    def __exit__(self, exc_type, exc_val, exc_tb):
        try:
            return super().__exit__(exc_type, exc_val, exc_tb)
        finally:
            self.close()


def get_connection():
    """Open a connection to the SQLite database."""
    conn = sqlite3.connect(DB_PATH, timeout=5.0, factory=ClosingConnection)
    conn.row_factory = sqlite3.Row
    return conn


def current_timestamp():
    """Return the current local timestamp formatted as YYYY-MM-DD HH:MM:SS."""
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def init_db():
    """Create database tables if they do not already exist."""
    with get_connection() as conn:
        # WAL mode lets multiple scripts (load balancer, health checker, API)
        # read and write safely at the same time.
        conn.execute("PRAGMA journal_mode=WAL;")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS request_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp TEXT NOT NULL,
                client_address TEXT,
                request_message TEXT,
                selected_server TEXT,
                response TEXT NOT NULL,
                status TEXT NOT NULL
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS server_health (
                server_name TEXT PRIMARY KEY,
                host TEXT NOT NULL,
                port INTEGER NOT NULL,
                status TEXT NOT NULL,
                last_checked TEXT NOT NULL
            )
            """
        )

        conn.commit()


def log_request(client_address, request_message, selected_server, response, status):
    """Insert a handled request into request_logs and return its request ID."""
    timestamp = current_timestamp()
    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO request_logs (
                timestamp,
                client_address,
                request_message,
                selected_server,
                response,
                status
            )
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                timestamp,
                client_address,
                request_message,
                selected_server,
                response,
                status,
            ),
        )
        conn.commit()
        return cursor.lastrowid


def update_server_health(server_name, host, port, is_online):
    """Save the latest ONLINE/OFFLINE status for a backend server."""
    status_text = "ONLINE" if is_online else "OFFLINE"
    checked_at = current_timestamp()

    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO server_health (server_name, host, port, status, last_checked)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(server_name) DO UPDATE SET
                host = excluded.host,
                port = excluded.port,
                status = excluded.status,
                last_checked = excluded.last_checked
            """,
            (server_name, host, port, status_text, checked_at),
        )
        conn.commit()


def get_server_health():
    """Return the latest status of all tracked backend servers."""
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT server_name, host, port, status, last_checked
            FROM server_health
            ORDER BY port ASC
            """
        ).fetchall()
        return [dict(row) for row in rows]


def get_request_logs(limit=50):
    """Return the most recent request logs (newest first)."""
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT id, timestamp, client_address, request_message,
                   selected_server, response, status
            FROM request_logs
            ORDER BY id DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
        return [dict(row) for row in rows]


def get_stats():
    """Return overall request statistics and per-server request distribution."""
    with get_connection() as conn:
        totals = conn.execute(
            """
            SELECT
                COUNT(*) AS total_requests,
                SUM(CASE WHEN status = 'SUCCESS' THEN 1 ELSE 0 END) AS successful_requests,
                SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END) AS failed_requests
            FROM request_logs
            """
        ).fetchone()

        distribution_rows = conn.execute(
            """
            SELECT selected_server, COUNT(*) AS request_count
            FROM request_logs
            WHERE status = 'SUCCESS' AND selected_server IS NOT NULL
            GROUP BY selected_server
            ORDER BY selected_server ASC
            """
        ).fetchall()

        return {
            "total_requests": totals["total_requests"] or 0,
            "successful_requests": totals["successful_requests"] or 0,
            "failed_requests": totals["failed_requests"] or 0,
            "distribution": [
                {
                    "server": row["selected_server"],
                    "requests": row["request_count"],
                }
                for row in distribution_rows
            ],
        }
