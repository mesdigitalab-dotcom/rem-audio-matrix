import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

async function api(path, data, method = data ? "POST" : "GET") {
  const r = await fetch("/api/" + path, { method, headers: { "Content-Type": "application/json" }, body: data && JSON.stringify(data) });
  if (!r.ok) throw new Error(r.status === 401 ? "Credenziali o accesso non validi" : "Operazione non riuscita");
  return r.json();
}
const toast = text => dispatchEvent(new CustomEvent("toast", { detail: text }));
const fail = e => toast(e.message);

const ICONS = {
  home: "M3 11l9-8 9 8M5 10v10h14V10", audio: "M4 9v6h4l6 5V4L8 9zM18 8a6 6 0 010 8",
  video: "M3 6h12v12H3zM15 10l6-3v10l-6-3", preset: "M4 7h10M18 7h2M4 17h2M10 17h10M16 4v6M8 14v6",
  settings: "M12 9a3 3 0 100 6 3 3 0 000-6zM12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3",
};
const Icon = ({ name }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>;

function useLoad(path) {
  const [data, set] = useState(null);
  const load = useCallback(() => api(path).then(set).catch(fail), [path]);
  useEffect(() => { load(); }, [load]);
  return [data, set, load];
}

function Fader({ ch, patch }) {
  const timer = useRef();
  const send = d => api("channels/" + ch.id, d).catch(fail);
  const volume = e => {
    const value = +e.target.value;
    patch(ch.id, { value });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => send({ value }), 150);
  };
  return (
    <div className={"strip" + (ch.muted ? " muted" : "")}>
      <span>{ch.name || "Generale"}</span>
      <input className="fader" type="range" min="0" max={ch.id === "0000" ? 80 : 100} value={ch.value} disabled={ch.muted} onChange={volume} aria-label={"Volume " + ch.name} />
      <output>{ch.value}</output>
      <button aria-pressed={ch.muted} onClick={() => { patch(ch.id, { muted: !ch.muted }); send({ muted: !ch.muted }); }}>Mute</button>
    </div>
  );
}

