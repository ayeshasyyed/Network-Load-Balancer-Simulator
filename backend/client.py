import socket

HOST = "127.0.0.1"
PORT = 9000

for i in range(1, 10):
    message = f"Request {i} from Client"

    try:
        with socket.create_connection((HOST, PORT), timeout=5) as client:
            client.sendall(message.encode())
            response = client.recv(1024).decode(errors="replace")
            print(f"Request {i}: {response}")
    except OSError as error:
        print(f"Request {i}: Failed to connect to Load Balancer ({error})")

