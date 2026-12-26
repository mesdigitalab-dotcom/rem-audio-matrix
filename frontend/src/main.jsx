import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

async function api(path, data, method = data ? "POST" : "GET") {
  const r = await fetch("/api/" + path, { method, headers: { "Content-Type": "application/json" }, body: data && JSON.stringify(data) });
  if (!r.ok) throw new Error(r.status === 401 ? "Credenziali o accesso non validi" : "Operazione non riuscita");
  return r.json();
}
const fail = e => alert(e.message);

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
  if (!list) return <p>Lettura dei canali…</p>;
  const patch = (id, d) => set(l => l.map(c => (c.id === id ? { ...c, ...d } : c)));
  return [["00", "Generale"], ["01", "Ingressi"], ["02", "Uscite"]].map(([p, title]) => {
    const group = list.filter(c => c.id.startsWith(p));
    const all = group.every(c => c.muted);
    const toggle = async () => {
      for (const c of group) { patch(c.id, { muted: !all }); await api("channels/" + c.id, { muted: !all }).catch(fail); }
    };
    return (
      <section key={p}>
        <header><h2>{title}</h2>{p !== "00" && <button onClick={toggle}>{all ? "Riattiva tutti" : "Muta tutti"}</button>}</header>
        <div className="row">{group.map(c => <Fader key={c.id} ch={c} patch={patch} />)}</div>
      </section>
    );
  });
}

function Video({ status }) {
  const [speed, setSpeed] = useState(null);
  useEffect(() => { api("camera", {}).then(setSpeed).catch(fail); }, []);
  const move = action => api("camera", { action }).catch(fail);
  const hold = (action, label, stop = "stop") => (
    <button style={{ gridArea: action }} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); move(action); }}
      onPointerUp={() => move(stop)} onPointerCancel={() => move(stop)}>{label}</button>
  );
  return (
    <div className="video">
      <div className="screen">{status.camera ? <img src="/video_feed" alt="Ripresa della camera" /> : "Camera non connessa"}</div>
      <section>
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
    try { const { current } = await api(`presets/${kind}/${id}`, {}); set({ ...p, current }); } catch (e) { fail(e); }
    setBusy(false);
  };
  return [["audio", "Audio"], ["video", "Video"], ["combined", "Combinati"]].map(([kind, title]) => (
    <section key={kind}>
      <h2>{title}</h2>
      <div className="row wrap">{Object.entries(p[kind]).map(([id, name]) => (
        <button key={id} className="preset" disabled={busy} aria-pressed={p.current[kind] === id} onClick={() => recall(kind, id)}>{name}</button>
      ))}</div>
    </section>
  ));
}

function Settings({ status, refresh }) {
  if (!status.admin) return (
    <form className="login" onSubmit={e => { e.preventDefault(); api("login", Object.fromEntries(new FormData(e.target))).then(refresh).catch(fail); }}>
      <input name="user" placeholder="Username" required />
      <input name="password" type="password" placeholder="Password" required />
      <button>Accedi</button>
    </form>
  );
  return <Editor refresh={refresh} />;
}

function Editor({ refresh }) {
  const [s, set] = useLoad("settings");
  if (!s) return <p>Caricamento…</p>;
  const save = () => api("settings", s, "PUT").then(d => { set(d); refresh(); alert("Impostazioni salvate"); }).catch(fail);
  const field = (label, value, onChange) => <label key={label}>{label}<input value={value} onChange={e => onChange(e.target.value)} /></label>;
  const names = (key, title) => (
    <section><h2>{title}</h2>{Object.entries(s[key]).filter(([id]) => id !== "0000").map(([id, v]) => field(id, v, x => set({ ...s, [key]: { ...s[key], [id]: x } })))}</section>
  );
  return (
    <>
      <section><h2>Connessioni</h2>
        {[["host", "IP matrice"], ["port", "Porta matrice"], ["cam_host", "IP camera"], ["cam_port", "Porta camera"]].map(([k, l]) =>
          field(l, s[k], x => set({ ...s, [k]: k === "cam_port" ? Number(x) || 0 : x })))}
      </section>
      {[["channels_in", "01", "Ingressi attivi"], ["channels_out", "02", "Uscite attive"]].map(([k, p, title]) => (
        <section key={k}><h2>{title}</h2><div className="row wrap">{[1, 2, 3, 4, 5, 6, 7, 8].map(n => {
          const id = p + "0" + n, on = s[k].includes(id);
          return <button key={id} aria-pressed={on} onClick={() => set({ ...s, [k]: on ? s[k].filter(x => x !== id) : [...s[k], id].sort() })}>{n}</button>;
        })}</div></section>
      ))}
      {names("channels_name", "Nomi dei canali")}
      {names("presets", "Preset audio")}
      {names("video_presets", "Preset video")}
      {names("combined_presets", "Preset combinati (ID audio + ID video)")}
      <div className="row"><button onClick={save}>Salva impostazioni</button>
        <button onClick={() => api("logout", {}).then(refresh)}>Esci</button></div>
    </>
  );
}

function Home() {
  const [now, set] = useState(new Date());
  useEffect(() => { const t = setInterval(() => set(new Date()), 1000); return () => clearInterval(t); }, []);
  return <div className="home"><time>{now.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}</time><p>Scegli Audio, Video o Preset dal menu.</p></div>;
}

const PAGES = { home: ["Home", Home], audio: ["Audio", Audio], video: ["Video", Video], preset: ["Preset", Presets], settings: ["Impostazioni", Settings] };

function App() {
  const read = () => (PAGES[location.hash.slice(1)] ? location.hash.slice(1) : "home");
  const [page, setPage] = useState(read);
  const [status, , refresh] = useLoad("status");
  useEffect(() => {
    const change = () => { setPage(read()); refresh(); };
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, [refresh]);
  if (!status) return null;
  const [title, Page] = PAGES[page];
  return (
    <>
      <nav>
        <img src="/logo.png" alt="AudioMatrix" />
        {Object.entries(PAGES).map(([k, [l]]) => <a key={k} href={"#" + k} aria-current={k === page ? "page" : undefined}>{l}</a>)}
        <small className={status.audio ? "on" : "off"}>{status.audio ? "Matrice connessa" : "Matrice non connessa (simulazione)"}</small>
      </nav>
      <main className={page}><h1>{title}</h1><Page status={status} refresh={refresh} /></main>
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
