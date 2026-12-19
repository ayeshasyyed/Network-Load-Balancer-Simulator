import socket
import time
from datetime import datetime

from database import init_db, update_server_health

SERVERS = [
    ("Server 1", "127.0.0.1", 9001),
    ("Server 2", "127.0.0.1", 9002),
    ("Server 3", "127.0.0.1", 9003),
]

CHECK_INTERVAL = 3  # seconds


def check_server(host, port, timeout=2):
    """Return True if the server responds to HEALTH_CHECK with OK."""
    try:
        with socket.create_connection((host, port), timeout=timeout) as connection:
            connection.sendall(b"HEALTH_CHECK")
            reply = connection.recv(1024).strip()
            return reply == b"OK"
    except OSError:
        return False


def main():
    init_db()
    previous_status = {}

    print("Health Checker started. Monitoring backend servers...")

    try:
        while True:
            now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            print(f"\n--- SERVER HEALTH STATUS ({now}) ---")

            for name, host, port in SERVERS:
                is_online = check_server(host, port)
                status_text = "ONLINE" if is_online else "OFFLINE"

                try:
                    update_server_health(name, host, port, is_online)
                except Exception as error:
                    print(f"[DB Error] Could not update health for {name}: {error}")

                print(f"{name} ({host}:{port}): {status_text}")

                if name in previous_status and previous_status[name] != is_online:
                    if is_online:
                        print(f"[RECOVERY] {name} is back ONLINE!")
                    else:
                        print(f"[ALERT] {name} went OFFLINE!")

                previous_status[name] = is_online

            time.sleep(CHECK_INTERVAL)

    except KeyboardInterrupt:
        print("\nStopping Health Checker...")


if __name__ == "__main__":
    main()

