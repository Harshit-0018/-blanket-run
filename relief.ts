export const homes = ["Cedar House", "Riverbend Shelter", "North Street Haven"];
export const targets = [40, 30, 50];
export const points = [
  "Library steps",
  "Student Centre",
  "West Gate",
  "Hostel B courtyard",
];
export const sources = [
  [122, 75],
  [229, 167],
  [96, 253],
  [237, 346],
];
export const sinks = [
  [510, 80],
  [557, 218],
  [466, 340],
];
export const total = (xs: number[]) => xs.reduce((s, v) => s + v, 0);
export const locate = (name: string) =>
  points.findIndex((x) => x.toLowerCase() === name.trim().toLowerCase());
export function distance(p: number, i: number) {
  return (
    Math.round(
      Math.hypot(sources[p][0] - sinks[i][0], sources[p][1] - sinks[i][1]),
    ) / 100
  );
}
type RecordRow = {
  shelter: number;
  qty: number;
  created: number;
  delivered?: number;
  pickup: string;
  state: string;
};
export function summarize(items: RecordRow[], requests = targets) {
  const rows = homes.map((name, i) => {
    const group = items.filter((b) => b.shelter === i);
    const assigned = total(group.map((b) => b.qty));
    const received = total(
      group.filter((b) => b.state === "Delivered").map((b) => b.qty),
    );
    const last = group.reduce((t, b) => Math.max(t, b.delivered ?? 0), 0);
    return {
      name,
      assigned,
      received,
      last,
      need: Math.max(0, requests[i] - assigned),
      covered: Math.min(received, requests[i]),
    };
  });
  const completed = items.filter((b) => b.delivered !== undefined);
  const mapped = completed.filter((b) => locate(b.pickup) >= 0);
  return {
    rows,
    covered: total(rows.map((r) => r.covered)),
    done: completed.length,
    mapped: mapped.length,
    km: total(mapped.map((b) => distance(locate(b.pickup), b.shelter))),
    minutes: completed.length
      ? total(completed.map((b) => (b.delivered! - b.created) / 60000)) /
        completed.length
      : null,
  };
}
// Rank open requests once, then fill them in order without exceeding the load limit.
export function allocate(
  needs: number[],
  priority: number[],
  wait: number[],
  source: number,
  stock: number,
  capacity: number,
  fifo = false,
) {
  if (
    ![stock, capacity, ...needs].every((n) => Number.isInteger(n) && n >= 0) ||
    !capacity ||
    stock > 200
  )
    throw Error("Invalid shipment");
  const ranked = homes
    .map((name, i) => {
      const km = distance(source, i);
      const score =
        priority[i] * 100 +
        Math.min(24, wait[i]) +
        Math.min(20, needs[i] / 2) -
        km * 3;
      return {
        name,
        i,
        km,
        score,
        need: needs[i],
        priority: priority[i],
        wait: wait[i],
      };
    })
    .filter((r) => r.need > 0);
  if (!fifo) ranked.sort((a, b) => b.score - a.score || a.i - b.i);
  let left = stock;
  const trips = ranked.flatMap((row) => {
    const loads = [];
    let need = row.need;
    while (need > 0 && left > 0) {
      const qty = Math.min(left, need, capacity);
      loads.push({ ...row, qty });
      left -= qty;
      need -= qty;
    }
    return loads;
  });
  return {
    ranked,
    trips,
    left,
    km: total(trips.map((t) => t.km)),
    critical: total(trips.filter((t) => t.priority === 2).map((t) => t.qty)),
  };
}

// Dispatch heuristic for the exercise, not a medical risk classification.
export function suggestPriority(low: number, need: number, hours: number, exposed: number) {
  if (need <= 0) return 0;
  const cold = low <= 5 ? 2 : low <= 10 ? 1 : 0;
  const pressure = Number(need >= 20) + Number(hours >= 12) + Number(exposed > 0);
  return cold + pressure >= 4 ? 2 : cold + pressure >= 2 ? 1 : 0;
}