function Audio() {
  const [list, set] = useLoad("channels");
  const [tab, setTab] = useState("01");
  if (!list) return <p>Lettura dei canali…</p>;
  const patch = (id, d) => set(l => l.map(c => (c.id === id ? { ...c, ...d } : c)));
  const group = list.filter(c => c.id.startsWith(tab));
  const all = group.length > 0 && group.every(c => c.muted);
  const toggle = async () => {
    for (const c of group) { patch(c.id, { muted: !all }); await api("channels/" + c.id, { muted: !all }).catch(fail); }
  };
  return (
    <div className="mixer">
      <div className="card strips">{list.filter(c => c.id === "0000").map(c => <Fader key={c.id} ch={c} patch={patch} />)}</div>
      <div className="card">
        <div className="row tabs">
          {[["01", "Ingressi"], ["02", "Uscite"]].map(([k, l]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}
          <button style={{ marginLeft: "auto" }} onClick={toggle}>{all ? "Riattiva tutti" : "Muta tutti"}</button>
        </div>
        <div className="strips">{group.map(c => <Fader key={c.id} ch={c} patch={patch} />)}</div>
      </div>
    </div>
  );
}

let camPos = { x: 0, y: 0, z: 1.4 };
const VIEWS = [{ x: 0, y: 0, z: 1 }, { x: 40, y: -10, z: 2 }, { x: -40, y: -10, z: 2 }, { x: 0, y: 12, z: 2.2 }];
const STEPS = { left: [1, 0, 0], right: [-1, 0, 0], up: [0, 1, 0], down: [0, -1, 0], zoomIn: [0, 0, 1], zoomOut: [0, 0, -1] };
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

function DemoCam({ act, speed }) {
  const [pos, setPos] = useState(camPos);
  useEffect(() => {
    if (act === "home") setPos((camPos = { x: 0, y: 0, z: 1.4 }));
    if (!STEPS[act]) return;
    const [dx, dy, dz] = STEPS[act];
    const t = setInterval(() => setPos(p => {
      const z = clamp(p.z + dz * 0.03, 1, 3);
      const limit = 50 * (z - 1);
      return (camPos = { z, x: clamp(p.x + dx * (speed?.pan ?? 10) * 0.08, -limit, limit), y: clamp(p.y + dy * (speed?.tilt ?? 10) * 0.08, -limit, limit) });
    }), 40);
    return () => clearInterval(t);
  }, [act, speed]);
  return (
    <svg viewBox="0 0 640 360" role="img" aria-label="Camera demo" style={{ width: "100%", height: "100%", stroke: "none", transform: `translate(${pos.x}%, ${pos.y}%) scale(${pos.z})` }}>
      <path fill="#1d3a44" d="M0 0H640V250H0Z" /><path fill="#3b2f27" d="M0 250H640V360H0Z" />
      <path fill="#0a0f12" d="M220 50H420V160H220Z" />
      <path fill="#9ed8ee" d="M40 50H140V170H40Z" /><path stroke="#fff" strokeWidth="5" d="M90 50V170M40 110H140" />
      <path fill="#2f7d4a" d="M560 130q40 50 0 100q-40-50 0-100" /><path fill="#8a5a3c" d="M540 220h40l-6 45h-28z" />
      {[[190, "#c96f4a"], [320, "#4a7fc9"], [450, "#8d6cc0"]].map(([x, c]) => (
        <g key={x}><circle cx={x} cy="190" r="22" fill="#e8b996" /><path fill={c} d={`M${x - 38} 280q0-66 38-66t38 66z`} /></g>
      ))}
      <ellipse cx="320" cy="290" rx="230" ry="46" fill="#a7744a" />
    </svg>
  );
}

function Video({ status }) {
  const [speed, setSpeed] = useState(null);
  useEffect(() => { api("camera", {}).then(setSpeed).catch(fail); }, []);
  const [act, setAct] = useState("stop");
  const move = action => { setAct(action); api("camera", { action }).catch(fail); };
  const hold = (action, label, stop = "stop") => (
    <button style={{ gridArea: action }} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); move(action); }}
      onPointerUp={() => move(stop)} onPointerCancel={() => move(stop)}>{label}</button>
  );
  return (
    <div className="video">
      <div className="card"><div className="screen">{status.test ? <DemoCam act={act} speed={speed} /> : status.camera ? <img src="/video_feed" alt="Ripresa della camera" /> : "Camera non connessa"}</div></div>
      <section className="card">
        <div className="pad">
          {hold("up", "▲")}{hold("left", "◀")}<button style={{ gridArea: "home" }} onClick={() => move("home")}>Centro</button>
          {hold("right", "▶")}{hold("down", "▼")}
        </div>
        <div className="row">{hold("zoomIn", "Zoom +", "zoomStop")}{hold("zoomOut", "Zoom −", "zoomStop")}</div>
        {speed && [["pan", 18], ["tilt", 14]].map(([k, max]) => (
          <label key={k}>Velocità {k}: {speed[k]}
            <input type="range" min="1" max={max} value={speed[k]} onChange={e => { setSpeed({ ...speed, [k]: +e.target.value }); api("camera", { [k]: +e.target.value }).catch(fail); }} />
          </label>
        ))}
      </section>
    </div>
  );
}

function Presets() {
  const [p, set] = useLoad("presets");
  const [busy, setBusy] = useState(false);
  if (!p) return <p>Caricamento…</p>;
  const recall = async (kind, id) => {
    setBusy(true);
    try { const { current } = await api(`presets/${kind}/${id}`, {}); set({ ...p, current }); if (kind !== "audio") camPos = VIEWS[parseInt(current.video, 16) % VIEWS.length] ?? camPos; toast("Preset “" + p[kind][id] + "” attivato"); } catch (e) { fail(e); }
    setBusy(false);
  };
  return [["audio", "Audio"], ["video", "Video"], ["combined", "Audio e video insieme"]].map(([kind, title]) => (
    <section className="card" key={kind}>
      <h2>{title}</h2>
      <div className="presets">{Object.entries(p[kind]).map(([id, name]) => (
        <button key={id} disabled={busy} aria-pressed={p.current[kind] === id} onClick={() => recall(kind, id)}>{name}</button>
      ))}</div>
    </section>
  ));
}

