import socket
import threading
import time

from database import init_db, log_request, update_server_health

HOST = "127.0.0.1"
PORT = 9000

BACKENDS = [
    ("Server 1", "127.0.0.1", 9001),
    ("Server 2", "127.0.0.1", 9002),
    ("Server 3", "127.0.0.1", 9003),
]

HEALTH_CHECK_INTERVAL = 2  # seconds
BACKEND_TIMEOUT = 3  # seconds

# Track which backend servers are currently ONLINE (True) or OFFLINE (False)
server_status = {(host, port): False for _, host, port in BACKENDS}
status_lock = threading.Lock()
current_server = 0


def check_backend_health(host, port, timeout=1.5):
    """Return True if the backend server responds to a health check."""
    try:
        with socket.create_connection((host, port), timeout=timeout) as conn:
            conn.sendall(b"HEALTH_CHECK")
            reply = conn.recv(1024).strip()
            return reply == b"OK"
    except OSError:
        return False


def refresh_health_status(initial=False):
    """Check all backend servers and update their ONLINE/OFFLINE status."""
    for name, host, port in BACKENDS:
        is_online = check_backend_health(host, port)
        key = (host, port)

        with status_lock:
            previous = server_status[key]
            server_status[key] = is_online

        try:
            update_server_health(name, host, port, is_online)
        except Exception as error:
            print(f"[DB Error] Failed to update health for {name}: {error}")

        if initial:
            state_text = "ONLINE" if is_online else "OFFLINE"
            print(f"[Health] {name} ({host}:{port}): {state_text}")
        elif is_online != previous:
            state_text = "back ONLINE" if is_online else "went OFFLINE"
            print(f"[Health] {name} ({host}:{port}) {state_text}")


def health_monitor_loop():
    """Continuously monitor backend servers in the background."""
    while True:
        time.sleep(HEALTH_CHECK_INTERVAL)
        refresh_health_status()


def forward_request(message):
    """Select the next ONLINE backend using Round Robin and fail over if needed."""
    global current_server

    tried = 0
    total_backends = len(BACKENDS)

    while tried < total_backends:
        with status_lock:
            name, backend_host, backend_port = BACKENDS[current_server]
            current_server = (current_server + 1) % total_backends
            is_online = server_status[(backend_host, backend_port)]

        tried += 1

        if not is_online:
            print(f"Skipping {name} ({backend_host}:{backend_port}) - OFFLINE")
            continue

        print(f"Forwarding request to {name} ({backend_host}:{backend_port})")

        try:
            with socket.create_connection(
                (backend_host, backend_port), timeout=BACKEND_TIMEOUT
            ) as backend:
                backend.sendall(message)
                response = backend.recv(1024)
                if not response:
                    raise OSError("Empty response from backend server")
                return name, response, "SUCCESS"

        except OSError as error:
            print(f"[Failover] {name} failed ({error}). Marking OFFLINE and trying next server...")
            with status_lock:
                server_status[(backend_host, backend_port)] = False
            try:
                update_server_health(name, backend_host, backend_port, False)
            except Exception as db_error:
                print(f"[DB Error] Failed to update health for {name}: {db_error}")

    return "None", b"503 Service Unavailable: All backend servers are offline", "FAILED"


def main():
    init_db()
    refresh_health_status(initial=True)

    monitor_thread = threading.Thread(target=health_monitor_loop, daemon=True)
    monitor_thread.start()

    load_balancer = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    load_balancer.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)

    load_balancer.bind((HOST, PORT))
    load_balancer.listen(50)

    print(f"Load Balancer running on {HOST}:{PORT}")

    try:
        while True:
            client, address = load_balancer.accept()

            try:
                with client:
                    client.settimeout(5)
                    print(f"Client connected: {address}")

                    message = client.recv(1024)
                    if not message:
                        continue

                    selected_server, response, status = forward_request(message)
                    client.sendall(response)

                    try:
                        request_id = log_request(
                            client_address=f"{address[0]}:{address[1]}",
                            request_message=message.decode(errors="replace").strip(),
                            selected_server=selected_server,
                            response=response.decode(errors="replace").strip(),
                            status=status,
                        )
                        print(f"[Log #{request_id}] {status} -> {selected_server}")
                    except Exception as db_error:
                        print(f"[DB Error] Failed to log request: {db_error}")

            except OSError as error:
                print(f"Client connection error with {address}: {error}")

    except KeyboardInterrupt:
        print("\nStopping Load Balancer...")
    finally:
        load_balancer.close()


if __name__ == "__main__":
    main()

