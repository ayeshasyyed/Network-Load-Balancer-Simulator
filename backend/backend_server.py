import socket

HOST = "127.0.0.1"
PORT = 9001
SERVER_NAME = "Backend Server 1"

server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)

server.bind((HOST, PORT))
server.listen(50)

print(f"{SERVER_NAME} running on {HOST}:{PORT}")

try:
    while True:
        client, address = server.accept()

        try:
            with client:
                client.settimeout(5)
                data = client.recv(1024)

                if not data:
                    # Empty connection (for example, a TCP port health probe)
                    continue

                message = data.decode(errors="replace").strip()

                if message == "HEALTH_CHECK":
                    client.sendall(b"OK")
                    continue

                print(f"Connected by {address}")
                print("Received:", message)

                response = f"Hello from {SERVER_NAME}!"
                client.sendall(response.encode())

        except OSError as error:
            print(f"Connection error with {address}: {error}")

except KeyboardInterrupt:
    print(f"\nStopping {SERVER_NAME}...")
finally:
    server.close()

