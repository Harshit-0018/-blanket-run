import {useLive} from "./live";
import { currentDrive, pinnedDrive, enterDrive, forgetDrive, type Mode } from "./workspace";
import Hills from "./Hills";
import {
  LayoutDashboard, ClipboardList, Map as MapIcon, ChartColumn, Snowflake,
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
import Operations, { BoardRoutes } from "./Operations";
import "./design.css";
import { homes, targets as defaults, points } from "./relief";
const navigation = {
  Board: LayoutDashboard, Plan: ClipboardList, Map: MapIcon,
  Impact: ChartColumn, "Cold wave": Snowflake, Activity: History, Shelters: House,
};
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
function BoardLoading({role}:{role:string}) {
  return (
    <section className="loadingBoard" role="status">
      <strong>Opening your drive…</strong>
      <p>{demoRoles.find(r=>r.id===role)?.name} · Checking current assignments</p>
      <div aria-hidden="true">{Array.from({length: 8}, (_, i) => <i key={i} />)}</div>
    </section>
  );
}

const demoRoles = [
  { id: "desk", name: "Coordinator", hint: "List bundles and manage shelters", icon: LayoutDashboard },
  { id: "mira", name: "Mira", hint: "Volunteer · Claim and deliver", icon: Truck },
  { id: "dev", name: "Dev", hint: "Volunteer · Confirm route changes", icon: UserRound },
];

function App() {
  const [resource, setResource] = useState(()=>pinnedDrive() && sessionStorage.demoRole &&
    sessionStorage.supply==="jackets"?"jackets":"blankets");
  function change(name:string) {
    sessionStorage.supply=name;
    setResource(name);
  }
  return <DriveBoard key={resource} resource={resource} change={change}/>;
}
function DriveBoard({resource,change}:{resource:string;change:(name:string)=>void}) {
  const unit=resource.slice(0,-1);
  const title=resource==="jackets"?"Jackets":"Blankets";
  const [socket,setSocket]=useState("");
  const onNotice=useRef<()=>void>(()=>{});
  const notice=useRef(()=>onNotice.current());

  const [joining, setJoining] = useState("");
  const [drive, setDrive] = useState(currentDrive);
  const [mode, setMode] = useState<Mode>("sample");
  const [fresh, setFresh] = useState(false);
  function chooseMode(next: Mode) {
    setMode(next);
    setFresh(true);
  }
  async function join(id: string) {
    setJoining(id);
    B(true);
    M("");
    try {
      sessionStorage.supply=resource;
      const joined = await enterDrive(mode, fresh);
      setDrive(joined);
      setMode(joined.mode);
      setFresh(false);
      await sync(undefined, false, id, joined.workspace);
    } catch (e) {
      M("Couldn’t open the drive. Check your connection and try again.");
      B(false);
    }
  }
  const [working, setWorking] = useState<{action?: string; id?: string; shelter?: number}>({});
  const [failedDelivery, setFailedDelivery] = useState("");
  const [targets, setTargets] = useState(defaults);
  const [revision, setRevision] = useState(0);
  const [trial, setTrial] = useState<{
    results: Result[];
    trial: string;
    region?: string;
    confirmedWinner?: string;
    writeUnits?: number;
  } | null>(null);
  const consume = useRef<((n: number) => void) | null>(null);
  const [manual, setManual] = useState(false);
  const [role, setRole] = useState(() => pinnedDrive() ? demoRoles.find(r => r.id === sessionStorage.demoRole)?.id ?? "" : ""),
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
  type Diagnostics = {region: string | null; reopened: number; elapsed?: number};
  const [diagnostics, setDiagnostics] = useState<Diagnostics>();
  function accept(snapshot: {
    operations?: Diagnostics;
    items: Bundle[];
    socket?: string;
    serverTime: number;
    targets: number[];
    revision: number;
  }) {
    setDiagnostics(snapshot.operations);
    setSocket(snapshot.socket ?? "");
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
  async function sync(data?: object, quiet = false, selected = role, workspace = drive?.workspace ?? "") {
    if (!workspace) return;
    const n = ++seq.current;
    let wrote = false;
    if (!quiet) {
      setWorking(data ?? {});
      setFailedDelivery("");
      B(true);
      M("");
    }
    async function api(body?: object) {
      const start = performance.now();
      const res = await fetch("/api", {
        method: body ? "POST" : "GET",
        headers: {
          "x-resource":resource, "x-workspace": workspace, "x-demo-role": selected,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      });
      if ((res.status === 401 || res.status === 410) && n === seq.current) {
        forgetDrive(workspace);
        window.location.replace(location.pathname + "?expired=1");
        throw Error("This drive ended.");
      }
      const json = await res.json();
      if (!body && json.operations) json.operations.elapsed = Math.ceil(performance.now() - start);
      if (res.status === 409) {
        pending.current = null;
        setRetry(false);
        setExtra("");

        const fresh = await fetch("/api", {
          signal: AbortSignal.timeout(8000),
          headers: { "x-resource":resource, "x-workspace": workspace, "x-demo-role": selected },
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
            "Delivery confirmed. " + outcome.qty + " " + resource + " recorded.",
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
        sessionStorage.demoRole = selected;
        setRole(selected);

        if (quiet)
          M((m) =>
            m.startsWith("Offline") || m.startsWith("Saved.") ? "" : m,
          );
      }
    } catch (e) {
      if (n !== seq.current) return;
      if (!wrote && data && "action" in data && data.action === "deliver" &&
          "id" in data && typeof data.id === "string") setFailedDelivery(data.id);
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
      if (!quiet) {
        setWorking({});
        B(false);
      }
    }
  }
  useEffect(() => {
    sessionStorage.removeItem("drive");
    if (new URLSearchParams(location.search).has("expired")) {
      M("This demo ended. Choose a role to start again.");
      window.history.replaceState(null, "", location.pathname);
    }
    if (role) void sync();
  }, []);
  const live=useLive(socket,drive?.workspace ?? "",resource,notice.current);
  useEffect(() => {
    if (!actor || busy || page === "Cold wave" || (open && retry)) return;
    let reading = false, queued=false, stopped=false;
    const refresh = async () => {
      if (document.hidden || stopped) return;
      if (reading) { queued=true; return; }
      reading = true;
      try {
        await sync(undefined, true);
      } finally {
        reading = false;
        if(queued){queued=false; void refresh();}
      }
    };
    onNotice.current=refresh;
    const timer = setInterval(refresh, live ? 20000 : 5000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      stopped=true; onNotice.current=()=>{};
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [actor, busy, page, open, retry, live]);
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
  function newListing() {
    setPrefill("");
    setManual(false);
    setQty("");
    beginListing();
  }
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
  // Match the seeded trip even if a coordinator adds another West Gate pickup.
  const trip = drive?.mode==="sample" && resource==="blankets"
    ? items.find(b=>b.pickup==="West Gate" && b.qty===18 && b.volunteer==="Dev" && b.collected)
    : undefined;
  const tutorial = actor!=="Mira" && page==="Board";
  const arrived = trip?.state==="Delivered";
  const waiting = trip?.routeId && !trip.acknowledged;
  const review = trip && sum(items.filter(b=>b.shelter===trip.shelter))>targets[trip.shelter];
  function showTrip() {
    if (!trip) return;
    if (arrived) {
      setPage("Impact");
      window.scrollTo(0,0);
      return;
    }
    T("All");
    setQuery("");
    highlightId(trip.id);
    requestAnimationFrame(()=>{
      const card=document.getElementById("trip-"+trip.id);
      card?.focus({preventScroll:true});
      card?.scrollIntoView({block:"start"});
    });
  }
  const total = sum(items);
  const remaining = needs.reduce((a, b) => a + b, 0);
  const requested = targets.reduce((a,b) => a+b, 0);
  const aboveRequest = total + remaining - requested;
  const message = msg && (
    <div
      role="status"
      className={
        "message " + (msg.startsWith("Board updated.") ? "success" : "")
      }
    >
      {msg.startsWith("Board updated.") ? <CheckCircle2 /> : <AlertCircle />}
      <div>{msg}
        {!actor && joining && <button className="link" onClick={()=>join(joining)}>Try again</button>}
      </div>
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
    <section className="panel demand">
      <h2>
        <House />
        Shelter requests
      </h2>
      <p>
        {remaining} {remaining === 1 ? unit : resource} unassigned
      </p>
      {homes.map((h, i) => {
        const group = items.filter((b) => b.shelter === i),
          received = sum(group.filter((b) => b.state === "Delivered"));
        return (
          <div className="home" key={h}>
            <div className="row">
              <strong>{h}</strong>
              <small>
                {targets[i]} requested
              </small>
            </div>
            <div className="track" aria-hidden="true">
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
              {received} delivered · {sum(group) - received} pending · {needs[i]} unassigned
              {sum(group) > targets[i]
                ? " · " + (sum(group) - targets[i]) + " above request"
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
                  <button disabled={busy}>{working.action === "request" && working.shelter === i ? "Saving…" : "Save request"}</button>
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
            {b.qty} {resource}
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
      <a className="skip" href="#content">Skip to content</a>
      <header className={actor ? "workspace" : "masthead"}>
        <div className="wrap">
          <strong className="brand">
            <HandHeart />
            Blanket Run
          </strong>
          {actor ? (
            <>
              <nav aria-label="Drive navigation">
                {Object.entries(navigation).filter(([p]) => admin || p !== "Plan").map(([p, Icon]) => (
                  <button
                    key={p}
                    aria-pressed={page === p}
                    onClick={() => {
                      if (page === "Cold wave" && p !== page)
                        void sync(undefined, true);
                      setPage(p);
                      window.scrollTo(0, 0);
                    }}
                  >
                    <Icon aria-hidden="true" />{p}
                  </button>
                ))}
              </nav>
              <button
                className="link account"
                aria-label={`Switch role, currently ${actor}`}
                title="Switch role"
                onClick={() => {
                  sessionStorage.removeItem("demoRole");
                  location.reload();
                }}
              >
                <UserRound />
                <div>{actor}<small>Switch role</small></div>
                <LogOut />
              </button>
            </>
          ) : (
            <small>Campus winter drive &nbsp; / &nbsp; 2026</small>
          )}
        </div>
      </header>
      <main id="content" tabIndex={-1} className="wrap">
        {!actor && busy ? <BoardLoading role={joining || role} /> : !actor ? (
          <div className="welcome">
            <section className="intro">
              <label>WINTER RELIEF · 2026</label>
              <h1>
                Share warmth.
                <br />
                Deliver hope.
              </h1>
              <p>
                Coordinate campus pickups and track blankets and jackets
                from donation to shelter handover.
              </p>
              <Hills />
            </section>
            <section className="rolePicker" aria-labelledby="choose-role">
              <HandHeart aria-hidden="true" />
              <h2 id="choose-role">Choose your role</h2>
              {drive && !fresh ? (
                <div className="driveChoice">
                  <strong>Resume {drive.mode === "sample" ? "sample" : "practice"} drive · {drive.workspace.slice(0, 6)}</strong>
                  <button type="button" className="link" onClick={() => chooseMode("sample")}>Start a new drive</button>
                </div>
              ) : (
                <>
                  <div className="driveMode" role="group" aria-label="Starting data">
                    <button aria-pressed={mode === "sample"} onClick={() => chooseMode("sample")}>Sample drive</button>
                    <button aria-pressed={mode === "empty"} onClick={() => chooseMode("empty")}>Empty drive</button>
                  </div>
                  <p>{mode === "sample" ? "Start as Coordinator. Help Dev redirect 18 blankets before they reach a shelter with room for only six." : "Start as Coordinator to list your first pickup."}</p>
                  {drive && <button className="link" onClick={() => setFresh(false)}>Back to current drive</button>}
                </>
              )}
              {message}
              <div className="roleChoices">
                {demoRoles.map(({ id, name, hint, icon: Icon }) => (
                  <button key={id} type="button" disabled={busy}
                    aria-label={name} onClick={() => join(id)}>
                    <Icon aria-hidden="true" />
                    <div><strong>{name}</strong><small>{id==="dev" && !drive && mode==="sample" ? "Volunteer · Deliver the West Gate load" : hint}</small></div>
                    <ArrowRight aria-hidden="true" />
                  </button>
                ))}
              </div>
              <small>Open this page in another tab to share the drive. Each drive lasts 24 hours. Use fictional data only.</small>
            </section>
          </div>
        ) : (
          <>
            <div className="workspaceNote">
              <strong>{drive?.mode === "sample" ? "Sample drive" : "Practice drive"} · {drive?.workspace.slice(0, 6)}</strong>
              <div className="stock" role="group" aria-label="Relief supplies">
                {["Blankets","Jackets"].map(name=><button key={name} disabled={busy||open}
                  aria-pressed={title===name} onClick={()=>change(name.toLowerCase())}>{name}</button>)}
              </div>
              <small className="sessionMeta"><span className={offline?"down":live?"connected":"polling"}>{offline?"Offline":live?"Live updates":"Auto refresh"}</span> Fictional data · Ends {fmt((drive?.expiresAt ?? 0) * 1000)} IST</small>
            </div>
            {page==="Board" && items.some(b=>b.state==="Ready" && b.expired) &&
              <section className="reassign" role="status">
                <strong>{admin?"Reassignment needed":"Pickup reopened"} · {title}</strong>
                {items.filter(b=>b.state==="Ready" && b.expired).map(b=>
                  <p key={b.id}>{b.pickup} · {b.qty} {resource} · {b.previous} missed the pickup window.</p>)}
                <button className="link" onClick={()=>{T("Ready");setQuery("");document.querySelector(".metrics")?.scrollIntoView();}}>Show ready pickups</button>
              </section>}
            {tutorial && trip && (
              <section className="nextTrip" aria-label="Sample walkthrough">
                {arrived ? <CheckCircle2/> : <Truck/>}
                <div aria-live="polite">
                  <strong>{arrived ? "West Gate delivered" : waiting ? "Confirm the new destination" :
                    review ? "West Gate needs a route check" : "Complete the West Gate handover"}</strong>
                  <p>{arrived ? "See how the 18 blankets changed shelter coverage." :
                    waiting ? admin ? "Open this site in a second tab as Dev and acknowledge "+homes[trip.shelter]+"."
                      : "Acknowledge "+homes[trip.shelter]+" before entering the code." :
                    review ? admin ? "Review the suggested destination for Dev’s 18 blankets."
                      : "Ask the coordinator to review the destination before delivery." :
                    admin ? "Reveal the code below. Enter it as Dev in a second tab." :
                      "Get the seven-digit code from the coordinator to confirm delivery."}</p>
                </div>
                <button onClick={showTrip}>{arrived?"View coverage":"Show West Gate"} <ArrowRight/></button>
              </section>
            )}
            {special ? (
              <>
                {offline && <p role="status" className="network">Connection interrupted. Showing saved data. <button className="link" disabled={busy} onClick={()=>sync()}>Retry connection</button></p>}
                {!open && message}
                <Operations resource={resource}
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
                    <h1>{page !== "Board" ? page : admin ? "Drive overview" : "Pickup board"}</h1>
                    <p>
                      {admin
                        ? `${requested} ${requested === 1 ? unit : resource} requested · ${remaining} unassigned · ${total - done} assigned, awaiting delivery` +
                          (aboveRequest ? ` · ${aboveRequest} above shelter requests` : "")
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
                <div className="metrics" role="group" aria-label="Drive totals">
                  {[
                    [Layers, total, title+" listed"],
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
                    [CheckCircle2, done, title+" delivered"],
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
                <div className={offline ? "sync offline" : "sync"}>
                  <Clock />
                  {offline ? "Offline · " : ""}Last synced{" "}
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
                {admin && page === "Board" && (
                  <details className="awsPanel">
                    <summary><span>AWS Operations</span><small>{diagnostics?.region ?? (diagnostics ? "Local simulation" : "Unavailable")}</small><ChevronDown /></summary>
                    <div className="awsBody">
                      <p>{offline ? "Last saved snapshot" : "Latest successful board read"} · {title} · This drive only</p>
                      <dl>
                        <div><dt>Browser round trip</dt><dd>{diagnostics?.elapsed == null ? "Unavailable" : diagnostics.elapsed + " ms"}</dd></div>
                        <div><dt>Last sync · IST</dt><dd>{time ? new Date(time).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata"}) : "Unavailable"}</dd></div>
                        <div><dt>Reopened and still available</dt><dd>{diagnostics?.reopened ?? "Unavailable"}</dd></div>
                      </dl>
                      <p>Timing includes the network. Reopened pickups count here once the scheduled check saves them. Claiming one removes it from this count.</p>
                      <h3>How a pickup moves through AWS</h3>
                      <ol aria-label="Claim request path">
                        <li><b>API Gateway</b>Receives the claim</li>
                        <li><b>Lambda</b>Checks the request</li>
                        <li><b>DynamoDB</b>Accepts one owner</li>
                      </ol>
                      <p><b>Recovery.</b> EventBridge runs a check every five minutes for 15-minute holds. After retries, SQS keeps failed events for review. The next check looks for overdue holds again.</p>
                      <p><b>Monitoring.</b> X-Ray samples Lambda requests. CloudWatch watches errors, missed pickups and queue backlog. SNS can email a confirmed subscriber.</p>
                      {trial && <p><b>Latest claim test.</b> {trial.results.map(r => r.name + " · " + r.status).join(" / ")}
                        {trial.confirmedWinner && <> · DynamoDB confirmed {trial.confirmedWinner}</>}
                        {trial.writeUnits != null && <> · Winning update consumed {trial.writeUnits} write capacity units</>}</p>}
                      <button className="link" onClick={()=>{
                        const race=document.getElementById("claimRace") as HTMLDetailsElement | null;
                        if (race) {
                          race.open=true;
                          race.querySelector("button")?.focus();
                          race.scrollIntoView({block:"center"});
                        }
                      }}>Open the isolated claim test <ArrowRight /></button>
                    </div>
                  </details>
                )}
                {!open && message}
                {admin && page === "Board" && (
                  <details className="race" id="claimRace">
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
                      {working.action === "race" ? "Running race…" : "Run claim race"} <ArrowRight />
                    </button>
                    <div aria-live="polite">
                      {(trial || working.action === "race") && (
                        <div className="contest">
                          <b><UserRound />{trial?.results[0]?.name ?? "Volunteer 1"}</b>
                          <div><Box />One test pickup</div>
                          <b><UserRound />{trial?.results[1]?.name ?? "Volunteer 2"}</b>
                        </div>
                      )}
                      {trial && (
                        <>
                          <div className="results">
                            {trial.results.map((r) => (
                              <div
                                key={r.name}
                                className={r.status === 200 ? "won" : "lost"}
                              >
                                <strong>{r.status === 200 ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />} {r.name}</strong>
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
                          <small>
                            {trial.region ? <>
                              DynamoDB · {trial.region}. {trial.confirmedWinner
                                ? <>The rejected write confirmed {trial.confirmedWinner} already held this bundle.</>
                                : "No holder snapshot available."}
                              {trial.writeUnits != null && <> Winning update only · {trial.writeUnits} write capacity units.</>}
                            </> : "Local simulation · No AWS usage reported."}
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
                        <div className="bundleTitle"><h2>Bundles</h2><small>{visible.length} of {items.length}</small></div>
                        {admin && (
                          <button
                            onClick={newListing}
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
                      <nav aria-label="Bundle filters">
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
                              ? tab === "Mine" && !query.trim() ? "No pickups assigned to you" : "No matching bundles"
                              : "No bundles yet"}
                          </h3>
                          {items.length ? (
                            <><p>{tab==="Mine" && !query.trim() ? "Claim a ready pickup to see it here." : "Try a different search or show all pickups."}</p>
                            <button
                              className="soft"
                              onClick={() => {
                                T("All");
                                setQuery("");
                              }}
                            >
                              Clear filters
                            </button></>
                          ) : admin ? (
                            <><p>List a collection point and the number of {resource} ready for pickup.</p>
                              <button onClick={newListing}><Plus/> List first pickup</button></>
                          ) : (
                            <p>When the coordinator lists {resource}, pickups will appear here automatically.</p>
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
                            id={"trip-"+b.id} tabIndex={-1} aria-label={b.pickup+" pickup"}
                            className={
                              b.id === highlight ? "card recent" : "card"
                            }
                            key={b.id}
                          >
                            <div className="row">
                              <code>{ref(b)}</code>
                              <span data-state={b.state}>
                                {b.state === "Ready" ? <Box /> : b.state === "Claimed" ? <Clock /> : b.state === "In transit" ? <Truck /> : <CheckCircle2 />}
                                {b.state}
                              </span>
                            </div>
                            <h3>
                              <MapPin />
                              <strong>{b.pickup}</strong>
                              <ArrowRight />
                              <strong>{homes[b.shelter]}</strong>
                            </h3>
                            <div className="row meta">
                              <div>
                                <Layers />
                                <strong>{b.qty} {b.qty === 1 ? unit : resource}</strong> <UserRound />
                                {b.volunteer || "Unassigned"}
                              </div>
                              {!admin && next && next[0] !== "deliver" && (
                                <button
                                  disabled={busy || secs === 0}
                                  onClick={() =>
                                    sync({
                                      action: next[0],
                                      id: b.id,
                                      ...(next[0] === "collect" && {
                                        reservation: b.reservation,
                                        claimed: b.claimed,
                                      }),
                                    })
                                  }
                                >
                                  {working.id === b.id && working.action === next[0] ? "Saving…" : next[1]}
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
                                      {working.id === b.id && working.action === "ack" ? "Saving…" : <>Acknowledge destination</>}
                                    </button>
                                  )}
                              </div>
                            )}
                            {reviewTrip && (
                              <div className="redirect warning">
                                <strong>Destination needs review</strong>
                                <p>
                                  {homes[b.shelter]} has room for {room} of
                                  these {b.qty} {resource}.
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
                                      {working.id === b.id && working.action === "reroute" ? "Saving…" : <>Confirm reroute to {homes[alternate]}</>}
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
                                    : secs !== null && secs <= 300 ? "hold soon" : "hold calm"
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
                                  {working.id === b.id && working.action === "release" ? "Saving…" : <>Release reservation</>}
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
                                  aria-label={`Delivery to ${homes[b.shelter]}`}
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
                                      aria-invalid={failedDelivery === b.id && !!msg}
                                      aria-describedby={failedDelivery === b.id && msg ? "delivery-error" : undefined}
                                      onInput={() => setFailedDelivery("")}
                                      title="Enter the seven digits from the shelter"
                                      pattern="[0-9]{7}"
                                      required
                                      maxLength={7}
                                      placeholder="7 digits"
                                    />
                                  </label>
                                  <button disabled={busy}>
                                    {working.id === b.id && working.action === "deliver" ? "Saving…" : <>Mark delivered <CheckCircle2 /></>}
                                  </button>
                                  {failedDelivery === b.id && msg && <small id="delivery-error" role="alert">
                                    {offline ? "Reconnect before trying again." : "Verify the seven digits and check that this delivery is still assigned to you."}
                                  </small>}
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
                    {admin && page === "Board" && <BoardRoutes items={items} needs={needs} />}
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
                    {title}
                    <input
                      required
                      readOnly={page === "Plan"}
                      placeholder="1–200"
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
                          {h} · {needs[i]} unassigned
                        </option>
                      ))}
                    </select>
                  </label>
                  <small className={excess ? "surplus" : "fitAdvice"}>
                    {retry
                      ? "Retry keeps the same load and destination."
                      : Number(qty) > needs[destination]
                        ? "This exceeds the outstanding request by " +
                          (Number(qty) - needs[destination]) +
                          " " + resource + "."
                        : remaining
                          ? manual
                            ? "Selected destination. Confirm the quantity and shelter before listing."
                            : Number(qty) > 0
                              ? homes[suggested] +
                                " is the closest fit without splitting the bundle."
                              : homes[suggested] +
                                " has the largest unmet request."
                          : "All requests have allocations."}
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
                  {working.action === "create" ? "Saving…" : retry ? "Retry same listing" : "List bundle"}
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
