# Wireshark Guide — Capturing & Analyzing Load Balancer TCP Traffic

This guide shows you step-by-step how to capture and inspect the real TCP packets exchanged between the **Client**, the **Round Robin Load Balancer (`127.0.0.1:9000`)**, and the **Three Backend Servers (`9001`, `9002`, `9003`)** on Ubuntu Linux using **Wireshark**.

---

## 1. Installing & Configuring Wireshark on Ubuntu

If Wireshark is not yet installed:
```bash
sudo apt update
sudo apt install -y wireshark
```

During installation, when asked *"Should non-superusers be able to capture packets?"*, select **Yes**. Then add your user to the `wireshark` group so you can capture without `sudo`:
```bash
sudo usermod -aG wireshark $USER
```
Log out and log back in (or run `newgrp wireshark` in your terminal) for the group change to take effect.

---

## 2. Starting the Simulator Before Capturing

Start the three backend servers and the load balancer in separate terminals:
```bash
# Terminal 1
source venv/bin/activate && python backend/backend_server.py

# Terminal 2
source venv/bin/activate && python backend/backend_server2.py

# Terminal 3
source venv/bin/activate && python backend/backend_server3.py

# Terminal 4
source venv/bin/activate && python backend/load_balancer.py
```

---

## 3. Capturing Loopback Traffic in Wireshark

Because all components communicate on `127.0.0.1` (`localhost`), all packets travel over the **Loopback interface (`lo`)**.

1. Launch Wireshark:
   ```bash
   wireshark &
   ```
2. On the Wireshark home screen, double-click **`Loopback: lo`** to start capturing.
3. In the **Display Filter** bar at the top, type:
   ```text
   tcp.port == 9000 || tcp.port == 9001 || tcp.port == 9002 || tcp.port == 9003
   ```
   *(Shorter equivalent in modern Wireshark: `tcp.port in {9000..9003}`)*
4. Press **Enter** (the filter bar turns green).
5. In another terminal, send 9 client requests:
   ```bash
   source venv/bin/activate && python backend/client.py
   ```
6. Click the red **Stop** button in Wireshark once `client.py` finishes.

---

## 4. What to Observe in Wireshark (Key Computer Networks Concepts)

### A. Two Separate TCP Connections Per Request (Proxy Pattern)
Because this is a **Layer 4 TCP proxy load balancer**, each client request creates **two distinct TCP connections**:
1. **Connection 1 (Client ↔ Load Balancer):**
   - Source: `127.0.0.1:<ephemeral_port_1>` → Destination: `127.0.0.1:9000`
2. **Connection 2 (Load Balancer ↔ Backend Server):**
   - Source: `127.0.0.1:<ephemeral_port_2>` → Destination: `127.0.0.1:9001` (then `9002`, then `9003` for subsequent requests)

### B. TCP Three-Way Handshake (`SYN` → `SYN, ACK` → `ACK`)
Look at the **Info** column for any new connection to port `9000` or `9001`:
1. `[SYN]` — Client initiates connection with initial sequence number (`Seq=0`).
2. `[SYN, ACK]` — Server acknowledges and sends its own sequence number (`Seq=0 Ack=1`).
3. `[ACK]` — Client completes handshake (`Seq=1 Ack=1`).

### C. Data Forwarding (`PSH, ACK`) & Payload Inspection
- Right-click a packet with `[PSH, ACK]` going to port `9000` → choose **Follow → TCP Stream**.
  - You will see:
    - Client → Load Balancer: `Request 1 from Client`
    - Load Balancer → Client: `Hello from Backend Server 1!`
- Close the stream window, re-apply `tcp.port in {9000..9003}`, and follow the matching stream to port `9001` (`9002`, `9003`).
  - You will see the exact same payload forwarded by the Load Balancer to the backend server!

### D. Round Robin Distribution Proof
Apply this filter to see only the new connection handshakes (`SYN` packets) to the backend servers:
```text
tcp.flags.syn == 1 && tcp.flags.ack == 0 && (tcp.dstport == 9001 || tcp.dstport == 9002 || tcp.dstport == 9003)
```
You will see destination ports alternating cleanly: **`9001` → `9002` → `9003` → `9001` → `9002` → `9003`**!

### E. Observing Health Checks vs. Client Traffic
Every 2 seconds, the load balancer sends `HEALTH_CHECK` and receives `OK` on ports `9001`, `9002`, and `9003`.
- To view **only** health check payloads:
  ```text
  tcp.port in {9001..9003} && tcp.payload contains "HEALTH_CHECK"
  ```
- To view **only** client request traffic (hiding health checks):
  ```text
  tcp.port in {9000..9003} && !(tcp.payload contains "HEALTH_CHECK") && !(tcp.payload == 4f:4b)
  ```

### F. Demonstrating Failover & `RST, ACK` When a Server Stops
1. Start a fresh capture on `lo` with filter `tcp.port in {9000..9003}`.
2. Stop **Backend Server 2** (`Ctrl+C` in Terminal 2, or click **Stop Server** on the dashboard).
3. Run `python backend/client.py`.
4. Observe in Wireshark:
   - When a probe or connection hits closed port `9002`, the Linux kernel responds immediately with **`[RST, ACK]`** (TCP Reset = `Connection refused`).
   - Subsequent client requests only open TCP connections to **`9001`** and **`9003`** — port `9002` is skipped until Server 2 recovers!

### G. Graceful Connection Teardown (`FIN, ACK`)
At the end of every request, observe the four-way/three-way close (`[FIN, ACK]` → `[FIN, ACK]` → `[ACK]`) showing that Python's `with socket:` context manager closes every TCP connection cleanly.

---

## 5. Useful Wireshark Display Filters Cheat Sheet

| Purpose | Wireshark Display Filter |
|---|---|
| All Load Balancer & Backend traffic | `tcp.port in {9000..9003}` |
| Client ↔ Load Balancer only | `tcp.port == 9000` |
| Backend Server 1 only | `tcp.port == 9001` |
| Backend Server 2 only | `tcp.port == 9002` |
| Backend Server 3 only | `tcp.port == 9003` |
| Only TCP Handshakes (`SYN`) | `tcp.flags.syn == 1 && tcp.flags.ack == 0 && tcp.port in {9000..9003}` |
| Only Failed Connections (`RST`) | `tcp.flags.reset == 1 && tcp.port in {9000..9003}` |
| Flask API HTTP traffic | `http && tcp.port == 5000` |

---

## 6. Bonus: Capturing a `.pcap` File From the Ubuntu Terminal (`tcpdump`)

If you want to record a capture file during a demo and open it later in Wireshark:
```bash
sudo tcpdump -i lo 'tcp portrange 9000-9003' -w load_balancer_demo.pcap
```
Run `python backend/client.py` in another terminal, press `Ctrl+C` to stop `tcpdump`, and open the file in Wireshark:
```bash
wireshark load_balancer_demo.pcap &
```
