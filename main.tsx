import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  MapPin,
  RefreshCw,
  LogOut,
  Layers,
  CheckCircle2,
  Plus,
  PackageOpen,
} from "lucide-react";
import "./style.css";
type Bundle = {
  id: string;
  qty: number;
  pickup: string;
  shelter: number;
  state: string;
  volunteer?: string;
  created: number;
  claimed?: number;
  collected?: number;
  delivered?: number;
};
const homes = ["Cedar House", "Riverbend Shelter", "North Street Haven"];
const targets = [40, 30, 50];
const sum = (items: Bundle[]) => items.reduce((a, b) => a + b.qty, 0);
const fmt = (t: number) =>
  new Date(t).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
function App() {
  const [key, K] = useState(sessionStorage.drive || ""),
    [actor, A] = useState(""),
    [items, I] = useState<Bundle[]>([]),
    [msg, M] = useState(""),
    [busy, B] = useState(false),
    [tab, T] = useState("All"),
    [open, O] = useState(false);
  const seq = useRef(0);
  const admin = actor === "Coordinator";
  const needs = homes.map((_, i) =>
    Math.max(0, targets[i] - sum(items.filter((b) => b.shelter === i))),
  );
  const suggested = needs.indexOf(Math.max(...needs));
  const done = sum(items.filter((b) => b.state === "Delivered"));
  async function sync(data?: object, quiet = false) {
    const n = ++seq.current;
    if (!quiet) {
      B(true);
      M("");
    }
    async function api(body?: object) {
      const res = await fetch("/api", {
        method: body ? "POST" : "GET",
        headers: {
          authorization: "Bearer " + key,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      });
      if (res.status === 401) {
        A("");
        sessionStorage.removeItem("drive");
      }
      const json = await res.json();
      if (!res.ok) throw Error(json.message);
      return json;
    }
    try {
      if (data) {
        await api(data);
        O(false);
        T("All");
        M("Board updated.");
      }
      const r = await api();
      if (n === seq.current) {
        A(r.actor);
        I(r.items);
        sessionStorage.drive = key;
        if (quiet) M((m) => (m.startsWith("Offline") ? "" : m));
      }
    } catch (e) {
      M(
        e instanceof Error && !(e instanceof TypeError)
          ? e.message
          : "Offline or disconnected. Refresh before retrying.",
      );
    } finally {
      if (!quiet) B(false);
    }
  }
  useEffect(() => {
    if (key) void sync();
  }, []);
  useEffect(() => {
    if (!actor || busy) return;
    const timer = setInterval(() => sync(undefined, true), 5000);
    return () => clearInterval(timer);
  }, [actor, busy]);
  const list = items.filter(
    (b) =>
      tab === "All" ||
      (tab === "Mine" ? b.volunteer === actor : b.state === tab),
  );
  return (
    <>
      <header>
        <div>
          <strong>
            <Layers /> Blanket Run
          </strong>
          <small>Campus winter drive</small>
          {actor && (
            <button
              className="plain"
              onClick={() => {
                sessionStorage.removeItem("drive");
                location.reload();
              }}
            >
              {actor} <LogOut size={17} />
            </button>
          )}
        </div>
      </header>
      <main>
        <section className="hero">
          <div>
            <label>WINTER RELIEF &nbsp; / &nbsp; CAMPUS 01</label>
            <h1>
              {!actor
                ? "Every blanket accounted for."
                : admin
                  ? "Drive overview"
                  : "Pickup board"}
            </h1>
            <p>
              {!actor
                ? "Coordinate a pickup, follow its journey and confirm delivery."
                : done +
                  " blankets delivered · " +
                  (sum(items) - done) +
                  " awaiting delivery"}
            </p>
          </div>
          <div className="quilts" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
        </section>
        {msg && (
          <p role="status" className="message">
            {msg}
          </p>
        )}
        {!actor ? (
          <form
            className="login"
            onSubmit={(e) => {
              e.preventDefault();
              sync();
            }}
          >
            <h2>Join the drive</h2>
            <label>
              Drive code
              <input
                required
                type="password"
                value={key}
                onChange={(e) => K(e.target.value)}
              />
            </label>
            <button disabled={busy}>
              Open board <ArrowRight />
            </button>
            {["localhost", "127.0.0.1"].includes(location.hostname) && (
              <p>
                Local demo codes
                <br />
                Coordinator · desk
                <br />
                Volunteers · mira or dev
              </p>
            )}
          </form>
        ) : (
          <div className="layout">
            <article>
              <div className="row">
                <h2>Bundles</h2>
                <button
                  className="plain"
                  aria-label="Refresh"
                  disabled={busy}
                  onClick={() => sync()}
                >
                  <RefreshCw size={18} />
                </button>
                {admin && (
                  <button onClick={() => O(!open)}>
                    {open ? (
                      "Cancel"
                    ) : (
                      <>
                        <Plus size={18} />
                        New bundle
                      </>
                    )}
                  </button>
                )}
              </div>
              {open && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    sync({
                      action: "create",
                      pickup: f.get("pickup"),
                      qty: Number(f.get("qty")),
                      shelter: Number(f.get("shelter")),
                    });
                  }}
                >
                  <label>
                    Collection point
                    <input
                      required
                      minLength={2}
                      maxLength={60}
                      name="pickup"
                      placeholder="e.g. Library steps"
                    />
                  </label>
                  <label>
                    Blankets
                    <input
                      name="qty"
                      type="number"
                      required
                      min="1"
                      max="200"
                    />
                  </label>
                  <label>
                    Destination
                    <select name="shelter" defaultValue={suggested}>
                      {homes.map((h, i) => (
                        <option key={h} value={i}>
                          {h} · {needs[i]} needed
                        </option>
                      ))}
                    </select>
                  </label>
                  <small>
                    Suggested by largest uncovered request. Check quantities
                    before assigning.
                  </small>
                  <button disabled={busy}>List bundle</button>
                </form>
              )}
              <nav>
                {[
                  "All",
                  "Ready",
                  ...(admin ? ["Claimed", "In transit"] : ["Mine"]),
                  "Delivered",
                ].map((t) => (
                  <button key={t} aria-pressed={tab === t} onClick={() => T(t)}>
                    {t}
                  </button>
                ))}
              </nav>
              {!list.length && (
                <section className="empty">
                  <PackageOpen />
                  <h3>No bundles here yet</h3>
                  {admin
                    ? "List a collection point to get started."
                    : "New pickups will appear automatically."}
                </section>
              )}
              {list.map((b) => {
                const next =
                  b.state === "Ready"
                    ? ["claim", "Claim pickup"]
                    : b.volunteer !== actor
                      ? null
                      : b.state === "Claimed"
                        ? ["collect", "Confirm pickup"]
                        : b.state === "In transit"
                          ? ["deliver", "Mark delivered"]
                          : null;
                return (
                  <section key={b.id}>
                    <div className="row">
                      <b>BR-{b.id.slice(0, 6).toUpperCase()}</b>
                      <span className={b.state === "Ready" ? "ready" : ""}>
                        {b.state}
                      </span>
                    </div>
                    <h3>
                      <MapPin size={18} />
                      {b.pickup} <ArrowRight size={18} /> {homes[b.shelter]}
                    </h3>
                    <div className="row">
                      <div>
                        {b.qty} blankets · {b.volunteer || "Unassigned"}
                      </div>
                      {!admin && next && (
                        <button
                          disabled={busy}
                          onClick={() => sync({ action: next[0], id: b.id })}
                        >
                          {next[1]}
                        </button>
                      )}
                    </div>
                    <details>
                      <summary>Journey · {fmt(b.created)}</summary>
                      {(
                        [
                          "created",
                          "claimed",
                          "collected",
                          "delivered",
                        ] as const
                      ).map(
                        (k) =>
                          b[k] && (
                            <p key={k}>
                              {k} · {fmt(b[k]!)} IST ·{" "}
                              {k === "created" ? "Coordinator" : b.volunteer}
                            </p>
                          ),
                      )}
                    </details>
                  </section>
                );
              })}
            </article>
            <aside>
              <section>
                <h2>Shelter requests</h2>
                <small>Blankets assigned toward each request</small>
                {homes.map((h, i) => (
                  <div className="home" key={h}>
                    <div className="row">
                      <strong>{h}</strong>
                      {needs[i]} left
                    </div>
                    <progress value={targets[i] - needs[i]} max={targets[i]} />
                    <small>
                      {sum(items.filter((b) => b.shelter === i))} assigned /{" "}
                      {targets[i]} requested
                    </small>
                  </div>
                ))}
              </section>
              <section>
                <h2>
                  <CheckCircle2 /> Delivered
                </h2>
                <h1>{done}</h1>blankets received
              </section>
            </aside>
          </div>
        )}
        <footer>
          Blanket Run &nbsp; / &nbsp; Fictional campus drive · All times IST
        </footer>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