function Settings({ status, refresh }) {
  if (!status.admin) return (
    <form className="login" onSubmit={e => { e.preventDefault(); api("login", Object.fromEntries(new FormData(e.target))).then(refresh).catch(fail); }}>
      {status.test && <p>Accesso demo: username <b>demo</b>, password <b>demo</b></p>}
      <input name="user" placeholder={status.test ? "Username: demo" : "Username"} required />
      <input name="password" type="password" placeholder={status.test ? "Password: demo" : "Password"} required />
      <button>Accedi</button>
    </form>
  );
  return <Editor refresh={refresh} />;
}

function PresetEditor({ title, data, combined, audio, video, onChange }) {
  const submit = e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const id = combined ? f.a + f.v : f.id.toUpperCase().padStart(2, "0");
    if (!combined && !/^[0-9A-F]{2}$/.test(id)) return toast("ID non valido: usa due cifre, per esempio 06");
    if (id in data) return toast("Esiste già un preset con ID " + id);
    onChange({ ...data, [id]: f.name });
    e.target.reset();
  };
  const select = (name, items) => <select name={name}>{Object.entries(items).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>;
  return (
    <section className="card"><h2>{title}</h2>
      {Object.entries(data).map(([id, name]) => (
        <div className="row line" key={id}>
          <span>{id}</span>
          <input aria-label={"Nome preset " + id} value={name} onChange={e => onChange({ ...data, [id]: e.target.value })} />
          <button onClick={() => { const next = { ...data }; delete next[id]; onChange(next); }}>Elimina</button>
        </div>
      ))}
      <form className="row line" onSubmit={submit}>
        {combined ? <>{select("a", audio)}{select("v", video)}</> : <input name="id" placeholder="ID" maxLength="2" required />}
        <input name="name" placeholder="Nome del nuovo preset" required />
        <button>Aggiungi</button>
      </form>
    </section>
  );
}

function Editor({ refresh }) {
  const [s, set] = useLoad("settings");
  if (!s) return <p>Caricamento…</p>;
  const save = () => api("settings", s, "PUT").then(d => { set(d); refresh(); toast("Impostazioni salvate"); }).catch(fail);
  const field = (label, value, onChange) => <label key={label}>{label}<input value={value} onChange={e => onChange(e.target.value)} /></label>;
  const names = (key, title) => (
    <section className="card"><h2>{title}</h2><div className="fields">{Object.entries(s[key]).filter(([id]) => id !== "0000").map(([id, v]) => field(id, v, x => set({ ...s, [key]: { ...s[key], [id]: x } })))}</div></section>
  );
  return (
    <>
      <section className="card"><h2>Connessioni</h2>
        {[["host", "IP matrice"], ["port", "Porta matrice"], ["cam_host", "IP camera"], ["cam_port", "Porta camera"]].map(([k, l]) =>
          field(l, s[k], x => set({ ...s, [k]: k === "cam_port" ? Number(x) || 0 : x })))}
      </section>
      {[["channels_in", "01", "Ingressi attivi"], ["channels_out", "02", "Uscite attive"]].map(([k, p, title]) => (
        <section className="card" key={k}><h2>{title}</h2><div className="row wrap">{[1, 2, 3, 4, 5, 6, 7, 8].map(n => {
          const id = p + "0" + n, on = s[k].includes(id);
          return <button key={id} aria-pressed={on} onClick={() => set({ ...s, [k]: on ? s[k].filter(x => x !== id) : [...s[k], id].sort() })}>{n}</button>;
        })}</div></section>
      ))}
      {names("channels_name", "Nomi dei canali")}
      {[["presets", "Preset audio"], ["video_presets", "Preset video"], ["combined_presets", "Preset combinati"]].map(([k, title]) => (
        <PresetEditor key={k} title={title} data={s[k]} combined={k === "combined_presets"} audio={s.presets} video={s.video_presets} onChange={d => set({ ...s, [k]: d })} />
      ))}
      <div className="card row save"><button className="primary" onClick={save}>Salva impostazioni</button>
        <button onClick={() => api("logout", {}).then(refresh)}>Esci</button></div>
    </>
  );
}

