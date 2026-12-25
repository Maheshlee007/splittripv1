import { describe, it, expect, vi, beforeEach } from "vitest";

// In-memory stand-in for @capacitor/filesystem: path -> string (JSON text or base64).
const files = new Map<string, string>();
vi.mock("@capacitor/filesystem", () => ({
  Directory: { Data: "DATA" },
  Encoding: { UTF8: "utf8" },
  Filesystem: {
    readFile: async ({ path }: { path: string }) => {
      if (!files.has(path)) throw new Error("ENOENT");
      return { data: files.get(path) };
    },
    writeFile: async ({ path, data }: { path: string; data: string }) => { files.set(path, data); return { uri: path }; },
    deleteFile: async ({ path }: { path: string }) => { if (!files.delete(path)) throw new Error("ENOENT"); },
    readdir: async ({ path }: { path: string }) => ({
      files: [...files.keys()].filter((k) => k.startsWith(path + "/")).map((k) => ({ name: k.slice(path.length + 1) })),
    }),
  },
}));

import { saveGroup, loadGroups, deleteGroup, savePersonalExpense, loadAllPersonalExpenses } from "./storage.native";
import type { Group, PersonalExpense } from "./types";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const JPG = "data:image/jpeg;base64,/9j/4AAQ";
const imageFiles = () => [...files.keys()].filter((k) => k.startsWith("images/"));

function group(billImage?: string): Group {
  return {
    id: "TRIP1", name: "Goa", emoji: "🏖", currency: "INR", createdAt: 1, ownerId: "me",
    members: [{ id: "me", name: "Me", role: "owner" }],
    expenses: [{ id: "e1", description: "Taxi", amount: 100, currency: "INR", paidBy: "me", category: "travel", splitMode: "equal", splits: [], createdAt: 1, createdBy: "me", updatedAt: 1, billImage }],
    requests: [], settlements: [],
  };
}

beforeEach(() => files.clear());

describe("native storage", () => {
  it("stores bill photos as files and gives the data URL back on load", async () => {
    await saveGroup(group(PNG));
    expect(imageFiles()).toHaveLength(1);
    expect(imageFiles()[0]).toMatch(/\.png$/);
    expect(files.get("groups/TRIP1.json")).toContain('"billImage":"img:');
    expect(files.get("groups/TRIP1.json")).not.toContain("base64");

    const [g] = await loadGroups();
    expect(g.expenses[0].billImage).toBe(PNG);
  });

  it("does not rewrite an unchanged photo, and deletes a dropped one", async () => {
    await saveGroup(group(JPG));
    const [first] = imageFiles();
    await saveGroup(group(JPG));
    expect(imageFiles()).toEqual([first]);

    await saveGroup(group(undefined));
    expect(imageFiles()).toEqual([]);
    const [g] = await loadGroups();
    expect(g.expenses[0].billImage).toBeUndefined();
  });

  it("removes the document and its photos on delete", async () => {
    await saveGroup(group(PNG));
    await deleteGroup("TRIP1");
    expect(files.size).toBe(0);
    expect(await loadGroups()).toEqual([]);
  });

  it("upserts personal expenses into one file and survives a missing image file", async () => {
    const e: PersonalExpense = { id: "p1", description: "Tea", amount: 20, currency: "INR", category: "food", paymentMethod: "cash", date: 1, monthKey: "2026-12", createdAt: 1, updatedAt: 1, billImage: PNG };
    await savePersonalExpense(e);
    await savePersonalExpense({ ...e, amount: 25 });
    expect(imageFiles()).toHaveLength(1);

    files.delete(imageFiles()[0]); // simulate a lost file
    const all = await loadAllPersonalExpenses();
    expect(all).toHaveLength(1);
    expect(all[0].amount).toBe(25);
    expect(all[0].billImage).toBeUndefined();
  });
});
