import { describe, it, expect } from "vitest";
import { createReceiver, sendMessage } from "./p2p-message";

const send = (msg: string) => { const out: string[] = []; sendMessage({ send: (d: unknown) => { out.push(d as string); } } as never, msg); return out; };

describe("p2p messages", () => {
  it("passes small messages through untouched", () => {
    expect(send('{"type":"heartbeat"}')).toEqual(['{"type":"heartbeat"}']);
    expect(createReceiver()('{"type":"heartbeat"}')).toBe('{"type":"heartbeat"}');
  });
  it("splits a trip with photos under the channel limit and joins it back, emoji included", () => {
    const msg = JSON.stringify({ type: "snapshot", d: "🏖₹\"\\".repeat(100_000) });
    const parts = send(msg);
    expect(Math.max(...parts.map((p) => new TextEncoder().encode(p).length))).toBeLessThan(256 * 1024);
    const receive = createReceiver();
    const got = parts.map(receive);
    expect(got.slice(0, -1).every((g) => g === null)).toBe(true);
    expect(got.at(-1)).toBe(msg);
  });
  it("drops a transfer with a missing piece and recovers on the next one", () => {
    const receive = createReceiver();
    const msg = "x".repeat(200_000);
    const [a, , ...rest] = send(msg);
    expect([a, ...rest].map(receive).every((g) => g === null)).toBe(true);
    expect(send(msg).map(receive).at(-1)).toBe(msg);
  });
});
