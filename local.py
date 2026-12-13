"""Run the administrative demo on loopback with its own MongoDB data directory."""
import json
import os
import socket
import subprocess
import sys
import time
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent
LOCAL = ROOT / ".local"
HOST = "127.0.0.1"
APP = f"http://{HOST}:8080"
ROUTER = f"http://{HOST}:8000"
DB = f"mongodb://{HOST}:27027/notedesk_administrative"


def wait_ready(process, probe, label):
    for _ in range(120):
        if process.poll() is not None:
            raise RuntimeError(f"{label} exited ({process.returncode}). See terminal and .local/mongo.log.")
        try:
            if probe():
                print(f"{label} ready.", flush=True)
                return
        except OSError:
            pass
        time.sleep(0.25)
    raise RuntimeError(f"{label} failed to start in time.")


def healthy(base, key, expected):
    with urlopen(base + "/health", timeout=2) as response:
        return json.load(response).get(key) == expected


def listening(port):
    with socket.create_connection((HOST, port), timeout=0.5):
        return True


def start(children):
    for path in (".env", ".local/mongod.exe", "web/dist/index.html", "server/node_modules"):
        if not (ROOT / path).exists():
            raise SystemExit(f"Missing {path}. Run setup_windows.py first.")
    for port in (27027, 8000, 8080, 9101):
        try:
            listening(port)
        except OSError:
            continue
        raise SystemExit(f"Port {port} is busy. Check for an existing NoteDesk window.")
    (LOCAL / "stop").unlink(missing_ok=True)
    folder = LOCAL / "data"
    folder.mkdir(exist_ok=True)
    db = subprocess.Popen([LOCAL / "mongod.exe", "--dbpath", folder, "--port", "27027",
                           "--bind_ip", HOST, "--wiredTigerCacheSizeGB", "0.25",
                           "--logpath", LOCAL / "mongo.log", "--logappend"], cwd=ROOT)
    children.append(db)
    wait_ready(db, lambda: listening(27027), "MongoDB")
    env = dict(os.environ, NOTE_PROFILE="administrative", MODEL_MODE="rules")
    router = subprocess.Popen([sys.executable, "-m", "uvicorn", "app:app", "--app-dir", "inference",
                               "--host", HOST, "--port", "8000", "--log-level", "warning"],
                              cwd=ROOT, env=env)
    children.append(router)
    wait_ready(router, lambda: healthy(ROUTER, "mode", "rules"), "FastAPI rules")
    env.update(BIND_HOST=HOST, PORT="8080", METRICS_PORT="9101", MONGODB_URI=DB,
               WEB_DIST=str(ROOT / "web/dist"), INFERENCE_URL=ROUTER)
    for line in (ROOT / ".env").read_text(encoding="utf-8-sig").splitlines():
        key, _, value = line.partition("=")
        if key in {"JWT_SECRET", "STAFF_PASSWORD", "ADMIN_PASSWORD"}:
            env[key] = value
    api = subprocess.Popen(["node", "index.js"], cwd=ROOT / "server", env=env)
    children.append(api)
    wait_ready(api, lambda: healthy(APP, "database", True), "Express + database")
    print(f"Open {APP}  |  Press Ctrl+C here to stop NoteDesk.", flush=True)


def stop(children):
    # Ctrl+C reaches the entire Windows console. Give MongoDB time to flush.
    for process in reversed(children):
        try:
            process.wait(timeout=10 if process is children[0] else 2)
        except subprocess.TimeoutExpired:
            if process is children[0]:
                # On failed startup there may have been no console interrupt.
                # Shut down only the exact MongoDB instance that we started.
                subprocess.run(["node", "--input-type=module", "-e", """
                    import mongoose from 'mongoose';
                    await mongoose.connect(process.argv[1], {serverSelectionTimeoutMS: 2000});
                    const admin = mongoose.connection.db.admin();
                    const status = await admin.command({serverStatus: 1});
                    if (String(status.pid) === process.argv[2]) {
                        // MongoDB closes the connection during a successful shutdown.
                        await admin.command({shutdown: 1}).catch(() => {});
                    }
                    await mongoose.disconnect();
                """, DB, str(process.pid)], cwd=ROOT / "server", timeout=15)
                process.wait(timeout=15)
            else:
                process.terminate()
                process.wait()


if __name__ == "__main__":
    processes = []
    try:
        start(processes)
        while all(p.poll() is None for p in processes):
            if (LOCAL / "stop").exists():
                (LOCAL / "stop").unlink()
                break
            time.sleep(1)
        else:
            raise SystemExit("A service stopped. Check the terminal or .local/mongo.log.")
    except KeyboardInterrupt:
        print("Stopping NoteDesk...")
    finally:
        stop(processes)
