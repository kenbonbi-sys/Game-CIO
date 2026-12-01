// Talking to the server: one EventSource per page, JSON POSTs, and the server clock (all deadlines are server time).
export type Handlers = Record<string, (data: any) => void>;

let offset = 0; // server time - local time (ms)
export const serverNow = () => Date.now() + offset;

export function connect(query: Record<string, string>, on: Handlers, onStatus?: (up: boolean) => void) {
  const qs = new URLSearchParams({ ...query });
  let es: EventSource | null = null;
  let closed = false;
  const open = () => {
    es = new EventSource(`/events?${qs}`);
    es.onopen = () => onStatus?.(true);
    es.onerror = () => {
      onStatus?.(false);
      // 401/403 close the stream for good; let the page decide (unknown phone -> join again)
      if (es && es.readyState === EventSource.CLOSED && !closed) {
        fetch(`/events?${qs}`, { method: "GET" }).then((r) => {
          if (r.status === 401 || r.status === 403) on.__denied?.(r.status);
          else setTimeout(open, 1500);
        }).catch(() => setTimeout(open, 2000));
      }
    };
    for (const [ev, fn] of Object.entries(on)) {
      if (ev.startsWith("__")) continue;
      es.addEventListener(ev, (e) => {
        const data = JSON.parse((e as MessageEvent).data);
        if (ev === "state" && typeof data.now === "number") offset = data.now - Date.now();
        fn(data);
      });
    }
  };
  open();
  return { close() { closed = true; es?.close(); } };
}

export async function post(path: string, body: object = {}) {
  try {
    const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await r.json().catch(() => ({}));
    return { status: r.status, ...data } as { status: number; ok?: boolean; error?: string; [k: string]: any };
  } catch {
    return { status: 0, error: "Mất kết nối" };
  }
}

export const fontsReady = () =>
  Promise.all([
    document.fonts.load('800 40px "Baloo 2"'),
    document.fonts.load('700 40px "Be Vietnam Pro"'),
    document.fonts.load('500 40px "Be Vietnam Pro"'),
  ]).catch(() => undefined).then(() => document.fonts.ready);

export const UI_FONT = '"Be Vietnam Pro", system-ui, sans-serif';
export const TITLE_FONT = '"Baloo 2", "Be Vietnam Pro", sans-serif';
export const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
