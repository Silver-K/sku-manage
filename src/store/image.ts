// Image store backed by Vite dev server APIs
// Provides CRUD helpers for storing image Blobs associated with optional itemId

export type ImageRecord = {
  id: string;
  itemId?: string;
  createdAt: number;
  mimeType: string;
  size: number;
  rotation?: number; // 0/90/180/270 degrees
};

export type ImageMeta = Pick<ImageRecord, "id" | "itemId" | "createdAt" | "mimeType" | "size">;

const BASE = '/api/images';

async function http<T = any>(input: RequestInfo, init?: RequestInit): Promise<T> {
  const resp = await fetch(input, init);
  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    throw new Error(`HTTP ${resp.status}: ${text || resp.statusText}`);
  }
  const ct = resp.headers.get('content-type') || '';
  if (ct.includes('application/json')) return (await resp.json()) as T;
  return (await resp.text()) as unknown as T;
}

// Create or overwrite an image record
export async function saveImage(id: string, blob: Blob, itemId?: string): Promise<void> {
  const qs = itemId ? `?itemId=${encodeURIComponent(itemId)}` : '';
  await fetch(`${BASE}/${encodeURIComponent(id)}${qs}`, {
    method: 'PUT',
    headers: { 'Content-Type': blob.type || 'application/octet-stream' },
    body: blob,
  }).then(async (r) => {
    if (!r.ok) throw new Error(`Failed to save image: ${r.status}`);
  });
}

// Get the raw Blob by image id
export async function getImageBlob(id: string): Promise<Blob | undefined> {
  const resp = await fetch(`${BASE}/${encodeURIComponent(id)}`);
  if (!resp.ok) return undefined;
  return await resp.blob();
}

// Get an object URL for display; caller should revokeObjectURL when no longer needed
export async function getImageURL(id: string): Promise<string | undefined> {
  const blob = await getImageBlob(id);
  return blob ? URL.createObjectURL(blob) : undefined;
}

// rotation helpers
export async function getImageRotation(id: string): Promise<number> {
  const list = await listAllRawMetas();
  const rec = list.find((m) => m.id === id);
  return (rec?.rotation ?? 0) % 360;
}

export async function setImageRotation(id: string, rotation: number): Promise<void> {
  await http(`${BASE}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rotation }),
  });
}

// Remove an image by id
export async function deleteImage(id: string): Promise<void> {
  await http(`${BASE}/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// Remove all images associated with an itemId
export async function deleteImagesByItem(itemId: string): Promise<number> {
  const res = await http<{ ok: boolean; deleted: number }>(`${BASE}/by-item/${encodeURIComponent(itemId)}`, { method: 'DELETE' });
  return res.deleted || 0;
}

// List image metas by itemId
export async function listImagesByItem(itemId: string): Promise<ImageMeta[]> {
  const list = await http<ImageRecord[]>(`${BASE}?itemId=${encodeURIComponent(itemId)}`);
  return list.map((r) => ({ id: r.id, itemId: r.itemId, createdAt: r.createdAt, mimeType: r.mimeType, size: r.size }));
}

// List all image metas
export async function listAllImageMetas(): Promise<ImageMeta[]> {
  const list = await http<ImageRecord[]>(`${BASE}`);
  return list.map((r) => ({ id: r.id, itemId: r.itemId, createdAt: r.createdAt, mimeType: r.mimeType, size: r.size }));
}

// Remove all images (use with care)
export async function clearAllImages(): Promise<void> {
  await http(`${BASE}`, { method: 'DELETE' });
}

// Convenience: store File directly, using generated id if not provided
export async function saveFileAsImage(file: File, options?: { id?: string; itemId?: string }): Promise<string> {
  const id = options?.id ?? crypto.randomUUID();
  await saveImage(id, file, options?.itemId);
  return id;
}

// Convenience: delete images by item id
export async function deleteImagesByItemId(itemId: string): Promise<number> {
  return deleteImagesByItem(itemId);
}

// ---- internal helpers ----
async function listAllRawMetas(): Promise<ImageRecord[]> {
  return await http<ImageRecord[]>(`${BASE}`);
}