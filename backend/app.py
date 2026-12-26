import hashlib, json, os, secrets, socket, threading, time
from pathlib import Path
from flask import Flask, Response, abort, jsonify, request, session, send_from_directory

BASE = Path(__file__).parent
SIMULATE = os.environ.get("SIMULATE") == "1"  # demo senza hardware
DB = BASE / ("database.demo.json" if SIMULATE else "database.json")
db = json.loads(DB.read_text())
lock = threading.RLock()

def save():
    tmp = DB.with_suffix(".tmp")
    tmp.write_text(json.dumps(db, indent=4))
    tmp.replace(DB)

LOG = []  # ultimi comandi simulati (solo demo)
class Device:
    def __init__(self, host_key, port_key):
        self.keys, self.sock, self.lock = (host_key, port_key), None, threading.Lock()
        self.connect()

    def connect(self):
        with self.lock:
            if self.sock: self.sock.close()
            self.sock = None
            if SIMULATE: return
            try:
                self.sock = socket.create_connection((db[self.keys[0]], int(db[self.keys[1]])), timeout=3)
            except (OSError, ValueError):
                self.sock = None

    def send(self, cmd):
        with self.lock:
            if not self.sock:
                print("simulato:", cmd)
                if SIMULATE and "5AFF63" not in cmd:  # le letture non vengono mostrate
                    LOG.append({"n": LOG[-1]["n"] + 1 if LOG else 1, "time": time.strftime("%H:%M:%S"),
                                "device": "matrice" if self.keys[0] == "host" else "camera",
                                "cmd": cmd, "to": f"{db[self.keys[0]]}:{db[self.keys[1]]}"})
                    del LOG[:-50]
                return None
            try:
                self.sock.sendall(bytes.fromhex(cmd))
                data = self.sock.recv(1024)
                if data: return data.hex().upper()
            except OSError:
                pass
            self.sock.close(); self.sock = None
            abort(503, "Dispositivo non raggiungibile")

audio, cam = Device("host", "port"), Device("cam_host", "cam_port")
state = {"audio": "00", "video": "-", "pan": 10, "tilt": 10, "vol": {}}

app = Flask(__name__, static_folder=None)
app.secret_key = os.environ.get("SECRET_KEY") or secrets.token_hex(32)
app.config["SESSION_COOKIE_SAMESITE"] = "Strict"

def body():
    d = request.get_json(silent=True)
    return d if isinstance(d, dict) else abort(400)

def read_channel(ch):
    start = 35 + int(ch) * 7 % 45 if SIMULATE else 50
    v = state["vol"].setdefault(ch, {"value": start, "muted": False})
    r = audio.send(f"A5C33C5AFF630402{ch}EE")
    if r:
        steps = int(r[22:24] + r[20:22], 16)
        if steps >= 0x8000: steps -= 0x10000
        v["value"] = round(max(0, min(100, (steps * 0.1 + 60) / 75 * 100)))
        v["muted"] = audio.send(f"A5C33C5AFF630302{ch}EE")[20:22] == "01"
    return {"id": ch, "name": db["channels_name"].get(ch, ""), **v}

@app.get("/api/status")
def status():
    return jsonify(audio=bool(audio.sock), camera=bool(cam.sock), admin=bool(session.get("admin")), test=SIMULATE)

@app.get("/api/log")
def command_log():
    return jsonify(list(LOG))

@app.get("/api/channels")
def channels():
    return jsonify([read_channel(c) for c in db["channels"]])

@app.post("/api/channels/<ch>")
def set_channel(ch):
    if ch not in db["channels"]: abort(404)
    data, v = body(), state["vol"].setdefault(ch, {"value": 50, "muted": False})
    if "muted" in data:
        v["muted"] = bool(data["muted"])
        audio.send(f"A5C33C5AFF360303{ch}{int(v['muted']):02X}EE")
    if "value" in data:
        v["value"] = max(0, min(80 if ch == "0000" else 100, int(data["value"])))
        h = f"{int(((v['value'] / 100) * 75 - 60) / 0.1) & 0xFFFF:04X}"
        audio.send(f"A5C33C5AFF360404{ch}{h[2:]}{h[:2]}EE")
    return jsonify(v)

CAM = {"up": "0301", "down": "0302", "left": "0103", "right": "0203", "stop": "0303"}
FIXED = {"home": "81010604FF", "zoomIn": "8101040702FF", "zoomOut": "8101040703FF", "zoomStop": "8101040700FF"}

