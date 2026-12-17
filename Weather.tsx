import React, { useEffect, useState } from "react";
import { Snowflake } from "lucide-react";
import { homes, suggestPriority } from "./relief";

type Forecast = {current: number; low: number; asOf: number; end: number};
const time = (t: number) => new Date(t).toLocaleString("en-IN", {
  timeZone: "Asia/Kolkata", day:"numeric", month:"short", hour:"numeric", minute:"2-digit",
});

export default function Weather({needs, wait, apply}: {
  needs: number[]; wait: number[]; apply: (priorities: number[]) => void;
}) {
  const [weather, setWeather] = useState<Forecast | null>();
  const [simulation, setSimulation] = useState(false);
  const [reports, setReports] = useState(["","",""]);
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const res = await fetch("/api/forecast", {signal: AbortSignal.any([controller.signal,AbortSignal.timeout(5000)])});
        if (!res.ok) throw Error();
        const result = await res.json();
        if (result.end <= Date.now()) throw Error();
        if (!controller.signal.aborted) setWeather(result);
      } catch {
        if (!controller.signal.aborted) setWeather(null);
      }
    }
    void refresh();
    const timer = setInterval(refresh, 15 * 60000);
    return () => {controller.abort(); clearInterval(timer)};
  }, []);
  const low = simulation ? 4 : weather?.low;
  const priorities = needs.map((n,i)=>suggestPriority(low ?? 15,n,wait[i],Number(reports[i])));
  const valid = reports.every(v => /^\d{0,5}$/.test(v));
  return (
    <section className="forecast">
      <h2><Snowflake /> Overnight dispatch</h2>
      <p>New Delhi · Reference forecast for this fictional campus</p>
      <div role="status">
        {simulation ? <strong>Simulation · 4°C overnight low</strong>
          : weather ? <><strong>{weather.current}°C now · {weather.low}°C low</strong>
            <small>As of {time(weather.asOf)} IST · Night ends {time(weather.end)} IST</small></>
          : weather === null ? "Forecast unavailable. Keep manual priorities or try the simulation." : "Checking forecast…"}
      </div>
      <div className="row">
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Weather by Open-Meteo</a>
        <button type="button" className="link" onClick={()=>setSimulation(!simulation)}>
          {simulation ? "Exit simulation" : "Simulate 4°C"}
        </button>
      </div>
      {low !== undefined && <details>
        <summary>Review suggestions</summary>
        <p>Optional counts of people without indoor shelter. Enter totals only.</p>
        {homes.map((h,i)=><label key={h}>{h} · {needs[i] ? ["Routine","High","Critical"][priorities[i]] : "Covered"}
          <small>{needs[i]} unassigned · {wait[i] >= 24 ? "24h+ or no delivery" : wait[i]+"h waiting"}</small>
          <input inputMode="numeric" placeholder="Unreported" maxLength={5} value={reports[i]}
            onChange={e=>setReports(reports.map((v,j)=>i===j?e.target.value:v))} />
        </label>)}
        <p>One point each for 20+ unassigned, 12+ hours waiting or no delivery, and any exposure reported. Add two points at 5°C or below, one at above 5°C through 10°C. High starts at two, Critical at four. This is a planning exercise.</p>
        {!valid && <p role="alert">Use whole counts only.</p>}
        <button type="button" disabled={!valid} onClick={()=>apply(priorities)}>Apply to preview</button>
        <small>You can override each priority below. Listings remain unchanged.</small>
      </details>}
    </section>
  );
}
