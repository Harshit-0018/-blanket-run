export type Mode = "sample" | "empty";
export type Drive = { workspace: string; mode: Mode; expiresAt: number };
const storageKey = "blanket-run:workspace:v1";

function read(store: Storage): Drive | null {
  try {
    const d = JSON.parse(store.getItem(storageKey) ?? "null");
    if (typeof d?.workspace === "string" && /^[a-f0-9-]{36}$/.test(d.workspace)
      && ["sample", "empty"].includes(d.mode) && d.expiresAt * 1000 > Date.now()) return d;
  } catch { /* Discard invalid or obsolete browser state. */ }
  return null;
}

export const pinnedDrive = () => read(sessionStorage);
export const currentDrive = () => pinnedDrive() ?? read(localStorage);

export function forgetDrive(id: string) {
  for (const store of [sessionStorage, localStorage]) {
    if (read(store)?.workspace === id) store.removeItem(storageKey);
  }
  sessionStorage.removeItem("demoRole");
}

// A tab stays on its original drive even when another tab starts a fresh one.
export async function enterDrive(mode: Mode, fresh: boolean): Promise<Drive> {
  async function open() {
    let drive = fresh ? null : currentDrive();
    if (!drive) {
      const response = await fetch("/api/workspaces", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode }), signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw Error("Could not start the drive. Please retry.");
      drive = await response.json() as Drive;
      localStorage.setItem(storageKey, JSON.stringify(drive));
    }
    sessionStorage.setItem(storageKey, JSON.stringify(drive));
    return drive;
  }
  return navigator.locks ? navigator.locks.request(storageKey, open) : open();
}