@app.post("/api/camera")
def camera():
    d = body()
    for k, top in (("pan", 18), ("tilt", 14)):
        if k in d: state[k] = max(1, min(top, int(d[k])))
    a = d.get("action")
    if a in CAM:  # velocità codificata come nel programma originale
        cam.send(f"81010601{state['pan']:02d}{state['tilt']:02d}{CAM[a]}FF")
    elif a in FIXED:
        cam.send(FIXED[a])
    return jsonify(pan=state["pan"], tilt=state["tilt"])

@app.get("/api/presets")
def presets():
    r = audio.send("A5C33C5AFF630200EE")
    if r: state["audio"] = r[16:18]
    return jsonify(audio=db["presets"], video=db["video_presets"], combined=db["combined_presets"],
                   current={"audio": state["audio"], "video": state["video"]})

@app.post("/api/presets/<kind>/<pid>")
def recall(kind, pid):
    key = {"audio": "presets", "video": "video_presets", "combined": "combined_presets"}.get(kind)
    if not key or pid not in db[key]: abort(404)
    a = pid if kind == "audio" else pid[:2] if kind == "combined" else None
    v = pid if kind == "video" else pid[2:] if kind == "combined" else None
    if a in db["presets"]:
        audio.send(f"A5C33C5AFF360201{a}EE"); state["audio"] = a
        if audio.sock: time.sleep(3)
    if SIMULATE and a in db["presets"]:  # in demo ogni preset audio ha i suoi livelli
        n = int(a, 16)
        for ch in db["channels"]:
            state["vol"][ch] = {"value": 30 + (int(ch) * 7 + n * 13) % 50,
                                "muted": n > 0 and ch != "0000" and (int(ch) + n) % 5 == 0}
    if v in db["video_presets"]:
        cam.send(f"8101043F02{v}FF"); state["video"] = v
    return jsonify(current={"audio": state["audio"], "video": state["video"]})

@app.post("/api/login")
def login():
    d = body()
    h = lambda s: hashlib.sha256(str(s).encode()).hexdigest()
    demo = SIMULATE and d.get("user") == "demo" and d.get("password") == "demo"
    if not demo and db.get(h(d.get("user", ""))) != h(d.get("password", "")):
        time.sleep(1); abort(401)
    session["admin"] = True
    return jsonify(ok=True)

@app.post("/api/logout")
def logout():
    session.clear(); return jsonify(ok=True)

EDITABLE = ["host", "port", "cam_host", "cam_port", "channels_in", "channels_out",
            "channels_name", "presets", "video_presets", "combined_presets"]

@app.route("/api/settings", methods=["GET", "PUT"])
def settings():
    if not session.get("admin"): abort(401)
    if request.method == "PUT":
        data = body()
        if any(k not in EDITABLE or (k in db and type(data[k]) is not type(db[k])) for k in data): abort(400)
        with lock:
            db.update(data)
            db["channels"] = ["0000", *db["channels_in"], *db["channels_out"]]
            save()
        if {"host", "port"} & data.keys(): audio.connect()
        if {"cam_host", "cam_port"} & data.keys(): cam.connect()
    return jsonify({k: db[k] for k in EDITABLE})

@app.get("/video_feed")
def video_feed():
    if not (cam.sock or SIMULATE): abort(503)
    import cv2
    def fake():
        import numpy as np
        while True:
            img = np.zeros((360, 640, 3), np.uint8)
            cv2.putText(img, "CAMERA DEMO " + time.strftime("%H:%M:%S"), (60, 190), cv2.FONT_HERSHEY_SIMPLEX, 1, (90, 190, 50), 2)
            jpg = cv2.imencode(".jpg", img)[1]
            yield b"--frame\r\nContent-Type: image/jpeg\r\n\r\n" + jpg.tobytes() + b"\r\n"
            time.sleep(0.5)
    def frames():
        cap = cv2.VideoCapture(f"rtmp://{db['cam_host']}/live/av0")
        try:
            while True:
                ok, frame = cap.read()
                if not ok: break
                jpg = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 85])[1]
                yield b"--frame\r\nContent-Type: image/jpeg\r\n\r\n" + jpg.tobytes() + b"\r\n"
        finally:
            cap.release()
    return Response(fake() if SIMULATE else frames(), mimetype="multipart/x-mixed-replace; boundary=frame")

DIST = BASE.parent / "frontend" / "dist"

@app.get("/")
@app.get("/<path:p>")
def spa(p=""):
    return send_from_directory(DIST, p if p and (DIST / p).is_file() else "index.html")

if __name__ == "__main__":
    from waitress import serve
    serve(app, host="0.0.0.0", port=8888, threads=16)