import type { Item } from '../types/item'

const KEY = 'sku_manage_items'

export function listItems(): Item[] {
  const raw = localStorage.getItem(KEY)
  if (!raw) return []
  try {
    const arr = JSON.parse(raw) as Item[]
    return Array.isArray(arr) ? arr : []
  } catch {
    return []
  }
}

export function saveItems(items: Item[]) {
  localStorage.setItem(KEY, JSON.stringify(items))
}

// --- File persistence via Vite dev server ---
async function readItemsFromFile(): Promise<Item[]> {
  try {
    const resp = await fetch('/api/data/items');
    if (!resp.ok) return [];
    const data = await resp.json();
    return Array.isArray(data) ? (data as Item[]) : [];
  } catch {
    return [];
  }
}

async function writeItemsToFile(items: Item[]): Promise<void> {
  try {
    await fetch('/api/data/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(items),
    });
  } catch {
    // ignore dev write errors
  }
}

export async function ensureItemsLoaded(): Promise<Item[]> {
  const cached = listItems();
  if (cached.length > 0) return cached;
  const fromFile = await readItemsFromFile();
  if (fromFile.length > 0) saveItems(fromFile);
  return fromFile;
}

export async function saveItemsBoth(items: Item[]): Promise<void> {
  saveItems(items);
  await writeItemsToFile(items);
}

export async function upsertItem(item: Item): Promise<void> {
  const items = listItems();
  const idx = items.findIndex(i => i.id === item.id)
  if (idx >= 0) items[idx] = item
  else items.unshift(item)
  await saveItemsBoth(items)
}

export function getItem(id: string): Item | undefined {
  return listItems().find(i => i.id === id)
}

export async function deleteItem(id: string): Promise<void> {
  const items = listItems().filter(i => i.id !== id)
  await saveItemsBoth(items)
}
