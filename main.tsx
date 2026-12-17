import Hills from "./Hills";
import {
  Search,
  Truck,
  House,
  History,
  Box,
  ChevronDown,
  X,
  AlertCircle,
  HandHeart,
  UserRound,
  Clock,
  ArrowUpRight,
} from "lucide-react";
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
import Operations from "./Operations";
import { homes, targets, points } from "./relief";
export type Bundle = {
  id: string;
  qty: number;
  pickup: string;
  shelter: number;
  state: string;
  volunteer?: string;
  expires?: number;
  expired?: number;
  previous?: string;
  pin?: string;
  created: number;
  claimed?: number;
  collected?: number;
  delivered?: number;
};
const sum = (items: Bundle[]) => items.reduce((a, b) => a + b.qty, 0);
const fmt = (t: number) =>
  new Date(t).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
type Result = { name: string; status: number; ms: number };
function App() {
  const [trial, setTrial] = useState<{
    results: Result[];
    trial: string;
  } | null>(null);
  const consume = useRef<((n: number) => void) | null>(null);
  const [manual, setManual] = useState(false);
  const [key, K] = useState(sessionStorage.drive || ""),
    [actor, A] = useState(""),
    [items, I] = useState<Bundle[]>([]),
    [msg, M] = useState(""),
    [busy, B] = useState(false),
    [tab, T] = useState("All"),
    [open, O] = useState(false);
  const [page, setPage] = useState("Board"),
    [query, setQuery] = useState(""),
    [time, setTime] = useState(0),
    [dest, setDest] = useState(0),
    [qty, setQty] = useState("");
  const seq = useRef(0);
  const admin = actor === "Coordinator";
  const needs = homes.map((_, i) =>
    Math.max(0, targets[i] - sum(items.filter((b) => b.shelter === i))),
  );
  const largest = needs.indexOf(Math.max(...needs));
  const done = sum(items.filter((b) => b.state === "Delivered"));
  async function sync(data?: object, quiet = false, code = key) {
    const n = ++seq.current;
    if (!quiet) {
      B(true);
      M("");
    }
    async function api(body?: object) {
      const res = await fetch("/api", {
        method: body ? "POST" : "GET",
        headers: {
          authorization: "Bearer " + code,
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
      if (res.status === 409) {
        const fresh = await fetch("/api", {
          signal: AbortSignal.timeout(8000),
          headers: { authorization: "Bearer " + code },
        }).then((r) => r.json());
        if (fresh.items) {
          I(fresh.items);
          setTime(Date.now());
        }
      }
      if (!res.ok) throw Error(json.message);
      return json;
    }
    try {
      if (data) {
        const outcome = await api(data);
        if (outcome.results) {
          setTrial(outcome);
          return;
        }
        O(false);
        T("All");
        setQuery("");
        if (page === "Plan") {
          consume.current?.(outcome.qty);
          consume.current = null;
        } else setPage("Board");
        M("Board updated.");
      }
      const r = await api();
      if (n === seq.current) {
        A(r.actor);
        I(r.items);
        sessionStorage.drive = code;
        K(code);
        setTime(Date.now());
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
    if (!actor || busy || page === "Cold wave") return;
    const timer = setInterval(() => sync(undefined, true), 5000);
    return () => clearInterval(timer);
  }, [actor, busy, page]);
  const list = items.filter(
    (b) =>
      tab === "All" ||
      (tab === "Mine" ? b.volunteer === actor : b.state === tab),
  );
  useEffect(() => {
    if (msg !== "Board updated.") return;
    const t = setTimeout(() => M(""), 3500);
    return () => clearTimeout(t);
  }, [msg]);
  // Prefer the closest whole-bundle fit. Fall back to the largest open request.
  const fits = needs
    .map((n, i) => ({ n, i }))
    .filter((x) => x.n >= Number(qty))
    .sort((a, b) => a.n - b.n);
  const suggested = Number(qty) > 0 && fits.length ? fits[0].i : largest;
  const destination = manual ? dest : suggested;
  const [prefill, setPrefill] = useState("");
  const special = ["Plan", "Map", "Impact", "Cold wave"].includes(page);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  const visible = list.filter((b) =>
    [b.pickup, homes[b.shelter], b.volunteer, ref(b)]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const history = items
    .flatMap((b) =>
      (
        ["created", "claimed", "expired", "collected", "delivered"] as const
      ).flatMap((k) => (b[k] ? [{ b, k, at: b[k]! }] : [])),
    )
    .sort((a, b) => b.at - a.at);
  function ref(b: Bundle) {
    return "BR-" + b.id.slice(0, 6).toUpperCase();
  }
  const total = sum(items);
  const remaining = needs.reduce((a, b) => a + b, 0);
  const message = msg && (
    <div
      role="status"
      className={"message " + (msg === "Board updated." ? "success" : "")}
    >
      {msg === "Board updated." ? <CheckCircle2 /> : <AlertCircle />}
      {msg}
      <button className="icon" aria-label="Dismiss" onClick={() => M("")}>
        <X />
      </button>
    </div>
  );
  const shelters = (
    <section className="panel">
      <h2>
        <House />
        Shelter requests
      </h2>
      <p>
        {remaining} {remaining === 1 ? "blanket" : "blankets"} still needed
      </p>
      {homes.map((h, i) => {
        const group = items.filter((b) => b.shelter === i),
          received = sum(group.filter((b) => b.state === "Delivered"));
        return (
          <div className="home" key={h}>
            <div className="row">
              <strong>{h}</strong>
              <small>
                {sum(group)} / {targets[i]}
              </small>
            </div>
            <div className="track">
              <div
                style={{
                  width: Math.min(100, (100 * sum(group)) / targets[i]) + "%",
                }}
              />
              <div
                style={{
                  width: Math.min(100, (100 * received) / targets[i]) + "%",
                }}
              />
            </div>
            <small>
              {received} delivered · {needs[i]} needed
              {sum(group) > targets[i]
                ? " · " + (sum(group) - targets[i]) + " extra"
                : ""}
            </small>
          </div>
        );
      })}
      <div className="legend">
        <i />
        Delivered
        <i />
        Assigned, pending
      </div>
    </section>
  );
  const activity = (all = false) => (
    <section className="panel">
      <h2>
        <History />
        {all ? "Drive activity" : "Recent activity"}
      </h2>
      {!history.length && <p>Bundle updates will appear here.</p>}
      {history.slice(0, all ? undefined : 3).map(({ b, k, at }) => (
        <div className="event" key={b.id + k}>
          <b>
            {k === "created" ? "Coordinator" : b.volunteer || b.previous}{" "}
            {k === "created"
              ? "listed"
              : k === "expired"
                ? "lost the hold on"
                : k}{" "}
            {b.qty} blankets
          </b>
          <br />
          <small>
            {ref(b)} · {fmt(at)}
          </small>
          {all && (
            <div>
              {b.pickup} → {homes[b.shelter]}
            </div>
          )}
        </div>
      ))}
      {!all && history.length > 3 && (
        <button className="link" onClick={() => setPage("Activity")}>
          View all activity <ArrowUpRight />
        </button>
      )}
    </section>
  );
  return (
    <>
      <header>
        <div className="wrap">
          <strong className="brand">
            <Layers />
            Blanket Run
          </strong>
          {actor ? (
            <>
              <nav>
                {[
                  "Board",
                  ...(admin ? ["Plan"] : []),
                  "Map",
                  "Impact",
                  "Cold wave",
                  "Activity",
                  "Shelters",
                ].map((p) => (
                  <button
                    key={p}
                    aria-pressed={page === p}
                    onClick={() => setPage(p)}
                  >
                    {p}
                  </button>
                ))}
              </nav>
              <button
                className="link account"
                title="Sign out"
                onClick={() => {
                  sessionStorage.removeItem("drive");
                  location.reload();
                }}
              >
                <UserRound />
                {actor}
                <LogOut />
              </button>
            </>
          ) : (
            <small>Campus winter drive &nbsp; / &nbsp; 2026</small>
          )}
        </div>
      </header>
      <main className="wrap">
        {!actor ? (
          <div className="welcome">
            <section className="intro">
              <label>WINTER RELIEF · 2026</label>
              <h1>
                Every blanket
                <br />
                accounted for.
              </h1>
              <p>
                Connect campus collections to shelter requests, one pickup at a
                time.
              </p>
              <Hills />
            </section>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sync();
              }}
            >
              <HandHeart size={38} />
              <h2>Join the drive</h2>
              <p>Enter the code from your drive coordinator.</p>
              {message}
              <label>
                Drive code
                <input
                  required
                  type="password"
                  autoComplete="current-password"
                  placeholder="Enter your code"
                  value={key}
                  onChange={(e) => K(e.target.value)}
                />
              </label>
              <button disabled={busy}>
                Open board <ArrowRight />
              </button>
              {["localhost", "127.0.0.1"].includes(location.hostname) && (
                <div className="quick">
                  <small>Local demo · Choose a role</small>
                  <div className="row">
                    {["desk", "mira", "dev"].map((code, i) => (
                      <button
                        type="button"
                        disabled={busy}
                        className="soft"
                        key={code}
                        onClick={() => sync(undefined, false, code)}
                      >
                        {["Coordinator", "Mira", "Dev"][i]}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </form>
          </div>
        ) : (
          <>
            {special ? (
              <>
                {!open && message}
                <Operations
                  key={page}
                  items={items}
                  admin={admin}
                  page={page}
                  review={(pickup, i, q, afterListing) => {
                    consume.current = afterListing;
                    setPrefill(pickup);
                    setDest(i);
                    setManual(true);
                    setQty(String(q));
                    M("");
                    O(true);
                  }}
                />
              </>
            ) : (
              <>
                {" "}
                <section className="hero">
                  <Hills />
                  <div>
                    <label>CAMPUS WINTER DRIVE &nbsp; / &nbsp; 2026</label>
                    <h1>{admin ? "Drive overview" : "Pickup board"}</h1>
                    <p>
                      {admin
                        ? remaining +
                          (remaining === 1 ? " blanket" : " blankets") +
                          " still needed across the drive."
                        : items.filter((b) => b.state === "Ready").length +
                          (items.filter((b) => b.state === "Ready").length === 1
                            ? " pickup available · "
                            : " pickups available · ") +
                          items.filter(
                            (b) =>
                              b.volunteer === actor && b.state !== "Delivered",
                          ).length +
                          " active for you"}
                    </p>
                  </div>
                </section>
                <div className="metrics">
                  {[
                    [Layers, total, "Blankets listed"],
                    [
                      Box,
                      items.filter((b) => b.state === "Ready").length,
                      "Open pickups",
                    ],
                    [
                      Truck,
                      sum(items.filter((b) => b.state === "In transit")),
                      "In transit",
                    ],
                    [CheckCircle2, done, "Blankets delivered"],
                  ].map(([Icon, value, title]: any) => (
                    <div key={title}>
                      <Icon />
                      <div>
                        <small>{title}</small>
                        <strong>{value}</strong>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="sync">
                  <Clock />
                  Last synced{" "}
                  {new Date(time).toLocaleTimeString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  })}{" "}
                  IST
                  <button
                    aria-label="Refresh"
                    className="icon"
                    disabled={busy}
                    onClick={() => sync()}
                  >
                    <RefreshCw />
                  </button>
                </div>
                {!open && message}
                {admin && page === "Board" && (
                  <details className="race">
                    <summary>
                      <span>Live test</span> Can two volunteers claim one
                      bundle? <ChevronDown />
                    </summary>
                    <p>
                      Send two competing writes for one test pickup. The test
                      uses a separate record and leaves drive totals unchanged.
                    </p>
                    <button
                      disabled={busy}
                      onClick={() => {
                        setTrial(null);
                        sync({ action: "race" });
                      }}
                    >
                      Run claim race <ArrowRight />
                    </button>
                    <div aria-live="polite">
                      {trial && (
                        <>
                          <div className="results">
                            {trial.results.map((r) => (
                              <div
                                key={r.name}
                                className={r.status === 200 ? "won" : "lost"}
                              >
                                <strong>{r.name}</strong>
                                <h3>
                                  {r.status === 200
                                    ? "Pickup reserved"
                                    : "Already claimed"}
                                </h3>
                                <code>
                                  {r.status === 200 ? "200 OK" : "409 Conflict"}{" "}
                                  · {r.ms} ms
                                </code>
                              </div>
                            ))}
                          </div>
                          <small>
                            Trial {trial.trial.slice(0, 8)} · One winner, one
                            conflict. Times include the database client round
                            trip. The first write changes Ready to Claimed, so
                            the second fails its condition.
                          </small>
                        </>
                      )}
                    </div>
                  </details>
                )}
                <div className="layout">
                  {page === "Activity" ? (
                    activity(true)
                  ) : page === "Shelters" ? (
                    shelters
                  ) : (
                    <article>
                      <div className="row">
                        <h2>Bundles</h2>
                        {admin && (
                          <button
                            onClick={() => {
                              setPrefill("");
                              setManual(false);
                              setQty("");
                              M("");
                              O(true);
                            }}
                          >
                            <Plus />
                            New bundle
                          </button>
                        )}
                      </div>
                      <div className="search">
                        <Search />
                        <input
                          type="search"
                          aria-label="Search bundles"
                          placeholder="Search pickup, shelter, volunteer or ID"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                        />
                      </div>
                      <nav>
                        {[
                          "All",
                          "Ready",
                          ...(admin ? ["Claimed", "In transit"] : ["Mine"]),
                          "Delivered",
                        ].map((t) => (
                          <button
                            key={t}
                            aria-pressed={tab === t}
                            onClick={() => T(t)}
                          >
                            {t}
                          </button>
                        ))}
                      </nav>
                      {!visible.length && (
                        <div className="empty">
                          <PackageOpen size={40} />
                          <h3>
                            {items.length
                              ? "No matching bundles"
                              : "No bundles yet"}
                          </h3>
                          {items.length ? (
                            <button
                              className="soft"
                              onClick={() => {
                                T("All");
                                setQuery("");
                              }}
                            >
                              Clear filters
                            </button>
                          ) : admin ? (
                            "Use New bundle to list the first pickup."
                          ) : (
                            "New pickups appear automatically."
                          )}
                        </div>
                      )}
                      {visible.map((b) => {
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
                          <section className="card" key={b.id}>
                            <div className="row">
                              <code>{ref(b)}</code>
                              <span data-state={b.state}>{b.state}</span>
                            </div>
                            <h3>
                              <MapPin />
                              {b.pickup}
                              <ArrowRight />
                              {homes[b.shelter]}
                            </h3>
                            <div className="row meta">
                              <div>
                                <Layers />
                                {b.qty} blankets <UserRound />
                                {b.volunteer || "Unassigned"}
                              </div>
                              {!admin && next && next[0] !== "deliver" && (
                                <button
                                  disabled={busy}
                                  onClick={() =>
                                    sync({ action: next[0], id: b.id })
                                  }
                                >
                                  {next[1]}
                                  <ArrowRight />
                                </button>
                              )}
                            </div>
                            {b.expires && (
                              <div className="hold">
                                <Clock />
                                Collect by {fmt(b.expires)} IST · 15-minute hold
                              </div>
                            )}
                            {b.expired && (
                              <div className="hold">
                                Previous hold expired. Available again.
                              </div>
                            )}
                            {admin && b.pin && (
                              <details className="receipt">
                                <summary>
                                  Reveal handover code <ChevronDown />
                                </summary>
                                <strong data-testid="handover">{b.pin}</strong>
                                <p>
                                  Share with the receiving shelter privately.
                                  The volunteer enters it at delivery.
                                </p>
                              </details>
                            )}
                            {!admin && next?.[0] === "deliver" && (
                              <form
                                className="verify"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  sync({
                                    action: "deliver",
                                    id: b.id,
                                    pin: new FormData(e.currentTarget).get(
                                      "pin",
                                    ),
                                  });
                                }}
                              >
                                <label>
                                  Handover code
                                  <input
                                    name="pin"
                                    type="password"
                                    inputMode="numeric"
                                    autoComplete="off"
                                    pattern="[0-9]{7}"
                                    required
                                    maxLength={7}
                                    placeholder="7 digits from shelter"
                                  />
                                </label>
                                <button disabled={busy}>
                                  Mark delivered <CheckCircle2 />
                                </button>
                              </form>
                            )}
                            <details>
                              <summary>
                                Journey · {fmt(b.created)}
                                <ChevronDown />
                              </summary>
                              {history
                                .filter((e) => e.b === b)
                                .reverse()
                                .map(({ k, at }) => (
                                  <div className="event" key={k}>
                                    {k === "created"
                                      ? "Coordinator"
                                      : b.volunteer || b.previous}{" "}
                                    {k} · {fmt(at)} IST
                                  </div>
                                ))}
                            </details>
                          </section>
                        );
                      })}
                    </article>
                  )}
                  <aside>
                    {page === "Shelters" ? activity() : shelters}
                    {page === "Board" && activity()}
                  </aside>
                </div>
              </>
            )}
            <dialog
              ref={dialog}
              onCancel={() => O(false)}
              aria-labelledby="create"
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sync({
                    action: "create",
                    pickup: new FormData(e.currentTarget).get("pickup"),
                    qty: Number(qty),
                    shelter: destination,
                  });
                }}
                key={String(open)}
              >
                <div className="row">
                  <h2 id="create">New bundle</h2>
                  <button
                    type="button"
                    aria-label="Close"
                    className="icon"
                    onClick={() => O(false)}
                  >
                    <X />
                  </button>
                </div>
                {open && message}
                <label>
                  Collection point
                  <input
                    required
                    minLength={2}
                    maxLength={60}
                    name="pickup"
                    list="sites"
                    defaultValue={prefill}
                    placeholder="e.g. Library steps"
                  />
                  <datalist id="sites">
                    {points.map((x) => (
                      <option key={x} value={x} />
                    ))}
                  </datalist>
                </label>
                <label>
                  Blankets
                  <input
                    required
                    readOnly={page === "Plan"}
                    name="qty"
                    type="number"
                    min="1"
                    max="200"
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                  />
                </label>
                <label>
                  Destination
                  <select
                    value={destination}
                    onChange={(e) => {
                      setManual(true);
                      setDest(Number(e.target.value));
                    }}
                  >
                    {homes.map((h, i) => (
                      <option value={i} key={h}>
                        {h} · {needs[i]} needed
                      </option>
                    ))}
                  </select>
                </label>
                <small>
                  {Number(qty) > needs[destination]
                    ? "This exceeds the outstanding request by " +
                      (Number(qty) - needs[destination]) +
                      " blankets."
                    : remaining
                      ? manual
                        ? "Selected destination. Confirm the quantity and shelter before listing."
                        : Number(qty) > 0
                          ? homes[suggested] +
                            " is the closest fit without splitting the bundle."
                          : homes[suggested] + " has the largest unmet request."
                      : "All requests are covered."}
                </small>
                <button disabled={busy}>
                  List bundle
                  <ArrowRight />
                </button>
              </form>
            </dialog>
          </>
        )}
        <footer>
          Blanket Run &nbsp; / &nbsp; Fictional campus drive · All times IST
        </footer>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
