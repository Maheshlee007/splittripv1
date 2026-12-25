/**
 * Native (Capacitor) storage backend: JSON documents + bill images as real files
 * in the app's private data directory.
 *
 *   meta.json                 { profile, theme }
 *   groups/<id>.json          one Group per file
 *   personal_expenses.json    PersonalExpense[]
 *   personal_budgets.json     PersonalBudget[]
 *   payment_methods.json      CustomPaymentMethod[]
 *   lendings.json             Lending[]
 *   images/<id>.<ext>         bill photos; records hold "img:<id>.<ext>" on disk
 *                             and the original data URL in memory, so nothing
 *                             outside this file (UI, sync, exports) changes.
 */
import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";
import { nanoid } from "nanoid";
import type { Group, Profile, PersonalExpense, PersonalBudget, CustomPaymentMethod, CustomCategory, Lending } from "./types";
import { DEFAULT_PAYMENT_METHODS, type ThemePref } from "./storage.web";

const DIR = Directory.Data;
const IMG = "img:";

/* ---------- files ---------- */

async function readJson<T>(path: string, fallback: T): Promise<T> {
  try {
    const r = await Filesystem.readFile({ path, directory: DIR, encoding: Encoding.UTF8 });
    return JSON.parse(r.data as string) as T;
  } catch { return fallback; }
}
async function removeFile(path: string) {
  try { await Filesystem.deleteFile({ path, directory: DIR }); } catch { /* already gone */ }
}
async function listDir(path: string): Promise<string[]> {
  try { return (await Filesystem.readdir({ path, directory: DIR })).files.map((f) => f.name); } catch { return []; }
}

/** One write at a time per path, so read-modify-write and image GC never race. */
const queues = new Map<string, Promise<unknown>>();
function serial<T>(path: string, op: () => Promise<T>): Promise<T> {
  const next = (queues.get(path) ?? Promise.resolve()).then(op, op);
  queues.set(path, next.catch(() => undefined));
  return next;
}

/* ---------- images ---------- */

/** data URL -> on-disk ref, remembered so an unchanged photo is never rewritten. */
const refByDataUrl = new Map<string, string>();
const mimeOf = (name: string) => { const ext = name.split(".").pop()!; return ext === "jpg" ? "image/jpeg" : `image/${ext}`; };

async function externalize(s: string): Promise<string> {
  const known = refByDataUrl.get(s);
  if (known) return known;
  const m = /^data:image\/(\w+);base64,(.+)$/s.exec(s);
  if (!m) return s; // already a ref, or not an image
  const name = `${nanoid(12)}.${m[1] === "jpeg" ? "jpg" : m[1]}`;
  await Filesystem.writeFile({ path: `images/${name}`, directory: DIR, data: m[2], recursive: true });
  const ref = IMG + name;
  refByDataUrl.set(s, ref);
  return ref;
}
async function inline(s: string): Promise<string> {
  if (!s.startsWith(IMG)) return s;
  const name = s.slice(IMG.length);
  try {
    const r = await Filesystem.readFile({ path: `images/${name}`, directory: DIR });
    const dataUrl = `data:${mimeOf(name)};base64,${r.data}`;
    refByDataUrl.set(dataUrl, s);
    return dataUrl;
  } catch { return ""; } // file missing -> record loses its photo, nothing else
}

type ImageHolder = { billImage?: string };
function holders(node: unknown, out: ImageHolder[] = []): ImageHolder[] {
  if (Array.isArray(node)) node.forEach((n) => holders(n, out));
  else if (node && typeof node === "object") {
    if (typeof (node as ImageHolder).billImage === "string") out.push(node as ImageHolder);
    for (const v of Object.values(node)) holders(v, out);
  }
  return out;
}
async function mapImages<T>(doc: T, fn: (s: string) => Promise<string>): Promise<T> {
  const copy = JSON.parse(JSON.stringify(doc)) as T;
  await Promise.all(holders(copy).map(async (h) => { h.billImage = (await fn(h.billImage!)) || undefined; }));
  return copy;
}
const refsIn = (doc: unknown) => new Set(holders(doc).map((h) => h.billImage!).filter((s) => s.startsWith(IMG)));

/* ---------- documents ---------- */

/**
 * Atomically replace the document at `path` with mutate(current). Returning null deletes it.
 * Images that the new version no longer references are deleted from disk.
 * ponytail: GC is per document; a data URL shared by two documents (never happens today) would be
 * freed when the first one drops it. Content-hash the files if that ever matters.
 */
