import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'url'
import { dirname, resolve } from 'path';
import type { Plugin } from 'vite'
import os from 'os'
import fs from 'fs'
import path from 'path'

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function qrUploadPlugin(): Plugin {
  // in-memory storage for uploaded files keyed by token
  const store = new Map<string, { buffer: Buffer; mime: string; name: string; createdAt: number }>();

  return {
    name: 'qr-upload-plugin',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url || '';
        if (!url.startsWith('/upload/') && !url.startsWith('/api/qr-upload/') && !url.startsWith('/api/data/') && !url.startsWith('/api/images')) return next();

        // helper senders
        const sendJSON = (obj: unknown, status = 200) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(obj));
        };
        const notFound = () => sendJSON({ error: 'not_found' }, 404);

        // helper: find LAN IPv4 address
        const findLanIPv4 = (): string | null => {
          const nets = os.networkInterfaces();
          for (const name of Object.keys(nets)) {
            const addrs = nets[name] || [];
            for (const a of addrs) {
              if (a.family === 'IPv4' && !a.internal) {
                return a.address;
              }
            }
          }
          return null;
        };

        // routes
        // ---- Images storage API (dev-only) ----
        // Layout:
        //   data/images/<id>.bin            -> raw file content
        //   data/images/meta.json           -> { [id]: { id, itemId?, createdAt, mimeType, size, rotation? } }
        const ensureImagesDirs = async () => {
          const dataDir = path.resolve(__dirname, 'data');
          const imagesDir = path.resolve(dataDir, 'images');
          await fs.promises.mkdir(imagesDir, { recursive: true });
          return { dataDir, imagesDir };
        };
        const metaFilePath = () => path.resolve(__dirname, 'data', 'images', 'meta.json');
        const readMeta = async (): Promise<Record<string, { id: string; itemId?: string; createdAt: number; mimeType: string; size: number; rotation?: number }>> => {
          try {
            const f = metaFilePath();
            if (!fs.existsSync(f)) return {};
            const txt = await fs.promises.readFile(f, 'utf-8');
            const json = JSON.parse(txt || '{}');
            return typeof json === 'object' && json ? json : {};
          } catch {
            return {};
          }
        };
        const writeMeta = async (obj: Record<string, { id: string; itemId?: string; createdAt: number; mimeType: string; size: number; rotation?: number }>) => {
          const { imagesDir } = await ensureImagesDirs();
          const f = path.resolve(imagesDir, 'meta.json');
          await fs.promises.writeFile(f, JSON.stringify(obj, null, 2), 'utf-8');
        };

        if (url === '/api/images' && req.method === 'GET') {
          // list metas, optional filter by ?itemId=
          const u = new URL(req.url!, 'http://x');
          const itemId = u.searchParams.get('itemId') || undefined;
          const meta = await readMeta();
          const list = Object.values(meta).filter(m => (itemId ? m.itemId === itemId : true));
          return sendJSON(list);
        }

        // DELETE /api/images -> clear all images
        if (url === '/api/images' && req.method === 'DELETE') {
          const meta = await readMeta();
          const { imagesDir } = await ensureImagesDirs();
          // delete all files
          await Promise.all(Object.keys(meta).map(async (id) => {
            const fp = path.resolve(imagesDir, `${id}.bin`);
            try { await fs.promises.unlink(fp); } catch {}
          }));
          await writeMeta({});
          return sendJSON({ ok: true, deleted: Object.keys(meta).length });
        }

        // DELETE /api/images/by-item/:itemId
        if (url.startsWith('/api/images/by-item/') && req.method === 'DELETE') {
          const itemId = decodeURIComponent(url.substring('/api/images/by-item/'.length));
          const meta = await readMeta();
          const { imagesDir } = await ensureImagesDirs();
          let count = 0;
          for (const [id, m] of Object.entries(meta)) {
            if (m.itemId === itemId) {
              const fp = path.resolve(imagesDir, `${id}.bin`);
              try { await fs.promises.unlink(fp); } catch {}
              delete meta[id];
              count++;
            }
          }
          await writeMeta(meta);
          return sendJSON({ ok: true, deleted: count });
        }

        // PUT /api/images/:id?itemId=...  Body: raw file
        if (url.startsWith('/api/images/') && req.method === 'PUT') {
          const u = new URL(req.url!, 'http://x');
          const id = decodeURIComponent(u.pathname.substring('/api/images/'.length));
          if (!id) return notFound();
          const itemId = u.searchParams.get('itemId') || undefined;
          const chunks: Buffer[] = [];
          req.on('data', (c) => chunks.push(Buffer.from(c)));
          req.on('end', async () => {
            try {
              const { imagesDir } = await ensureImagesDirs();
              const binPath = path.resolve(imagesDir, `${id}.bin`);
              const buffer = Buffer.concat(chunks);
              await fs.promises.writeFile(binPath, buffer);
              const meta = await readMeta();
              const mimeType = (req.headers['content-type'] as string) || 'application/octet-stream';
              meta[id] = {
                id,
                itemId,
                createdAt: Date.now(),
                mimeType,
                size: buffer.length,
                rotation: meta[id]?.rotation ?? 0,
              };
              await writeMeta(meta);
              return sendJSON({ ok: true, id, size: buffer.length });
            } catch (e) {
              return sendJSON({ error: 'write_failed', message: String(e) }, 500);
            }
          });
          return;
        }

        // GET /api/images/:id -> serve file
        if (url.startsWith('/api/images/') && req.method === 'GET') {
          const id = decodeURIComponent(url.substring('/api/images/'.length));
          const meta = await readMeta();
          const m = meta[id];
          if (!m) return notFound();
          const { imagesDir } = await ensureImagesDirs();
          const binPath = path.resolve(imagesDir, `${id}.bin`);
          if (!fs.existsSync(binPath)) return notFound();
          try {
            const stream = fs.createReadStream(binPath);
            res.statusCode = 200;
            res.setHeader('Content-Type', m.mimeType || 'application/octet-stream');
            res.setHeader('Content-Length', String(m.size || 0));
            stream.pipe(res);
            return;
          } catch (e) {
            return sendJSON({ error: 'read_failed', message: String(e) }, 500);
          }
        }

        // DELETE /api/images/:id
        if (url.startsWith('/api/images/') && req.method === 'DELETE') {
          const id = decodeURIComponent(url.substring('/api/images/'.length));
          const meta = await readMeta();
          const { imagesDir } = await ensureImagesDirs();
          const binPath = path.resolve(imagesDir, `${id}.bin`);
          try { await fs.promises.unlink(binPath); } catch {}
          if (meta[id]) delete meta[id];
          await writeMeta(meta);
          return sendJSON({ ok: true });
        }

        // PATCH /api/images/:id (JSON: { rotation: number, itemId?: string })
        if (url.startsWith('/api/images/') && req.method === 'PATCH') {
          const id = decodeURIComponent(url.substring('/api/images/'.length));
          const chunks: Buffer[] = [];
          req.on('data', (c) => chunks.push(Buffer.from(c)));
          req.on('end', async () => {
            try {
              const body = Buffer.concat(chunks).toString('utf-8');
              const json = JSON.parse(body || '{}');
              const meta = await readMeta();
              if (!meta[id]) return sendJSON({ error: 'not_found' }, 404);
              if (typeof json.rotation === 'number') meta[id].rotation = ((json.rotation % 360) + 360) % 360;
              if (typeof json.itemId === 'string' || json.itemId === null) meta[id].itemId = json.itemId || undefined;
              await writeMeta(meta);
              return sendJSON({ ok: true });
            } catch (e) {
              return sendJSON({ error: 'patch_failed', message: String(e) }, 500);
            }
          });
          return;
        }
        // data persistence: GET/POST /api/data/items
        if (url === '/api/data/items' && req.method === 'GET') {
          try {
            const dataDir = path.resolve(__dirname, 'data');
            const itemsFile = path.resolve(dataDir, 'items.json');
            if (!fs.existsSync(itemsFile)) {
              return sendJSON([]);
            }
            const buf = await fs.promises.readFile(itemsFile);
            const text = buf.toString('utf-8');
            const json = JSON.parse(text || '[]');
            return sendJSON(json);
          } catch (e) {
            return sendJSON({ error: 'read_failed', message: String(e) }, 500);
          }
        }
        if (url === '/api/data/items' && req.method === 'POST') {
          try {
            const chunks: Buffer[] = [];
            req.on('data', (c) => chunks.push(Buffer.from(c)));
            req.on('end', async () => {
              try {
                const body = Buffer.concat(chunks).toString('utf-8');
                const json = JSON.parse(body);
                const dataDir = path.resolve(__dirname, 'data');
                const itemsFile = path.resolve(dataDir, 'items.json');
                await fs.promises.mkdir(dataDir, { recursive: true });
                await fs.promises.writeFile(itemsFile, JSON.stringify(json, null, 2), 'utf-8');
                return sendJSON({ ok: true });
              } catch (e) {
                return sendJSON({ error: 'write_failed', message: String(e) }, 500);
              }
            });
            return;
          } catch (e) {
            return sendJSON({ error: 'write_failed', message: String(e) }, 500);
          }
        }
        if (url === '/api/qr-upload/lan') {
          const ip = findLanIPv4();
          const hostHeader = req.headers['host'] as string | undefined; // e.g. localhost:5173
          const port = hostHeader?.split(':')[1] || '5173';
          const host = ip ? `${ip}:${port}` : hostHeader || '';
          const proto = 'http';
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ host, url: `${proto}://${host}` }));
          return;
        }

        if (url.startsWith('/upload/')) {
          const token = decodeURIComponent(url.substring('/upload/'.length));
          const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>上传图片 - SKU Manage</title>
<style>body{font-family: ui-sans-serif,system-ui,Segoe UI,Roboto,Helvetica,Arial; padding:16px} .card{max-width:480px;margin:0 auto;border:1px solid #ddd;border-radius:8px;padding:16px} input[type=file]{width:100%;} button{padding:8px 12px;border-radius:6px;border:1px solid #ccc;background:#f8f8f8} .row{margin:12px 0}</style>
</head><body>
<div class="card">
  <h2>上传图片</h2>
  <p>选择一张图片，点击上传。上传完成后返回电脑页面。</p>
  <div class="row"><input id="file" type="file" accept="image/*" /></div>
  <div class="row"><button id="btn">上传</button></div>
  <div id="msg"></div>
</div>
<script>
const btn = document.getElementById('btn');
btn.addEventListener('click', async () => {
  const f = document.getElementById('file').files[0];
  if (!f) { alert('请选择图片'); return; }
  const name = encodeURIComponent(f.name);
  const type = encodeURIComponent(f.type);
  const url = '/api/qr-upload/${token}?name=' + name + '&type=' + type;
  document.getElementById('msg').textContent = '上传中...';
  try {
    const resp = await fetch(url, { method: 'PUT', body: f });
    if (!resp.ok) throw new Error('上传失败');
    document.getElementById('msg').textContent = '上传成功，可返回电脑页面';
  } catch (e) {
    document.getElementById('msg').textContent = '上传失败: ' + e.message;
  }
});
</script>
</body></html>`;
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(html);
          return;
        }

        // PUT /api/qr-upload/:token?name=...&type=...
        if (url.startsWith('/api/qr-upload/')) {
          const path = url.substring('/api/qr-upload/'.length);
          const [segment, qs] = path.split('?');
          const token = decodeURIComponent(segment || '');
          if (!token) return notFound();

          if (req.method === 'PUT') {
            const params = new URLSearchParams(qs || '');
            const name = params.get('name') || 'upload.bin';
            const type = params.get('type') || 'application/octet-stream';
            const chunks: Buffer[] = [];
            req.on('data', (c) => chunks.push(Buffer.from(c)));
            req.on('end', () => {
              const buffer = Buffer.concat(chunks);
              store.set(token, { buffer, mime: type, name, createdAt: Date.now() });
              sendJSON({ ok: true, size: buffer.length });
            });
            return;
          }

          // GET /api/qr-upload/status/:token
          if (req.method === 'GET' && token.startsWith('status/')) {
            const t = token.substring('status/'.length);
            const rec = store.get(t);
            return sendJSON({ ready: !!rec, name: rec?.name, size: rec?.buffer.length, mime: rec?.mime });
          }

          // GET /api/qr-upload/file/:token
          if (req.method === 'GET' && token.startsWith('file/')) {
            const t = token.substring('file/'.length);
            const rec = store.get(t);
            if (!rec) return notFound();
            res.statusCode = 200;
            res.setHeader('Content-Type', rec.mime);
            res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(rec.name)}"`);
            res.end(rec.buffer);
            return;
          }

          // DELETE /api/qr-upload/:token -> cleanup
          if (req.method === 'DELETE') {
            store.delete(token);
            return sendJSON({ ok: true });
          }

          return notFound();
        }

        return next();
      });
    }
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue(), qrUploadPlugin()],
  resolve: {
    alias: {
      '~rv': resolve(__dirname, './src/rv-components'),
    }
  },
  server: {
    open: true,
    port: 5947,
    host: true,
  }
})
