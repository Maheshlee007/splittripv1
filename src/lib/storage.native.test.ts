import { describe, it, expect, vi, beforeEach } from "vitest";

// In-memory stand-in for the Android Store plugin (StorePlugin.java): same contract, one Map.
const { rows, writes, fail } = vi.hoisted(() => ({ rows: new Map<string, string>(), writes: [] as string[][], fail: { read: false } }));
vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => true },
  registerPlugin: () => ({
    read: async ({ prefix }: { prefix: string }) => {
      if (fail.read) throw new Error("disk");
      return { rows: [...rows].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => ({ k, v })) };
    },
    write: async (b: { set: { k: string; v: string }[]; del: string[]; prune: { prefix: string; keep: string[] }[] }) => {
      writes.push(b.set.map((r) => r.k));
      b.set.forEach((r) => rows.set(r.k, r.v));
      b.del.forEach((k) => rows.delete(k));
      b.prune.forEach((p) => [...rows.keys()].filter((k) => k.startsWith(p.prefix) && !p.keep.includes(k)).forEach((k) => rows.delete(k)));
    },
  }),
}));

import { saveGroup, loadGroups, deleteGroup, savePersonalExpense, loadAllPersonalExpenses, loadPaymentMethods, savePaymentMethod, loadProfile } from "./storage.native";
import type { Group, PersonalExpense } from "./types";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const photos = () => [...rows.keys()].filter((k) => k.startsWith("img/"));

function group(billImage?: string, id = "TRIP22"): Group {
  return {
    id, name: "Goa", emoji: "🏖", currency: "INR", createdAt: 1, ownerId: "me",
    members: [{ id: "me", name: "Me", role: "owner" }],
    expenses: [{ id: "e1", description: "Taxi", amount: 100, currency: "INR", paidBy: "me", category: "travel", splitMode: "equal", splits: [], createdAt: 1, createdBy: "me", updatedAt: 1, billImage }],
    requests: [], settlements: [],
  };
}
const tea: PersonalExpense = { id: "p1", description: "Tea", amount: 20, currency: "INR", category: "food", paymentMethod: "cash", date: 1, monthKey: "2026-12", createdAt: 1, updatedAt: 1 };

beforeEach(async () => { await deleteGroup("TRIP22"); rows.clear(); writes.length = 0; fail.read = false; });

describe("native storage", () => {
  it("keeps bill photos in their own row and gives the data URL back on load", async () => {
    await saveGroup(group(PNG));
    expect(photos()).toHaveLength(1);
    expect(rows.get("group/TRIP22")).not.toContain("base64");
    expect((await loadGroups())[0].expenses[0].billImage).toBe(PNG);
  });

  it("does not resend an unchanged photo, and deletes a dropped one", async () => {
    await saveGroup(group(PNG));
    await saveGroup(group(PNG));
    expect(writes[1]).toEqual(["group/TRIP22"]);
    await saveGroup(group());
    expect(photos()).toEqual([]);
    await saveGroup(group(PNG));
    expect(photos()).toHaveLength(1);
  });

  it("removes the record and only its own photos on delete", async () => {
    await saveGroup(group(PNG));
    await savePersonalExpense({ ...tea, billImage: PNG });
    await deleteGroup("TRIP22");
    expect([...rows.keys()].sort()).toEqual(["expense/p1", expect.stringMatching(/^img\/expense\/p1\//)]);
  });

  it("writes a burst in one transaction, in order, last value winning", async () => {
    await Promise.all([1, 2, 3].map((n) => savePersonalExpense({ ...tea, id: `p${n}` })).concat(savePersonalExpense({ ...tea, amount: 99 })));
    expect(writes).toHaveLength(1);
    const all = await loadAllPersonalExpenses();
    expect(all).toHaveLength(3);
    expect(all.find((e) => e.id === "p1")!.amount).toBe(99);
  });

  it("never follows a photo reference to another record", async () => {
    await savePersonalExpense({ ...tea, description: "private" });
    await saveGroup(group("img:expense/p1"));
    expect(rows.get("group/TRIP22")).not.toContain("img:");
    rows.set("group/TRIP22", JSON.stringify(group("img:expense/p1")));
    expect((await loadGroups())[0].expenses[0].billImage).toBeUndefined();
  });

  it("reports an unreadable database instead of pretending it is empty", async () => {
    fail.read = true;
    await expect(loadProfile()).rejects.toThrow("disk");
  });

  it("keeps the built-in payment methods when one is added", async () => {
    await loadPaymentMethods();
    await savePaymentMethod({ id: "sodexo", label: "Sodexo" });
    expect((await loadPaymentMethods()).map((m) => m.id)).toEqual(expect.arrayContaining(["upi", "cash", "sodexo"]));
  });
});