function update<T>(path: string, mutate: (cur: T | null) => T | null): Promise<void> {
  return serial(path, async () => {
    const prev = await readJson<T | null>(path, null);
    const next = mutate(prev);
    const stored = next === null ? null : await mapImages(next, externalize);
    if (stored === null) await removeFile(path);
    else await Filesystem.writeFile({ path, directory: DIR, encoding: Encoding.UTF8, data: JSON.stringify(stored), recursive: true });
    const keep = refsIn(stored);
    for (const ref of refsIn(prev)) {
      if (keep.has(ref)) continue;
      await removeFile(`images/${ref.slice(IMG.length)}`);
      for (const [k, v] of refByDataUrl) if (v === ref) refByDataUrl.delete(k);
    }
  });
}
async function read<T>(path: string): Promise<T | null> {
  const raw = await readJson<T | null>(path, null);
  return raw === null ? null : mapImages(raw, inline);
}

const upsert = <T>(arr: T[] | null, item: T, key: (x: T) => string) =>
  [...(arr ?? []).filter((x) => key(x) !== key(item)), item];
const without = <T>(arr: T[] | null, id: string, key: (x: T) => string) => (arr ?? []).filter((x) => key(x) !== id);
const byId = <T extends { id: string }>(x: T) => x.id;

/* ---------- public API (mirrors storage.web.ts) ---------- */

interface Meta { profile?: Profile; theme?: ThemePref }
const META = "meta.json";
const groupPath = (id: string) => `groups/${id}.json`;
const PE = "personal_expenses.json", PB = "personal_budgets.json", PM = "payment_methods.json", CT = "categories.json", LN = "lendings.json";

export async function loadGroups(): Promise<Group[]> {
  // ponytail: loads every bill photo up front, same as the IndexedDB backend. Resolve "img:" refs lazily in the UI if trips grow huge.
  const names = await listDir("groups");
  const gs = await Promise.all(names.filter((n) => n.endsWith(".json")).map((n) => read<Group>(`groups/${n}`)));
  return gs.filter((g): g is Group => !!g);
}
export const saveGroup = (g: Group) => update<Group>(groupPath(g.id), () => g);
export const deleteGroup = (id: string) => update<Group>(groupPath(id), () => null);

export async function loadProfile(): Promise<Profile | null> { return (await readJson<Meta>(META, {})).profile ?? null; }
export const saveProfile = (p: Profile) => update<Meta>(META, (m) => ({ ...m, profile: p }));
export async function loadTheme(): Promise<ThemePref> { return (await readJson<Meta>(META, {})).theme ?? "system"; }
export const saveTheme = (t: ThemePref) => update<Meta>(META, (m) => ({ ...m, theme: t }));

export async function loadAllPersonalExpenses(): Promise<PersonalExpense[]> { return (await read<PersonalExpense[]>(PE)) ?? []; }
export async function loadPersonalExpensesByMonth(monthKey: string): Promise<PersonalExpense[]> {
  return (await loadAllPersonalExpenses()).filter((e) => e.monthKey === monthKey);
}
export const savePersonalExpense = (e: PersonalExpense) => update<PersonalExpense[]>(PE, (a) => upsert(a, e, byId));
export const deletePersonalExpense = (id: string) => update<PersonalExpense[]>(PE, (a) => without(a, id, byId));

export async function loadPersonalBudgets(): Promise<PersonalBudget[]> { return (await readJson<PersonalBudget[]>(PB, [])); }
export const savePersonalBudget = (b: PersonalBudget) => update<PersonalBudget[]>(PB, (a) => upsert(a, b, (x) => x.monthKey));

export async function loadPaymentMethods(): Promise<CustomPaymentMethod[]> {
  const items = await readJson<CustomPaymentMethod[]>(PM, []);
  return items.length ? items : DEFAULT_PAYMENT_METHODS;
}
export const savePaymentMethod = (pm: CustomPaymentMethod) => update<CustomPaymentMethod[]>(PM, (a) => upsert(a, pm, byId));
export const deletePaymentMethod = (id: string) => update<CustomPaymentMethod[]>(PM, (a) => without(a, id, byId));

/** User-added categories only; built-ins live in lib/categories.ts. */
export async function loadCategories(): Promise<CustomCategory[]> { return readJson<CustomCategory[]>(CT, []); }
export const saveCategory = (c: CustomCategory) => update<CustomCategory[]>(CT, (a) => upsert(a, c, byId));
export const deleteCategory = (id: string) => update<CustomCategory[]>(CT, (a) => without(a, id, byId));

export async function loadLendings(): Promise<Lending[]> { return readJson<Lending[]>(LN, []); }
export const saveLending = (l: Lending) => update<Lending[]>(LN, (a) => upsert(a, l, byId));
export const deleteLending = (id: string) => update<Lending[]>(LN, (a) => without(a, id, byId));
