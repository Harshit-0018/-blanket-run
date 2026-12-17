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
import { homes, targets as defaults, points } from "./relief";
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
  routeId?: string;
  fromShelter?: number;
  acknowledged?: number;
  claimed?: number;
  reservation?: string;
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
function wholeFits(needs: number[], qty: number) {
  return needs
    .map((n, i) => ({ n, i }))
    .filter((x) => x.n >= qty)
    .sort((a, b) => a.n - b.n || a.i - b.i);
}
function App() {
  const [targets, setTargets] = useState(defaults);
  const [revision, setRevision] = useState(0);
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
  const pending = useRef<null | {
    action: "create";
    requestId: string;
    pickup: FormDataEntryValue | null;
    qty: number;
    shelter: number;
    expectedAssigned: number;
    expectedTarget: number;
    confirmSurplus: boolean;
  }>(null);
  const [retry, setRetry] = useState(false);
  const [extra, setExtra] = useState("");
  const [offline, setOffline] = useState(false);
  const [offset, setOffset] = useState(0);
  const [clock, tick] = useState(Date.now());
  const [highlight, highlightId] = useState("");
  useEffect(() => {
    if (!items.some((b) => b.expires) || page !== "Board") return;
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [items.some((b) => b.expires), page]);
  function accept(snapshot: {
    items: Bundle[];
    serverTime: number;
    targets: number[];
    revision: number;
  }) {
    I(snapshot.items);
    setTargets(snapshot.targets ?? defaults);
    setRevision(snapshot.revision ?? 0);
    setTime(Date.now());
    setOffset(snapshot.serverTime - Date.now());
    tick(Date.now());
    setOffline(false);
  }
  function beginListing() {
    pending.current = null;
    setRetry(false);
    setExtra("");
    M("");
    O(true);
  }

  const admin = actor === "Coordinator";
  const needs = homes.map((_, i) =>
    Math.max(0, targets[i] - sum(items.filter((b) => b.shelter === i))),
  );
  const largest = needs.indexOf(Math.max(...needs));
  const done = sum(items.filter((b) => b.state === "Delivered"));
  async function sync(data?: object, quiet = false, code = key) {
    const n = ++seq.current;
    let wrote = false;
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
      if (res.status === 401 && n === seq.current) {
        A("");
        sessionStorage.removeItem("drive");
      }
      const json = await res.json();
      if (res.status === 409) {
        pending.current = null;
        setRetry(false);
        setExtra("");

        const fresh = await fetch("/api", {
          signal: AbortSignal.timeout(8000),
          headers: { authorization: "Bearer " + code },
        }).then((r) => r.json());
        if (fresh.items && seq.current === n) {
          if (body && "action" in body && body.action === "release") {
            T("All");
            setQuery("");
          }
          accept(fresh);
          if (
            body &&
            "action" in body &&
            body.action === "claim" &&
            "id" in body
          ) {
            const owner = fresh.items.find(
              (b: Bundle) => b.id === body.id,
            )?.volunteer;
            if (owner)
              json.message =
                "Already claimed by " +
                owner +
                ". Choose another ready pickup.";
          }
        }
      }
      if (!res.ok) {
        if (res.status === 400) {
          pending.current = null;
          setRetry(false);
        }
        throw Error(
          json.message || "The request failed. Refresh before trying again.",
        );
      }
      return json;
    }
    try {
      if (data) {
        const outcome = await api(data);
        if (outcome.results) {
          setTrial(outcome);
          return;
        }
        wrote = true;
        if (outcome.requestUpdated) {
          const fresh = await api();
          accept(fresh);
          setPage("Board");
          T("All");
          setQuery("");
          M("Board updated. Shelter request saved. Review any flagged trips.");
          return;
        }
        pending.current = null;
        setRetry(false);
        O(false);
        if (admin || outcome.state === "Ready") {
          T("All");
          setQuery("");
        } else if (tab === "Ready") T("Mine");
        highlightId(outcome.id);
        I((list) => [outcome, ...list.filter((row) => row.id !== outcome.id)]);
        if (page === "Plan") {
          consume.current?.(outcome.qty);
          consume.current = null;
        } else setPage("Board");
        const feedback: Record<string, string> = {
          Ready: !admin
            ? "Reservation released. Another volunteer can collect it."
            : "Listed at " + outcome.pickup + ".",
          Claimed: "Reserved for you. Confirm pickup within 15 minutes.",
          "In transit":
            "Pickup confirmed. Ask the shelter for the handover code.",
          Delivered:
            "Delivery confirmed. " + outcome.qty + " blankets recorded.",
        };
        const action = "action" in data ? data.action : "";
        M(
          "Board updated. " +
            (action === "reroute"
              ? "Destination changed. Waiting for acknowledgment."
              : action === "ack"
                ? "Destination acknowledged."
                : feedback[outcome.state]),
        );
      }
      const r = await api();
      if (n === seq.current) {
        A(r.actor);
        accept(r);
        sessionStorage.drive = code;
        K(code);

        if (quiet)
          M((m) =>
            m.startsWith("Offline") || m.startsWith("Saved.") ? "" : m,
          );
      }
    } catch (e) {
      if (n !== seq.current) return;
      if (
        pending.current &&
        data &&
        "action" in data &&
        data.action === "create"
      ) {
        setRetry(true);
        M(
          "Save status unknown. Retry the same listing safely, or close and check the board.",
        );
        return;
      }
      if (e instanceof TypeError || e instanceof DOMException || wrote) {
        setOffline(true);
        M(
          wrote
            ? "Saved. The latest board is unavailable. Refresh to reconnect."
            : "Offline or disconnected. Check the board before trying again.",
        );
        return;
      }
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
    if (!actor || busy || page === "Cold wave" || (open && retry)) return;
    let reading = false;
    const refresh = async () => {
      if (document.hidden || reading) return;
      reading = true;
      try {
        await sync(undefined, true);
      } finally {
        reading = false;
      }
    };
    const timer = setInterval(refresh, 5000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [actor, busy, page, open, retry]);
  const list = items.filter(
    (b) =>
      tab === "All" ||
      (tab === "Mine" ? b.volunteer === actor : b.state === tab),
  );
  useEffect(() => {
    if (!msg.startsWith("Board updated.")) return;
    const t = setTimeout(() => M(""), 3500);
    return () => clearTimeout(t);
  }, [msg]);
  // Prefer the closest whole-bundle fit. Fall back to the largest open request.
  const fits = wholeFits(needs, Number(qty));
  const suggested = Number(qty) > 0 && fits.length ? fits[0].i : largest;
  const destination =
    retry && pending.current
      ? pending.current.shelter
      : manual
        ? dest
        : suggested;
  const assigned = sum(items.filter((b) => b.shelter === destination));
  const excess = Number(qty) > needs[destination];
  const consent = [destination, qty, assigned, targets[destination]].join("/");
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
  if (!admin) {
    const rank = (b: Bundle) =>
      b.volunteer === actor && b.state !== "Delivered"
        ? 0
        : b.state === "Ready"
          ? 1
          : 2;
    visible.sort(
      (a, b) =>
        rank(a) - rank(b) || (a.expires ?? Infinity) - (b.expires ?? Infinity),
    );
  }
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
      className={
        "message " + (msg.startsWith("Board updated.") ? "success" : "")
      }
    >
      {msg.startsWith("Board updated.") ? <CheckCircle2 /> : <AlertCircle />}
      {msg}
      <button
        type="button"
        className="icon"
        aria-label="Dismiss"
        onClick={() => M("")}
      >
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
                  width:
                    Math.min(
                      100,
                      (100 * sum(group)) / Math.max(1, targets[i]),
                    ) + "%",
                }}
              />
              <div
                style={{
                  width:
                    Math.min(100, (100 * received) / Math.max(1, targets[i])) +
                    "%",
                }}
              />
            </div>
            <small>
              {received} delivered · {needs[i]} needed
              {sum(group) > targets[i]
                ? " · " + (sum(group) - targets[i]) + " extra"
                : ""}
            </small>
            {admin && (
              <details className="editRequest" key={revision}>
                <summary>Edit request for {h}</summary>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    sync({
                      action: "request",
                      shelter: i,
                      revision,
                      qty: Number(new FormData(e.currentTarget).get("amount")),
                    });
                  }}
                >
                  <label>
                    Total requested, including deliveries
                    <input
                      name="amount"
                      type="number"
                      min={0}
                      max={99999}
                      required
                      defaultValue={targets[i]}
                    />
                  </label>
                  <button disabled={busy}>Save request</button>
                </form>
              </details>
            )}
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
                    onClick={() => {
                      if (page === "Cold wave" && p !== page)
                        void sync(undefined, true);
                      setPage(p);
                    }}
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
                  targets={targets}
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
                    beginListing();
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
                  {offline ? "Connection interrupted · " : ""}Last synced{" "}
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
                              beginListing();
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
                        const secs = b.expires
                          ? Math.max(
                              0,
                              Math.ceil((b.expires - clock - offset) / 1000),
                            )
                          : null;
                        const room = Math.max(
                          0,
                          targets[b.shelter] -
                            sum(
                              items.filter(
                                (x) => x.shelter === b.shelter && x.id !== b.id,
                              ),
                            ),
                        );
                        const reviewTrip =
                          admin && b.state === "In transit" && room < b.qty;
                        const alternate = reviewTrip
                          ? wholeFits(needs, b.qty).find(
                              (x) => x.i !== b.shelter,
                            )?.i
                          : undefined;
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
                          <section
                            className={
                              b.id === highlight ? "card recent" : "card"
                            }
                            key={b.id}
                          >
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
                                  disabled={busy || secs === 0}
                                  onClick={() =>
                                    sync({ action: next[0], id: b.id })
                                  }
                                >
                                  {next[1]}
                                  <ArrowRight />
                                </button>
                              )}
                            </div>
                            {b.routeId && (
                              <div className="redirect">
                                <strong>
                                  {homes[b.fromShelter!]} → {homes[b.shelter]}
                                </strong>
                                <p>
                                  {b.acknowledged
                                    ? b.volunteer +
                                      " acknowledged at " +
                                      fmt(b.acknowledged) +
                                      " IST"
                                    : "Waiting for " +
                                      b.volunteer +
                                      " to acknowledge the new destination."}
                                </p>
                                {b.volunteer === actor &&
                                  !b.acknowledged &&
                                  b.state === "In transit" && (
                                    <button
                                      disabled={busy}
                                      onClick={() =>
                                        sync({
                                          action: "ack",
                                          id: b.id,
                                          routeId: b.routeId,
                                        })
                                      }
                                    >
                                      Acknowledge destination
                                    </button>
                                  )}
                              </div>
                            )}
                            {reviewTrip && (
                              <div className="redirect warning">
                                <strong>Destination needs review</strong>
                                <p>
                                  {homes[b.shelter]} has room for {room} of
                                  these {b.qty} blankets.
                                </p>
                                {alternate === undefined ? (
                                  <p>
                                    No other shelter can take all {b.qty}. Keep
                                    the current assignment for review.
                                  </p>
                                ) : (
                                  <>
                                    <p>
                                      Move all {b.qty} to {homes[alternate]} (
                                      {needs[alternate]} spaces). {b.volunteer}{" "}
                                      stays assigned and must acknowledge the
                                      change. The old code will expire.
                                    </p>
                                    <button
                                      disabled={busy}
                                      onClick={() =>
                                        sync({
                                          action: "reroute",
                                          id: b.id,
                                          shelter: alternate,
                                          revision,
                                          routeId: b.routeId,
                                        })
                                      }
                                    >
                                      Confirm reroute to {homes[alternate]}
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                            {b.expires && (
                              <div
                                className={
                                  secs !== null && secs < 120
                                    ? "hold urgent"
                                    : "hold"
                                }
                              >
                                <Clock />
                                {secs === 0 ? (
                                  "Hold ended. Refreshing availability…"
                                ) : (
                                  <>
                                    <strong>
                                      {Math.floor((secs || 0) / 60)}:
                                      {String((secs || 0) % 60).padStart(
                                        2,
                                        "0",
                                      )}{" "}
                                      left
                                    </strong>{" "}
                                    Collect by {fmt(b.expires)} IST
                                  </>
                                )}
                              </div>
                            )}
                            {next?.[0] === "collect" &&
                              !admin &&
                              secs !== 0 && (
                                <button
                                  className="release"
                                  disabled={busy}
                                  onClick={() =>
                                    sync({
                                      action: "release",
                                      id: b.id,
                                      reservation: b.reservation,
                                      claimed: b.claimed,
                                    })
                                  }
                                >
                                  Release reservation
                                </button>
                              )}
                            {b.expired && (
                              <div className="hold">
                                Previous hold expired. Available again.
                              </div>
                            )}
                            {admin && b.pin && (
                              <details
                                key={b.routeId ?? "original"}
                                className="receipt"
                              >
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
                            {!admin &&
                              (!b.routeId || b.acknowledged !== undefined) &&
                              next?.[0] === "deliver" && (
                                <form
                                  key={b.routeId ?? "original"}
                                  className="verify"
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    sync({
                                      action: "deliver",
                                      routeId: b.routeId,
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
              onCancel={(e) => {
                if (busy) e.preventDefault();
                else {
                  pending.current = null;
                  setRetry(false);
                  O(false);
                  M("");
                }
              }}
              aria-labelledby="create"
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!pending.current) {
                    setManual(true);
                    setDest(destination);
                    pending.current = {
                      action: "create",
                      requestId: crypto.randomUUID(),
                      pickup: new FormData(e.currentTarget).get("pickup"),
                      qty: Number(qty),
                      shelter: destination,
                      expectedAssigned: assigned,
                      expectedTarget: targets[destination],
                      confirmSurplus: excess && extra === consent,
                    };
                  }
                  sync(pending.current);
                }}
                key={String(open)}
              >
                <div className="row">
                  <h2 id="create">New bundle</h2>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label="Close"
                    className="icon"
                    onClick={() => {
                      pending.current = null;
                      setRetry(false);
                      O(false);
                      M("");
                    }}
                  >
                    <X />
                  </button>
                </div>
                {open && message}
                <fieldset disabled={busy || retry}>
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
                    {retry
                      ? "Retry keeps the same load and destination."
                      : Number(qty) > needs[destination]
                        ? "This exceeds the outstanding request by " +
                          (Number(qty) - needs[destination]) +
                          " blankets."
                        : remaining
                          ? manual
                            ? "Selected destination. Confirm the quantity and shelter before listing."
                            : Number(qty) > 0
                              ? homes[suggested] +
                                " is the closest fit without splitting the bundle."
                              : homes[suggested] +
                                " has the largest unmet request."
                          : "All requests are covered."}
                  </small>
                  {excess && !retry && (
                    <label className="consent">
                      <input
                        type="checkbox"
                        checked={extra === consent}
                        onChange={(e) =>
                          setExtra(e.target.checked ? consent : "")
                        }
                      />
                      I confirmed {homes[destination]} can accept{" "}
                      {Number(qty) - needs[destination]} extra.
                    </label>
                  )}
                </fieldset>
                <button
                  disabled={busy || (!retry && excess && extra !== consent)}
                >
                  {retry ? "Retry same listing" : "List bundle"}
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