function Home() {
  const [now, set] = useState(new Date());
  useEffect(() => { const t = setInterval(() => set(new Date()), 1000); return () => clearInterval(t); }, []);
  return (
    <div className="home">
      <time>{now.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}</time>
      <p>{now.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" })}</p>
      <div className="tiles">
        {[["audio", "Audio", "Volumi e mute dei canali"], ["video", "Video", "Movimento e zoom della camera"], ["preset", "Preset", "Configura la sala con un tocco"]].map(([k, l, d]) => (
          <a key={k} className="card" href={"#" + k}><Icon name={k} /><h2>{l}</h2><span>{d}</span></a>
        ))}
      </div>
    </div>
  );
}

const PAGES = { home: ["Home", Home], audio: ["Audio", Audio], video: ["Video", Video], preset: ["Preset", Presets], settings: ["Impostazioni", Settings] };

function Console() {
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(() => localStorage.getItem("console") !== "closed");
  const [hidden, setHidden] = useState(0);
  const end = useRef();
  useEffect(() => {
    const t = setInterval(() => api("log").then(setRows).catch(() => {}), 700);
    return () => clearInterval(t);
  }, []);
  const last = rows.at(-1)?.n ?? 0;
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [last, open]);
  const toggle = () => { localStorage.setItem("console", open ? "closed" : "open"); setOpen(!open); };
  const visible = rows.filter(r => r.n > hidden);
  return (
    <aside className={"console" + (open ? "" : " small")}>
      <header>
        <button onClick={toggle} aria-expanded={open}>&gt;_ Stringhe HEX inviate (simulazione) {open ? "▾" : "▴"}</button>
        {open && <button onClick={() => setHidden(last)}>Pulisci</button>}
      </header>
      {open && <ol>
        {visible.length === 0 && <li>In attesa di un comando…</li>}
        {visible.map(r => <li key={r.n}><small>{r.time} {r.device} → {r.to}</small><span>{r.cmd}</span></li>)}
        <li ref={end} />
      </ol>}
    </aside>
  );
}

function App() {
  const read = () => (PAGES[location.hash.slice(1)] ? location.hash.slice(1) : "home");
  const [page, setPage] = useState(read);
  const [status, , refresh] = useLoad("status");
  useEffect(() => {
    const change = () => { setPage(read()); refresh(); };
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, [refresh]);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let t;
    const show = e => { setMessage(e.detail); clearTimeout(t); t = setTimeout(() => setMessage(""), 3000); };
    addEventListener("toast", show);
    return () => removeEventListener("toast", show);
  }, []);
  const [closed, setClosed] = useState(() => localStorage.getItem("menu") === "closed");
  const toggleMenu = () => { localStorage.setItem("menu", closed ? "open" : "closed"); setClosed(!closed); };
  if (!status) return <p>{message || "Caricamento…"}</p>;
  const [title, Page] = PAGES[page];
  return (
    <>
      <nav className={closed ? "closed" : undefined}>
        <div className="brand"><img src="/logo.png" alt="" /><span>AudioMatrix</span></div>
        <button className="toggle" onClick={toggleMenu} aria-expanded={!closed} aria-label={closed ? "Apri il menu" : "Chiudi il menu"}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
        </button>
        {Object.entries(PAGES).map(([k, [l]]) => <a key={k} href={"#" + k} data-label={l} aria-label={l} aria-current={k === page ? "page" : undefined}><Icon name={k} /><span>{l}</span></a>)}
        <div className="status">
          {status.test ? <p><i className="on" /><span>Modalità demo</span></p> : [["audio", "Matrice"], ["camera", "Camera"]].map(([k, l]) => <p key={k}><i className={status[k] ? "on" : ""} /><span>{l} {status[k] ? "connessa" : "non connessa"}</span></p>)}
        </div>
      </nav>
      <main>{page !== "home" && <h1>{title}</h1>}<Page status={status} refresh={refresh} /></main>
      {status.test && <Console />}
      {message && <div className="toast" role="status">{message}</div>}
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);