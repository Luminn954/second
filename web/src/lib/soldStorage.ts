export const SOLD_STORAGE_KEY = "second_sold_items";

export interface SoldRegistry {
  ids: string[];
  titles: string[];
}

export const EMPTY_SOLD_REGISTRY: SoldRegistry = {
  ids: [],
  titles: [],
};

// The demo order for this item is already delivered, so its marketplace post
// should not appear as available while the sample transaction is in progress.
export const DEFAULT_SOLD_ENTRIES = [
  { id: "cm-05", title: "Keyboard Mekanikal Aluminium 65% & Konsol Retro" },
  { title: "Custom Aluminum 65% & Retro Handheld" },
  { title: "Custom Aluminum 65% Keyboard" },
];

export function normalizeItemTitle(title?: string | null): string {
  return (title || "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function readSoldRegistry(): SoldRegistry {
  if (typeof window === "undefined") return EMPTY_SOLD_REGISTRY;
  try {
    const raw = window.localStorage.getItem(SOLD_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const ids: string[] = Array.isArray(parsed?.ids)
      ? parsed.ids.filter((x: unknown): x is string => typeof x === "string" && x.length > 0)
      : [];
    const titles: string[] = Array.isArray(parsed?.titles)
      ? parsed.titles
          .filter((x: unknown): x is string => typeof x === "string" && x.length > 0)
          .map((t: string) => normalizeItemTitle(t))
      : [];
    return mergeSoldItems(EMPTY_SOLD_REGISTRY, [
      ...DEFAULT_SOLD_ENTRIES,
      ...ids.map((id) => ({ id })),
      ...titles.map((title) => ({ title })),
    ]);
  } catch {
    return mergeSoldItems(EMPTY_SOLD_REGISTRY, DEFAULT_SOLD_ENTRIES);
  }
}

export function writeSoldRegistry(reg: SoldRegistry): void {
  if (typeof window === "undefined") return;
  try {
    const merged = mergeSoldItems(EMPTY_SOLD_REGISTRY, [
      ...DEFAULT_SOLD_ENTRIES,
      ...reg.ids.map((id) => ({ id })),
      ...reg.titles.map((title) => ({ title })),
    ]);
    window.localStorage.setItem(SOLD_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // ignore storage errors
  }
}

export function mergeSoldItems(
  current: SoldRegistry,
  entries: { id?: string; title?: string }[]
): SoldRegistry {
  const idSet = new Set(current.ids);
  const titleSet = new Set(current.titles);
  for (const entry of entries) {
    if (entry.id) idSet.add(entry.id);
    const norm = normalizeItemTitle(entry.title);
    if (norm) titleSet.add(norm);
  }
  return {
    ids: Array.from(idSet),
    titles: Array.from(titleSet),
  };
}

export function isItemSold(
  reg: SoldRegistry,
  item: { id?: string; title?: string }
): boolean {
  if (item.id && reg.ids.includes(item.id)) return true;
  const norm = normalizeItemTitle(item.title);
  if (norm && reg.titles.includes(norm)) return true;
  return false;
}
