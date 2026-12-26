/**
 * WebRTC data channels reject messages over ~256 KB, which one bill photo can exceed.
 * Large messages are cut into chunks; the channel is ordered, so they only need joining.
 * ponytail: no back-pressure, so Chrome's 16 MB send buffer is the ceiling for one trip. Await bufferedamountlow if trips get there.
 */
const CHUNK = 60_000;
const MAX_CHUNKS = 2_000;
const TAG = '{"type":"chunk"';

export function sendMessage(dc: Pick<RTCDataChannel, "send">, message: string): void {
  if (message.length <= CHUNK) { dc.send(message); return; }
  const id = crypto.randomUUID();
  const n = Math.ceil(message.length / CHUNK);
  for (let i = 0; i < n; i++) dc.send(JSON.stringify({ type: "chunk", id, i, n, d: message.slice(i * CHUNK, (i + 1) * CHUNK) }));
}

/** One per channel. Feed it every raw message; returns a complete message, or null while one is still arriving. */
export function createReceiver(): (raw: string) => string | null {
  let id = "";
  let parts: string[] = [];
  return (raw) => {
    if (!raw.startsWith(TAG)) return raw;
    const c = JSON.parse(raw) as { id: string; i: number; n: number; d: string };
    if (c.i === 0 && c.n <= MAX_CHUNKS) { id = c.id; parts = []; }
    else if (c.id !== id || c.i !== parts.length) return null;
    parts.push(c.d);
    if (parts.length < c.n) return null;
    const whole = parts.join("");
    id = ""; parts = [];
    return whole;
  };
}
