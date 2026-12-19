const Geography = React.lazy(()=>import("./Geography"));
import Weather from "./Weather";
import React, { useState } from "react";
import {
  ArrowRight,
  MapPin,
  Route,
  ChartNoAxesCombined,
  Snowflake,
  RotateCcw,
  PackageOpen,
  Truck,
  CheckCircle2,
} from "lucide-react";
import {
  allocate,
  distance,
  homes,
  points,
  locate,
  sources,
  sinks,
  summarize,
  total,
} from "./relief";
import type { Bundle } from "./main";
import "./operations.css";
type Leg = { p: number; i: number; qty: number; state: string };
type Props = {
  resource:string;
  targets: number[];
  items: Bundle[];
  page: string;
  admin: boolean;
  review: (
    p: string,
    i: number,
    q: number,
    consume: (n: number) => void,
  ) => void;
};
const stages = ["Routine", "High", "Critical"];
const pct = (n: number, d: number) => (d ? Math.round((n * 100) / d) : 0);
export function BoardRoutes({items, needs}: {items: Bundle[]; needs: number[]}) {
  const [focus, setFocus] = useState(-1);
  const legs = items.map(b => ({
    p: locate(b.pickup), i: b.shelter, qty: b.qty, state: b.state,
  })).filter(l => l.p >= 0);
  return (
    <section className="panel overviewMap">
      <h2><Route /> Campus routes</h2>
      {legs.length < items.length && <p>Only named campus points appear on the map.</p>}
      <Campus legs={legs} needs={needs} focus={focus}
        onPick={i => setFocus(focus === i ? -1 : i)} />
    </section>
  );
}
function Campus({
  legs,
  focus,
  onPick,
  needs,
}: {
  legs: Leg[];
  focus: number;
  onPick: (i: number) => void;
  needs: number[];
}) {
  const nodes = [...sources, ...sinks];
  return (
    <div className="campus">
      <svg
        viewBox="0 0 680 410"
        role="group"
        aria-label="Fictional campus. Select a collection point or shelter to highlight its routes."
      >
        <rect width="680" height="410" fill="#eef3ea" />
        <path
          d="M0 0H181L120 100L0 164ZM680 410H410L540 300L680 249ZM0 307L138 410H0Z"
          fill="#c7dfc4"
        />
        <path
          d="M352 -20C478 138 257 195 378 296S330 400 327 430"
          stroke="#a7d5da"
          strokeWidth="43"
          fill="none"
        />
        {Array.from({ length: 42 }, (_, i) => {
          const x = (i * 151 + 30) % 665,
            y = (i * 71 + 9) % 391;
          return x > 290 && x < 433 ? null : (
            <rect
              key={i}
              x={x}
              y={y}
              width={16 + (i % 3) * 9}
              height={14 + (i % 5) * 3}
              rx="3"
              fill="#d5e1d9"
              transform={"rotate(-12 " + x + " " + y + ")"}
            />
          );
        })}
        <g stroke="#fffdf3" strokeWidth="13" fill="none">
          <path d="M-10 110L325 36L690 126M-10 278L312 208L690 222M166 -15L218 171L251 425M460 -15L540 213L448 425M36 420L90 275L126 88M0 353L240 354L490 341L690 267" />
        </g>
        {Array.from({ length: 38 }, (_, i) => {
          const x = (i * 111 + 9) % 670,
            y = (i * 41 + 40) % 400;
          return x > 290 && x < 430 ? null : (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={5 + (i % 6)}
              fill="#99bd92"
              opacity=".65"
            />
          );
        })}
        {legs.map(({ p, i, state }, j) => {
          const [x, y] = sources[p],
            [u, v] = sinks[i];
          const d =
            "M" +
            x +
            " " +
            y +
            " Q" +
            (x + u) / 2 +
            " " +
            ((y + v) / 2 - 64) +
            " " +
            u +
            " " +
            v;
          return (
            <g
              key={j}
              opacity={focus < 0 || focus === p || focus === i + 4 ? 1 : 0.1}
            >
              <path d={d} stroke="#fff" strokeWidth="7" fill="none" />
              <path
                d={d}
                className={state === "In transit" ? "movingRoute" : undefined}
                stroke={state === "Delivered" ? "#14785d" : state === "In transit" ? "#245bbb" : "#ab511d"}
                strokeWidth="4"
                strokeDasharray={state === "Delivered" ? "" : "9 5"}
                fill="none"
              />
            </g>
          );
        })}
        {nodes.map(([x, y], i) => {
          const h = i >= 4,
            title = h ? homes[i - 4] : points[i],
            w = title.length * 8.5 + 22;
          return (
            <g
              key={i}
              role="button"
              aria-label={title}
              aria-pressed={focus === i}
              tabIndex={0}
              onClick={() => onPick(i)}
              onKeyDown={(e) => {
                if (["Enter", " "].includes(e.key)) {
                  e.preventDefault();
                  onPick(i);
                }
              }}
              transform={"translate(" + x + " " + y + ")"}
            >
              <circle r="40" fill="transparent" />
              <circle
                r={focus === i ? 25 : 17}
                fill={h ? "#934121" : "#155342"}
                stroke="white"
                strokeWidth="3"
              />
              <text y="6" fill="white">
                {h ? String.fromCharCode(61 + i) : i + 1}
              </text>
              <rect
                x={-w / 2}
                y="24"
                width={w}
                height="30"
                rx="9"
                fill="#fffef8"
              />
              <text y="44" fill="#173d34">
                {title}
              </text>
            </g>
          );
        })}
      </svg>
      <label className="mapSelect">
        Filter locations
        <select
          value={focus}
          onChange={(e) => {
            const i = Number(e.target.value);
            if (i !== focus) onPick(i);
          }}
        >
          <option value={-1}>All locations</option>
          {[...points, ...homes].map((name, i) => (
            <option key={i} value={i}>
              {i < 4 ? i + 1 : String.fromCharCode(i + 61)} · {name}
            </option>
          ))}
        </select>
      </label>
      <div className="mapKey">
        <b>1–4 · Collection</b>
        <b>A–C · Shelter</b>
        <small>Dashed · Pending / Blue · In transit / Solid · Delivered</small>
      </div>
      <div className="pins">
        {homes.map((h, i) => (
          <button
            key={h}
            className="soft"
            aria-pressed={focus === i + 4}
            onClick={() => onPick(i + 4)}
          >
            {h} · {needs[i]} unassigned
          </button>
        ))}
      </div>
      <small>
        Illustrated campus · Select a marker to filter. Distances are
        straight-line estimates on a fictional grid.
      </small>
    </div>
  );
}
function Stats({ data }: { data: [string, string | number][] }) {
  return (
    <div className="numbers">
      {data.map(([label, n]) => (
        <div key={label}>
          <small>{label}</small>
          <strong>{n}</strong>
        </div>
      ))}
    </div>
  );
}
export default function Operations({
  resource,
  targets,
  items,
  page,
  admin,
  review,
}: Props) {
  const [geo,setGeo]=useState(false);
  const [focus, F] = useState(-1),
    [p, P] = useState(0),
    [qty, Q] = useState("36"),
    [cap, C] = useState("15"),
    [priority, U] = useState([0, 0, 0]),
    [step, S] = useState(0),
    [filter, T] = useState("Active"),
    [supply, D] = useState(48),
    [first, setFirst] = useState("");
  const drill = page === "Cold wave",
    plan = page === "Plan",
    impact = page === "Impact";
  const data = summarize(items, targets);
  const need = data.rows.map((r) => r.need);
  const wait = data.rows.map((r) =>
    r.last ? Math.max(0, Math.floor((Date.now() - r.last) / 3600000)) : 24,
  );
  const before = [12, 8, 6],
    surge = [16, 38, 22],
    urgent = [0, 2, 1];
  const needs = drill ? (step ? surge : before) : need;
  const valid = [+qty, +cap].every(
    (n) => Number.isInteger(n) && n >= 1 && n <= 200,
  );
  const args: [number[], number[], number[], number, number, number] = drill
    ? [
        needs,
        step ? urgent : [0, 0, 0],
        [4, 17, 8],
        0,
        step >= 2 ? supply : 0,
        20,
      ]
    : [need, priority, wait, p, valid ? +qty : 0, valid ? +cap : 1];
  const rec = allocate(...args),
    base = allocate(...args, true);
  const left = needs.map(
    (n, i) => n - total(rec.trips.filter((t) => t.i === i).map((t) => t.qty)),
  );
  const routes = items.filter(
    (b) =>
      filter === "All" ||
      (filter === "Active" ? b.state !== "Delivered" : b.state === filter),
  );
  const legs =
    plan || drill
      ? rec.trips.map((t) => ({
          p: args[3],
          i: t.i,
          qty: t.qty,
          state: drill && step === 4 ? "Delivered" : "Planned",
        }))
      : routes
          .map((b) => ({
            p: locate(b.pickup),
            i: b.shelter,
            qty: b.qty,
            state: b.state,
          }))
          .filter((l) => l.p >= 0);
  const pick = (n: number) => F(focus === n ? -1 : n);
  const map = (
    <Campus
      legs={legs}
      focus={focus}
      onPick={pick}
      needs={plan || step >= 2 ? left : needs}
    />
  );
  const selected = (i: number, src: number) =>
    focus === -1 || focus === i + 4 || focus === src;
  const loads = (
    <div className="loads">
      {rec.trips
        .filter((t) => selected(t.i, args[3]))
        .map((t, i) => (
          <div key={i} className="trip">
            <Truck />
            <div>
              <b>
                {t.qty} {resource} → {t.name}
              </b>
              <small>
                {t.km.toFixed(2)} km · {stages[t.priority]} priority{" "}
                {drill &&
                  step >= 3 &&
                  first &&
                  " · " +
                    (rec.trips.indexOf(t) % 2 === 0
                      ? first
                      : first === "Mira"
                        ? "Dev"
                        : "Mira")}
              </small>
            </div>
            {plan && admin && (
              <button
                className="soft"
                onClick={() =>
                  review(points[p], t.i, t.qty, (n) => {
                    Q(String(Math.max(0, +qty - n)));
                    F(-1);
                  })
                }
              >
                Review
              </button>
            )}
          </div>
        ))}
      {!rec.trips.some((t) => selected(t.i, args[3])) && (
        <p>
          {focus >= 0
            ? "No trips here. Select the marker again to clear."
            : "No loads to dispatch."}
        </p>
      )}
    </div>
  );
  const titles: Record<string, string> = {
    Map: "Campus routes",
    Plan: "Where should this donation go?",
    Impact: "What reached each shelter?",
    "Cold wave": "A cold night on campus",
  };
  return (
    <div className="ops">
      <div className="opTitle">
        <label>
          {drill
            ? "ISOLATED SIMULATION · FICTIONAL DATA"
            : plan
              ? "COLLECTION DESK · PREVIEW"
              : "CAMPUS WINTER DRIVE · 2026"}
        </label>
        <h1>{titles[page]}</h1>
        <p>
          {drill
            ? "Try a sudden surge in demand. This exercise never changes the drive."
            : plan
              ? "Divide a donation into trips. Priorities are your call. Review each load before listing it."
              : impact
                ? "Only confirmed deliveries count toward shelter requests."
                : "Follow assignments from collection to handoff. Choose a route to see who has it."}
        </p>
      </div>
      {impact ? (
        <>
          <Stats
            data={[
              ["Demand fulfilled", pct(data.covered, total(targets)) + "%"],
              ["Confirmed trips", data.done],
              [
                "Mean time to delivery",
                data.minutes === null
                  ? "—"
                  : data.minutes < 1
                    ? "<1 min"
                    : Math.round(data.minutes) + " min",
              ],
              ["Mapped deliveries", data.km.toFixed(1) + " km"],
            ]}
          />
          <div className="opGrid">
            <section className="panel">
              <h2>
                <ChartNoAxesCombined />
                Shelter coverage
              </h2>
              {data.rows.map((r, i) => (
                <div key={r.name} className="coverage">
                  <div className="row">
                    <b>{r.name}</b>
                    <strong>{pct(r.covered, targets[i])}%</strong>
                  </div>
                  <div className="track">
                    <div
                      style={{
                        width:
                          Math.min(
                            100,
                            (100 * r.assigned) / Math.max(1, targets[i]),
                          ) + "%",
                      }}
                    />
                    <div
                      style={{
                        width:
                          (100 * r.covered) / Math.max(1, targets[i]) + "%",
                      }}
                    />
                  </div>
                  <small>
                    {r.received} delivered · {r.assigned - r.received} pending ·{" "}
                    {r.need} unassigned · {targets[i]} requested
                  </small>
                </div>
              ))}
              <p>
                {data.covered} of {total(targets)} requested {resource} delivered.
                Extra {resource} at one shelter cannot close a gap at another.
              </p>
            </section>
            <section className="panel">
              <h2>
                <Route />
                Where work is waiting
              </h2>
              {["Ready", "Claimed", "In transit", "Delivered"].map((s) => {
                const rows = items.filter((b) => b.state === s);
                return (
                  <div className="event row" key={s}>
                    <b>{s}</b>
                    {rows.length} {rows.length === 1 ? "trip" : "trips"} ·{" "}
                    {total(rows.map((r) => r.qty))} {resource}
                  </div>
                );
              })}
              <p>
                <small>
                  Time runs from listing to delivery. Distance sums one-way
                  estimates for {data.mapped} of {data.done} completed trips
                  with mapped pickups.
                </small>
              </p>
            </section>
          </div>
        </>
      ) : drill ? (
        <div className="opGrid">
          <section className="panel">
            <div className="row">
              <h2>
                <Snowflake />
                Scenario {step + 1} / 5
              </h2>
              <button
                className="link"
                onClick={() => {
                  S(0);
                  D(48);
                  F(-1);
                }}
              >
                <RotateCcw />
                Reset
              </button>
            </div>
            <div className="steps">
              {[0, 1, 2, 3, 4].map((i) => (
                <i key={i} className={i <= step ? "active" : ""} />
              ))}
            </div>
            <h3>
              {
                [
                  "A routine evening",
                  "Temperature drops overnight",
                  "The library receives a donation",
                  "Volunteers compete for the first load",
                  "The shelters confirm receipt",
                ][step]
              }
            </h3>
            <p aria-live="polite">
              {
                [
                  `Three shelters request 26 more ${resource}. No supplies have arrived yet.`,
                  `Requests rise to 76. Riverbend opens an emergency hall and needs 38 ${resource} urgently. North Street is high priority.`,
                  `Choose how many ${resource} arrive. Each volunteer can carry 20. Compare priority dispatch with serving shelters in directory order.`,
                  "Both volunteers want the first load. Choose whose request arrives first in this simulation. Use the board’s claim race to test the actual database.",
                  "All planned loads have arrived. The remaining shortfall shows where the next donation should go.",
                ][step]
              }
            </p>
            {step === 3 && (
              <div className="pair">
                {["Mira", "Dev"].map((n) => (
                  <button
                    key={n}
                    disabled={!!first}
                    onClick={() => setFirst(n)}
                  >
                    {n} first
                  </button>
                ))}
                {first && (
                  <p role="status">
                    {first} reserves load 1. {first === "Mira" ? "Dev" : "Mira"}{" "}
                    sees “Already claimed”
                    {rec.trips.length > 1 ? " and takes load 2." : "."}
                  </p>
                )}
              </div>
            )}
            {step === 2 && (
              <label>
                Donation · {supply} {resource}
                <input
                  type="range"
                  min="10"
                  max="90"
                  step="2"
                  value={supply}
                  onChange={(e) => D(+e.target.value)}
                />
              </label>
            )}
            <Stats
              data={[
                ["Requested", total(needs)],
                ["Unassigned", total(left)],
                ["Delivered", step === 4 ? supply - rec.left : 0],
              ]}
            />
            {step >= 2 && (
              <p className="insight">
                Riverbend receives {rec.critical} of 38 under priority dispatch
                versus {base.critical} in directory order. {rec.left} left in
                reserve. {total(left)} unassigned overall. {rec.trips.length} trips ·{" "}
                {pct(supply - rec.left, rec.trips.length * 20)}% carrying capacity used ·{" "}
                {rec.km.toFixed(1)} estimated one-way km.
              </p>
            )}
            {step >= 2 && (
              <table className="trade">
                <caption>{resource==="jackets"?"Jackets":"Blankets"} assigned by strategy</caption>
                <thead>
                  <tr>
                    <th>Shelter</th>
                    <th>Order</th>
                    <th>Priority</th>
                  </tr>
                </thead>
                <tbody>
                  {homes.map((h, i) => (
                    <tr key={h}>
                      <td>{h}</td>
                      <td>
                        {total(
                          base.trips.filter((t) => t.i === i).map((t) => t.qty),
                        )}
                      </td>
                      <td>{needs[i] - left[i]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {step < 4 ? (
              <button
                disabled={step === 3 && !first}
                onClick={() => {
                  if (step === 2) setFirst("");
                  S(step + 1);
                  F(-1);
                }}
              >
                {
                  [
                    "Start cold wave",
                    "Add donation",
                    "Dispatch volunteers",
                    "Confirm arrivals",
                  ][step]
                }
                <ArrowRight />
              </button>
            ) : (
              <button
                onClick={() => {
                  S(2);
                  F(-1);
                }}
              >
                Try another donation
              </button>
            )}
          </section>
          <section className="panel">
            {map}
            {step >= 2 && loads}
          </section>
        </div>
      ) : plan ? (
        <div className="opGrid reverse">
          <section className="panel controls">
            <h2>
              <PackageOpen />
              Donation
            </h2>
            <label>
              Collection point
              <select
                value={p}
                onChange={(e) => {
                  P(+e.target.value);
                  F(-1);
                }}
              >
                {points.map((name, i) => (
                  <option key={name} value={i}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <div className="pair">
              <label>
                {resource==="jackets"?"Jackets":"Blankets"}
                <input
                  type="number"
                  min="1"
                  max="200"
                  value={qty}
                  onChange={(e) => Q(e.target.value)}
                />
              </label>
              <label>
                Max per trip
                <input
                  type="number"
                  min="1"
                  max="200"
                  value={cap}
                  onChange={(e) => C(e.target.value)}
                />
              </label>
            </div>
            {!valid && <p role="alert">Enter whole numbers from 1 to 200.</p>}
            <Weather needs={needs} wait={wait} apply={U} />
            {homes.map((h, i) => (
              <label className="urgency" key={h}>
                {h} · {need[i]} unassigned
                <select
                  value={priority[i]}
                  onChange={(e) =>
                    U(priority.map((n, j) => (j === i ? +e.target.value : n)))
                  }
                >
                  {stages.map((s, j) => (
                    <option key={s} value={j}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <details>
              <summary>How we rank requests</summary>
              <p>
                Critical before high before routine. Within each level add hours
                since the last delivery (up to 24, or 24 if none), plus half the
                unmet quantity (up to 20 points), minus three points per
                estimated kilometre.
              </p>
            </details>
          </section>
          <section className="panel">
            <h2>Suggested loads</h2>
            {qty === "0" && (
              <p role="status">
                Donation allocated. Enter a new quantity to plan more trips.
              </p>
            )}
            {rec.trips[0] && (
              <p className="insight">
                {rec.trips[0].name} first · {stages[rec.trips[0].priority]}{" "}
                priority · {rec.trips[0].need} unassigned ·{" "}
                {data.rows[rec.trips[0].i].last
                  ? rec.trips[0].wait + " hours since delivery"
                  : "no delivery yet"}
              </p>
            )}
            <Stats
              data={[
                ["Trips", rec.trips.length],
                ["Reserve", rec.left],
                ["Total one-way", rec.km.toFixed(1) + " km"],
              ]}
            />
            {map}
            {loads}
            <small>
              Review one load at a time. Listing it deducts its quantity from
              this preview. Leaving Plan clears the preview.
            </small>
          </section>
        </div>
      ) : (
        <div className="opGrid">
          <section className="panel"><div className="stock"><button aria-pressed={!geo} onClick={()=>setGeo(false)}>Campus</button><button aria-pressed={geo} onClick={()=>setGeo(true)}>Geographic map</button></div>
            {geo ? <React.Suspense fallback={<p>Loading map…</p>}><Geography legs={legs} focus={focus} choose={F} needs={needs}/></React.Suspense> : map}</section>
          <section className="panel">
            <h2>
              <MapPin />
              Assignments
            </h2>
            <select
              aria-label="Route status"
              value={filter}
              onChange={(e) => {
                T(e.target.value);
                F(-1);
              }}
            >
              {[
                "Active",
                "Ready",
                "Claimed",
                "In transit",
                "Delivered",
                "All",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            {focus >= 0 && (
              <button className="link" onClick={() => F(-1)}>
                Clear selection
              </button>
            )}
            {routes
              .filter((b) => selected(b.shelter, locate(b.pickup)))
              .map((b) => (
                <div className="event" key={b.id}>
                  <b>
                    {b.pickup} → {homes[b.shelter]}
                  </b>
                  <p>
                    {b.qty} {resource} · {b.state} · {b.volunteer || "Unassigned"}
                  </p>
                  <small>
                    {locate(b.pickup) < 0
                      ? "Custom pickup · location unavailable"
                      : distance(locate(b.pickup), b.shelter).toFixed(2) +
                        " km estimated"}
                  </small>
                </div>
              ))}
            {!routes.some((b) => selected(b.shelter, locate(b.pickup))) && (
              <p>
                No matching assignments. Change the status or select a different
                point.
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
