/**
 * Native (Android) storage backend: SQLite through the app's own Store plugin
 * (android/app/src/main/java/com/splittrip/app/StorePlugin.java).
 *
 *   meta/profile, meta/theme      settings
 *   group/<id>                    one Group per row
 *   expense/<id> budget/<month> method/<id> category/<id> lending/<id>
 *   img/<record key>/<sha256>     bill photos, in their own database file
 *
 * Records hold "img:<photo key>" on disk and the original data URL in memory, so
 * nothing outside this file (UI, sync, exports) knows about it.
 */
import { registerPlugin } from "@capacitor/core";
import { toast } from "sonner";
import type { Group, Profile, PersonalExpense, PersonalBudget, CustomPaymentMethod, CustomCategory, Lending } from "./types";
import { DEFAULT_PAYMENT_METHODS, type ThemePref } from "./storage.web";

interface Row { k: string; v: string }
interface Batch { set: Row[]; del: string[]; prune: { prefix: string; keep: string[] }[] }
interface StorePlugin {
  read(o: { prefix: string }): Promise<{ rows: Row[] }>;
  write(b: Batch): Promise<void>;
}
const Store = registerPlugin<StorePlugin>("Store");

const REF = "img:";
const photoPrefix = (key: string) => `img/${key}/`;

/* ---------- bill photos ---------- */

type PhotoHolder = { billImage?: string };
function holders(node: unknown, out: PhotoHolder[] = []): PhotoHolder[] {
  if (Array.isArray(node)) node.forEach((n) => holders(n, out));
  else if (node && typeof node === "object") {
    if (typeof (node as PhotoHolder).billImage === "string") out.push(node as PhotoHolder);
    for (const v of Object.values(node)) holders(v, out);
  }
  return out;
}

async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Photo keys known to be on disk, so an unchanged photo is not sent over the bridge again. */
const stored = new Set<string>();

/* ---------- writes ---------- */

type Op = { key: string; doc: unknown; deleted?: boolean };
let pending: Op[] = [];
let flushing: Promise<void> | null = null;

/** Writes run strictly in call order; everything queued while one is running goes into the next transaction. */
function enqueue(op: Op): Promise<void> {
  pending.push(op);
  const p = (flushing ?? Promise.resolve()).catch(() => undefined).then(() => (pending.length ? flush() : undefined));
  flushing = p;
  // Most callers fire and forget; a failed save must never be silent.
  p.catch((e) => { console.error("[SplitTrip] save failed", e); toast.error("Couldn't save. Check free storage and try again.", { id: "save-failed" }); });
  return p;
}

async function flush(): Promise<void> {
  const last = new Map(pending.map((op) => [op.key, op])); // later writes to the same record win
  pending = [];
  const batch: Batch = { set: [], del: [], prune: [] };
  for (const { key, doc, deleted } of last.values()) {
    const prefix = photoPrefix(key);
    const keep = new Set<string>();
    if (deleted) batch.del.push(key);
    else {
      const copy = JSON.parse(JSON.stringify(doc));
      for (const h of holders(copy)) {
        // Only real images are stored; a "img:..." string from a peer or backup file is dropped.
        if (!h.billImage!.startsWith("data:")) { delete h.billImage; continue; }
        const photo = prefix + (await sha256(h.billImage!));
        if (!stored.has(photo) && !keep.has(photo)) batch.set.push({ k: photo, v: h.billImage! });
        keep.add(photo);
        h.billImage = REF + photo;
      }
      batch.set.push({ k: key, v: JSON.stringify(copy) });
    }
    batch.prune.push({ prefix, keep: [...keep] });
  }
  await Store.write(batch);
  for (const { prefix, keep } of batch.prune) {
    for (const k of stored) if (k.startsWith(prefix)) stored.delete(k);
    keep.forEach((k) => stored.add(k));
  }
}

const put = (key: string, doc: unknown) => enqueue({ key, doc });
const del = (key: string) => enqueue({ key, doc: null, deleted: true });

/* ---------- reads ---------- */

/** Every record under a prefix. Throws if the database can't be read, so "unreadable" is never mistaken for "empty". */
async function all<T>(prefix: string): Promise<T[]> {
  await flushing?.catch(() => undefined);
  const { rows } = await Store.read({ prefix });
  // ponytail: loads every bill photo up front, same as the IndexedDB backend. Resolve refs lazily in the UI if the photo count grows huge.
  return Promise.all(rows.map(async ({ k, v }) => {
    const doc = JSON.parse(v) as T;
    await Promise.all(holders(doc).map(async (h) => {
      const photo = h.billImage!.slice(REF.length);
      // A record may only point at its own photos.
      const row = h.billImage!.startsWith(REF + photoPrefix(k)) ? (await Store.read({ prefix: photo })).rows[0] : undefined;
      if (row) { stored.add(photo); h.billImage = row.v; } else delete h.billImage;
    }));
    return doc;
  }));
}

/* ---------- public API (mirrors storage.web.ts) ---------- */

export const loadGroups = () => all<Group>("group/");
export const saveGroup = (g: Group) => put(`group/${g.id}`, g);
export const deleteGroup = (id: string) => del(`group/${id}`);

export const loadProfile = async (): Promise<Profile | null> => (await all<Profile>("meta/profile"))[0] ?? null;
export const saveProfile = (p: Profile) => put("meta/profile", p);
export const loadTheme = async (): Promise<ThemePref> => (await all<ThemePref>("meta/theme"))[0] ?? "system";
export const saveTheme = (t: ThemePref) => put("meta/theme", t);

export const loadAllPersonalExpenses = () => all<PersonalExpense>("expense/");
export const loadPersonalExpensesByMonth = async (monthKey: string) => (await loadAllPersonalExpenses()).filter((e) => e.monthKey === monthKey);
export const savePersonalExpense = (e: PersonalExpense) => put(`expense/${e.id}`, e);
export const deletePersonalExpense = (id: string) => del(`expense/${id}`);

export const loadPersonalBudgets = () => all<PersonalBudget>("budget/");
export const savePersonalBudget = (b: PersonalBudget) => put(`budget/${b.monthKey}`, b);

/** The built-in methods are written on first use, so that adding or deleting one doesn't hide the rest. */
export async function loadPaymentMethods(): Promise<CustomPaymentMethod[]> {
  const items = await all<CustomPaymentMethod>("method/");
  if (items.length) return items;
  await Promise.all(DEFAULT_PAYMENT_METHODS.map(savePaymentMethod));
  return DEFAULT_PAYMENT_METHODS;
}
export const savePaymentMethod = (pm: CustomPaymentMethod) => put(`method/${pm.id}`, pm);
export const deletePaymentMethod = (id: string) => del(`method/${id}`);

/** User-added categories only; built-ins live in lib/categories.ts. */
export const loadCategories = () => all<CustomCategory>("category/");
export const saveCategory = (c: CustomCategory) => put(`category/${c.id}`, c);
export const deleteCategory = (id: string) => del(`category/${id}`);

export const loadLendings = () => all<Lending>("lending/");
export const saveLending = (l: Lending) => put(`lending/${l.id}`, l);
export const deleteLending = (id: string) => del(`lending/${id}`);
