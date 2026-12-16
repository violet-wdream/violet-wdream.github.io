import fs from 'node:fs';
import os from 'node:os';
import { createHash } from 'node:crypto';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createServer as createViteServer } from 'vite';

const ROOT_DIR = process.cwd();
const ASSETS_DIR = path.resolve(ROOT_DIR, 'assets');
const PUBLIC_DIR = path.resolve(ROOT_DIR, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.moc3': 'application/octet-stream',
  '.moc': 'application/octet-stream',
  '.mtn': 'text/plain; charset=utf-8',
  '.skel': 'application/octet-stream',
  '.atlas': 'text/plain; charset=utf-8',
};

function parseArgs(argv) {
  const opts = {
    out: path.resolve(ROOT_DIR, '.tmp-model-captures'),
    l2d: [],
    spine: [],
    all: false,
    resume: false,
    port: 0,
    cdpPort: 9233,
    edgePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out' && argv[i + 1]) opts.out = path.resolve(argv[++i]);
    else if (a === '--l2d' && argv[i + 1]) {
      opts.l2d = argv[++i]
        .split(',')
        .map((s) => Number.parseInt(s.trim(), 10))
        .filter((n) => Number.isInteger(n) && n >= 0);
    } else if (a === '--spine' && argv[i + 1]) {
      opts.spine = argv[++i]
        .split(',')
        .map((s) => Number.parseInt(s.trim(), 10))
        .filter((n) => Number.isInteger(n) && n >= 0);
    } else if (a === '--all') opts.all = true;
    else if (a === '--resume') opts.resume = true;
    else if (a === '--cdp-port' && argv[i + 1]) opts.cdpPort = Number(argv[++i]);
    else if (a === '--edge' && argv[i + 1]) opts.edgePath = argv[++i];
  }
  return opts;
}

const CAPTURE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Model Capture Harness</title>
  <style>
    html, body {
      margin: 0;
      padding: 0;
      width: 1024px;
      height: 1024px;
      overflow: hidden;
      background: transparent;
    }
    .stage {
      position: fixed;
      left: 0;
      top: 0;
      width: 1024px;
      height: 1024px;
      pointer-events: none;
    }
  </style>
  <script>
    // Force preserveDrawingBuffer so canvas.toDataURL captures WebGL framebuffers reliably.
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, attrs) {
      if (type === 'webgl' || type === 'webgl2') {
        attrs = Object.assign({}, attrs, { preserveDrawingBuffer: true, alpha: true });
      }
      return origGetContext.call(this, type, attrs);
    };
    try {
      Object.defineProperty(window, 'devicePixelRatio', { value: 1, configurable: true });
    } catch {}
  </script>
</head>
<body>
  <div id="l2d-stage" class="stage"></div>
  <div id="spine-stage" class="stage" hidden></div>
  <script type="module">
    import l2dModels from '/src/data/live2d-models.json';
    import spineModels from '/src/data/spine-models.json';
    import { Live2DPlayer } from '/src/scripts/live2d-player.ts';
    import { SpinePlayer } from '/src/scripts/spine-player.ts';


    const nextFrames = async (count = 4) => {
      for (let i = 0; i < count; i++) {
        await new Promise((r) => requestAnimationFrame(() => r()));
      }
    };

    localStorage.setItem('l2d-render-settings', JSON.stringify({
      textureLod: 'full',
      resolutionScale: 1,
      antialias: true,
      mouseFollow: false,
      showHitAreas: false,
      maxAnisotropy: 4,
      stageSize: 'md',
    }));
    localStorage.setItem('l2d-spine-settings', JSON.stringify({
      speed: 1,
      loop: true,
      defaultMix: 0,
      showBackground: false,
    }));

    const l2dHost = document.getElementById('l2d-stage');
    const spineHost = document.getElementById('spine-stage');

    let l2dPlayer = null;
    let spinePlayer = null;
    let l2dSinceReset = 0;

    function resetPlayers() {
      if (l2dPlayer) {
        try { l2dPlayer.destroy(); } catch {}
        l2dPlayer = null;
      }
      if (spinePlayer) {
        try { spinePlayer.destroy(); } catch {}
        spinePlayer = null;
      }
      l2dHost.textContent = '';
      spineHost.textContent = '';
      l2dSinceReset = 0;
    }

    function transformBoxToStage(model, lt, b) {
      const x = b.x * lt.a + lt.tx;
      const y = b.y * lt.d + lt.ty;
      const w = b.width * lt.a;
      const h = b.height * lt.d;
      if (!(w > 0 && h > 0)) return null;
      const pts = [
        model.toGlobal({ x, y }),
        model.toGlobal({ x: x + w, y }),
        model.toGlobal({ x, y: y + h }),
        model.toGlobal({ x: x + w, y: y + h }),
      ];
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      const maxX = Math.max(...xs);
      const maxY = Math.max(...ys);
      return {
        x: minX,
        y: minY,
        w: maxX - minX,
        h: maxY - minY,
      };
    }

    function extractLive2DMeta(player) {
      const model = player.currentModel;
      const app = player.app;
      if (!model || !app) return null;
      const internal = model.internalModel;
      const lt = internal?.localTransform;
      const hitAreaBoxes = [];
      const eyeDrawableBoxes = [];
      const faceDrawableBoxes = [];
      const mouthDrawableBoxes = [];
      const browDrawableBoxes = [];
      const headParams = {};

      if (lt && typeof internal.getDrawableBounds === 'function') {
        const hitAreas = internal.hitAreas || {};
        for (const [name, area] of Object.entries(hitAreas)) {
          let idx = area.index;
          if (idx < 0 && typeof internal.getDrawableIndex === 'function') {
            idx = internal.getDrawableIndex(area.id);
          }
          if (idx >= 0) {
            const b = internal.getDrawableBounds(idx);
            const rect = transformBoxToStage(model, lt, b);
            if (rect) hitAreaBoxes.push({ name, ...rect });
          }
        }

        const core = internal.coreModel;
        if (core) {
          const paramNames = [
            'ParamAngleX',
            'ParamAngleY',
            'ParamAngleZ',
            'ParamBodyAngleX',
            'PARAM_ANGLE_X',
            'PARAM_ANGLE_Y',
            'PARAM_ANGLE_Z',
            'PARAM_BODY_ANGLE_X',
          ];
          for (const pName of paramNames) {
            try {
              if (
                typeof core.getParameterIndex === 'function' &&
                typeof core.getParameterValueByIndex === 'function'
              ) {
                const pIdx = core.getParameterIndex(pName);
                if (pIdx >= 0) {
                  const val = Number(core.getParameterValueByIndex(pIdx));
                  if (Number.isFinite(val)) headParams[pName] = val;
                }
              } else if (typeof core.getParamFloat === 'function') {
                const val = Number(core.getParamFloat(pName));
                if (Number.isFinite(val) && val !== 0) headParams[pName] = val;
              }
            } catch {}
          }
        }

        let ids = [];
        if (core?._model?.drawables?.ids) {
          ids = Array.from(core._model.drawables.ids);
        } else if (Array.isArray(core?.drawables?.ids)) {
          ids = core.drawables.ids;
        }
        const excludeRe = /weapon|gun|sword|rig|ship|bg|back|shadow|effect|fx|hand|arm|leg|foot|shoe|thigh|breast|chest|skirt|dress|cape|wing|tail/i;
        const eyeRe = /(?:^|[_-])(eye|iris|pupil|eyeball|eyebrow|brow|lash|sclera)|eye(?:_?[lr])?$/i;
        const browRe = /eyebrow|brow/i;
        const mouthRe = /mouth|lip|tongue|teeth/i;
        const faceRe = /face|head(?:_?skin|base)?|mouth|lip|nose|cheek|blush/i;
        for (let i = 0; i < ids.length; i++) {
          const id = String(ids[i] || '');
          if (!id || excludeRe.test(id)) continue;
          const isEye = eyeRe.test(id) || /eye/i.test(id);
          const isBrow = browRe.test(id);
          const isMouth = mouthRe.test(id);
          const isFace = faceRe.test(id);
          if (!isEye && !isFace) continue;
          try {
            const b = internal.getDrawableBounds(i);
            const rect = transformBoxToStage(model, lt, b);
            if (!rect || rect.w < 2 || rect.h < 2) continue;
            if (isBrow && !/hair|bang/i.test(id)) {
              browDrawableBoxes.push({ id, ...rect });
            } else if (isEye && !/hair|bang/i.test(id)) {
              eyeDrawableBoxes.push({ id, ...rect });
            } else if (isMouth && !/hair|hat/i.test(id)) {
              mouthDrawableBoxes.push({ id, ...rect });
              faceDrawableBoxes.push({ id, ...rect });
            } else if (isFace && !/hair|hat|ear|horn|halo|crown/i.test(id)) {
              faceDrawableBoxes.push({ id, ...rect });
            }
          } catch {}
        }
      }

      const mb = model.getBounds();
      return {
        modelBounds: { x: mb.x, y: mb.y, w: mb.width, h: mb.height },
        hitAreaBoxes,
        eyeDrawableBoxes,
        browDrawableBoxes: browDrawableBoxes.slice(0, 24),
        mouthDrawableBoxes: mouthDrawableBoxes.slice(0, 24),
        faceDrawableBoxes: faceDrawableBoxes.slice(0, 60),
        headParams,
      };
    }

    function extractSpineMeta(sp) {
      const skel = sp.skeleton;
      const bounds = sp.bounds;
      const canvas = sp.canvas;
      if (!skel || !bounds || !canvas) return null;

      const cssW = canvas.clientWidth || 1024;
      const cssH = canvas.clientHeight || 1024;
      const baseFit = Math.min(
        (cssW * 0.9) / Math.max(1, bounds.width),
        (cssH * 0.9) / Math.max(1, bounds.height)
      );
      const effScale = baseFit * (sp.userScale || 1);
      const viewW = cssW / effScale;
      const viewH = cssH / effScale;
      const centerX = bounds.x + bounds.width / 2 - (sp.offsetX || 0) / effScale;
      const centerY = bounds.y + bounds.height / 2 + (sp.offsetY || 0) / effScale;
      const left = centerX - viewW / 2;
      const bottom = centerY - viewH / 2;

      const toPx = (wx, wy) => ({
        x: ((wx - left) / viewW) * cssW,
        y: (1 - (wy - bottom) / viewH) * cssH,
      });

      const bones = [];
      const torsoBones = [];
      const headRe = /head|face|eye|brow|mouth|neck|hair|chin|ear/i;
      const torsoRe = /torso|chest|spine|body|rib|upper|waist|pelvis/i;
      const excludeRe = /weapon|gun|sword|bg|back|shadow|fx|effect|hand|foot|leg|hip|tail|wing/i;
      for (const bone of skel.bones || []) {
        const name = String(bone?.data?.name || '');
        if (!name || excludeRe.test(name)) continue;
        const p = toPx(bone.worldX, bone.worldY);
        const a = Number(bone.a);
        const c = Number(bone.c);
        // Spine world Y is up, screen Y is down -> screen-space vector of bone +X axis is (a, -c)
        const rotationDeg =
          Number.isFinite(a) && Number.isFinite(c) && (a !== 0 || c !== 0)
            ? Number(((Math.atan2(-c, a) * 180) / Math.PI).toFixed(2))
            : null;
        if (headRe.test(name)) {
          bones.push({ name, x: p.x, y: p.y, rotationDeg });
        } else if (torsoRe.test(name)) {
          torsoBones.push({ name, x: p.x, y: p.y });
        }
      }

      return {
        worldBounds: bounds,
        headBones: bones,
        torsoBones,
      };
    }

    function measureCanvasVisibleBox(canvas) {
      const dim = 128;
      const probe = document.createElement('canvas');
      probe.width = dim;
      probe.height = dim;
      const ctx = probe.getContext('2d');
      if (!ctx) return null;
      ctx.clearRect(0, 0, dim, dim);
      ctx.drawImage(canvas, 0, 0, dim, dim);
      const data = ctx.getImageData(0, 0, dim, dim).data;
      let x0 = dim, y0 = dim, x1 = -1, y1 = -1;
      for (let y = 0; y < dim; y++) {
        for (let x = 0; x < dim; x++) {
          if (data[(y * dim + x) * 4 + 3] > 10) {
            if (x < x0) x0 = x;
            if (y < y0) y0 = y;
            if (x > x1) x1 = x;
            if (y > y1) y1 = y;
          }
        }
      }
      if (x1 < x0 || y1 < y0) return null;
      const s = 1024 / dim;
      return { x: x0 * s, y: y0 * s, w: (x1 - x0 + 1) * s, h: (y1 - y0 + 1) * s };
    }

    async function waitForFrame(canvas, render) {
      const deadline = performance.now() + 750;
      let prev = null;
      let stable = 0;
      do {
        await nextFrames(2);
        render();
        const box = measureCanvasVisibleBox(canvas);
        if (box && prev && ['x', 'y', 'w', 'h'].every(k => Math.abs(prev[k] - box[k]) <= 8)) {
          if (++stable >= 2) return;
        } else {
          stable = 0;
        }
        prev = box;
      } while (performance.now() < deadline);
      if (!prev) throw new Error('No visible pixels in capture');
    }

    window.__captureApp = {
      l2dCount: l2dModels.length,
      spineCount: spineModels.length,
      l2dModels,
      spineModels,
      resetPlayers,
      async captureLive2D(index) {
        spineHost.hidden = true;
        l2dHost.hidden = false;
        if (spinePlayer) spinePlayer.setActive(false);

        if (l2dSinceReset >= 20 && l2dPlayer) {
          try { l2dPlayer.destroy(); } catch {}
          l2dPlayer = null;
          l2dHost.textContent = '';
          l2dSinceReset = 0;
        }

        if (!l2dPlayer) {
          l2dPlayer = new Live2DPlayer({
            container: l2dHost,
            models: l2dModels,
            assetBaseUrl: '',
          });
          await l2dPlayer.init(index);
          await l2dPlayer.updateRenderSettings({
            textureLod: 'full',
            resolutionScale: 1,
            antialias: true,
            mouseFollow: false,
            showHitAreas: false,
            maxAnisotropy: 4,
          });
        } else {
          l2dPlayer.setActive(true);
          await l2dPlayer.loadModel(index, 0, false);
        }
        l2dSinceReset++;

        const app = l2dPlayer.app;
        const model = l2dPlayer.currentModel;
        if (!app || !model) {
          throw new Error('Live2D model failed to mount');
        }
        await waitForFrame(app.canvas, () => app.renderer.render(app.stage));
        // Auto-fit models whose visible rendered pixels clip the 1024x1024 stage edges (ignoring huge invisible meshes)
        for (let pass = 0; pass < 2; pass++) {
          const vb = measureCanvasVisibleBox(app.canvas);
          if (!vb) break;
          const touchesEdge = vb.x <= 8 || vb.y <= 8 || vb.x + vb.w >= 1016 || vb.y + vb.h >= 1016;
          if (!touchesEdge) break;
          if (vb.w > 930 || vb.h > 930 || pass === 1) {
            const fit = Math.min(0.92, 920 / Math.max(1, vb.w), 920 / Math.max(1, vb.h));
            model.scale.set(model.scale.x * fit);
            app.renderer.render(app.stage);
            const vb2 = measureCanvasVisibleBox(app.canvas) || vb;
            model.x += 512 - (vb2.x + vb2.w / 2);
            model.y += 512 - (vb2.y + vb2.h / 2);
          } else {
            model.x += 512 - (vb.x + vb.w / 2);
            model.y += 512 - (vb.y + vb.h / 2);
          }
          await nextFrames(2);
          app.renderer.render(app.stage);
        }
        const meta = extractLive2DMeta(l2dPlayer);
        const info = l2dPlayer.getModelInfo();
        const dataUrl = app.canvas.toDataURL('image/png');
        return { kind: 'live2d', index, info, meta, dataUrl };
      },
      async captureSpine(index) {
        l2dHost.hidden = true;
        spineHost.hidden = false;
        if (l2dPlayer) l2dPlayer.setActive(false);

        if (!spinePlayer) {
          spinePlayer = new SpinePlayer({
            container: spineHost,
            models: spineModels,
            assetBaseUrl: '',
            initialShared: { resolutionScale: 1, antialias: true },
          });
        }
        spinePlayer.setActive(true);
        const info = await spinePlayer.loadModel(index, false);
        await spinePlayer.updateRenderSettings({
          showBackground: false,
          resolutionScale: 1,
          antialias: true,
        });
        await waitForFrame(spinePlayer.canvas, () => spinePlayer.renderFrame?.(0));
        const meta = extractSpineMeta(spinePlayer);
        const dataUrl = spinePlayer.canvas.toDataURL('image/png');
        return { kind: 'spine', index, info, meta, dataUrl };
      },
    };
    window.__captureReady = true;
  </script>
</body>
</html>`;

function createStaticHandler(rootDir, urlPrefix) {
  return (req, res, next) => {
    if (!req.url || !req.url.startsWith(urlPrefix)) return next();
    const rawSub = req.url.slice(urlPrefix.length).split('?')[0];
    const relPath = decodeURIComponent(rawSub).replace(/^\/+/, '');
    const target = path.resolve(rootDir, relPath);
    if (!target.startsWith(rootDir + path.sep) && target !== rootDir) {
      res.statusCode = 403;
      res.end('Forbidden');
      return;
    }
    fs.stat(target, (err, stat) => {
      if (err || !stat.isFile()) return next();
      const ext = path.extname(target).toLowerCase();
      res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
      fs.createReadStream(target).pipe(res);
    });
  };
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve(), { once: true });
      this.ws.addEventListener('error', (err) => reject(err), { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression, timeoutMs = 30000) {
    const timer = new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`CDP eval timeout after ${timeoutMs}ms`)), timeoutMs).unref()
    );
    const res = await Promise.race([
      this.send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      }),
      timer,
    ]);
    if (res.exceptionDetails) {
      throw new Error(
        res.exceptionDetails.exception?.description ||
          res.exceptionDetails.text ||
          'Runtime.evaluate exception'
      );
    }
    return res.result?.value;
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

async function waitForCdpTarget(cdpPort, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const resp = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
      if (resp.ok) {
        const list = await resp.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for Edge CDP on port ${cdpPort}`);
}

// Include configuration and local model files, including nested textures and motions.
// Keep the legacy Live2D fingerprint shape while ignoring display names and groups.
function resourceFingerprint({ group, resolution, sizeBytes, ...model }) {
  const { id, ...legacy } = model;
  const config = model.path ? { ...legacy, name: id ?? model.name } : model;
  const hash = createHash('sha256').update(JSON.stringify(config));
  const src = model.path ?? model.skel ?? model.json;
  const folder = path.dirname(path.join(ROOT_DIR, Array.isArray(src) ? src[0] : src));
  for (const file of fs.readdirSync(folder, { recursive: true }).sort()) {
    const stat = fs.statSync(path.join(folder, file));
    if (stat.isFile()) hash.update(JSON.stringify([file, stat.size, stat.mtimeMs]));
  }
  return hash.digest('hex');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const rawDir = path.join(opts.out, 'raw');
  const userDataDir = path.join(os.tmpdir(), `wdream-model-capture-edge-${opts.cdpPort}`);
  fs.mkdirSync(rawDir, { recursive: true });
  fs.rmSync(path.join(opts.out, 'edge-profile'), { recursive: true, force: true });
  fs.rmSync(userDataDir, { recursive: true, force: true });
  fs.mkdirSync(userDataDir, { recursive: true });

  const vite = await createViteServer({
    root: ROOT_DIR,
    cacheDir: path.resolve(ROOT_DIR, 'node_modules', '.vite-capture'),
    server: {
      middlewareMode: true,
      watch: null,
      hmr: false,
    },
    appType: 'custom',
    logLevel: 'error',
  });

  const serveAssets = createStaticHandler(ASSETS_DIR, '/assets');
  const serveVendor = createStaticHandler(path.join(PUBLIC_DIR, 'vendor'), '/vendor');

  const server = http.createServer((req, res) => {
    if (req.url === '/__capture.html') {
      vite
        .transformIndexHtml(req.url, CAPTURE_HTML)
        .then((html) => {
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(html);
        })
        .catch((err) => {
          res.statusCode = 500;
          res.end(String(err));
        });
      return;
    }
    serveAssets(req, res, () => {
      serveVendor(req, res, () => {
        vite.middlewares(req, res, () => {
          res.statusCode = 404;
          res.end('Not found');
        });
      });
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`[server] listening at ${baseUrl}`);

  async function launchSession() {
    const edge = spawn(
      opts.edgePath,
      [
        '--headless=new',
        `--remote-debugging-port=${opts.cdpPort}`,
        `--user-data-dir=${userDataDir}`,
        '--window-size=1024,1024',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--no-first-run',
        '--no-default-browser-check',
        `${baseUrl}/__capture.html`,
      ],
      { stdio: 'ignore' }
    );
    const target = await waitForCdpTarget(opts.cdpPort);
    const cdp = new CdpClient(target.webSocketDebuggerUrl);
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1024,
      height: 1024,
      deviceScaleFactor: 1,
      mobile: false,
    });
    for (let i = 0; i < 120; i++) {
      const ready = await cdp.eval('Boolean(window.__captureReady)', 5000);
      if (ready) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    return { edge, cdp };
  }

  function closeSession(session) {
    if (!session) return;
    session.cdp?.close();
    try {
      session.edge?.kill('SIGKILL');
    } catch {}
  }

  let session = null;
  try {
    session = await launchSession();
    let cdp = session.cdp;

    const counts = await cdp.eval('({ l2d: window.__captureApp.l2dCount, spine: window.__captureApp.spineCount })');
    const l2dIndices = opts.all
      ? Array.from({ length: counts.l2d }, (_, i) => i)
      : opts.l2d;
    const spineIndices = opts.all
      ? Array.from({ length: counts.spine }, (_, i) => i)
      : opts.spine;

    const manifestPath = path.join(opts.out, 'captures.json');
    const models = {
      live2d: JSON.parse(fs.readFileSync('src/data/live2d-models.json', 'utf8')),
      spine: JSON.parse(fs.readFileSync('src/data/spine-models.json', 'utf8')),
    };
    const previous = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : [];
    const results = new Map();
    for (const row of previous) {
      const model = models[row.kind]?.[row.index];
      if (model && (row.id ?? row.name) === model.id) {
        results.set(row.kind + ':' + row.index, { ...row, id: model.id, name: model.name });
      }
    }
    const flushManifest = () => {
      const rows = [...results.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.index - b.index);
      const tmp = manifestPath + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(rows, null, 2));
      fs.renameSync(tmp, manifestPath);
    };

    let capturedSinceRestart = 0;
    const ensureHealthySession = async (force = false) => {
      if (!force && capturedSinceRestart < 25) return;
      closeSession(session);
      await new Promise((r) => setTimeout(r, 400));
      session = await launchSession();
      cdp = session.cdp;
      capturedSinceRestart = 0;
    };

    const requests = [
      ...new Set(l2dIndices.map(i => 'live2d:' + i)),
      ...new Set(spineIndices.map(i => 'spine:' + i)),
    ];
    if (!requests.length) throw new Error('No valid capture indices');
    for (const [i, key] of requests.entries()) {
      const [kind, index] = key.split(':');
      const idx = Number(index);
      const model = models[kind][idx];
      if (!model) throw new Error('Unknown model ' + key);
      const live = kind === 'live2d';
      const label = live ? 'l2d' : 'spine';
      const log = msg => console.log('[' + label + ' ' + idx + '] ' + msg + ' (' + (i + 1) + '/' + requests.length + ')');
      const cached = results.get(key);
      const info = { kind, index: idx, id: model.id, name: model.name, ...(live ? {} : { version: model.version }) };
      try {
        const fingerprint = resourceFingerprint(model);
        if (opts.resume && cached?.fingerprint === fingerprint && cached.pngFile &&
            fs.existsSync(path.join(rawDir, cached.pngFile))) {
          log('cached');
          continue;
        }
        await ensureHealthySession(false);
        const method = live ? 'captureLive2D' : 'captureSpine';
        const res = await cdp.eval('window.__captureApp.' + method + '(' + idx + ')', 45000);
        const slug = model.id.replace(/[^a-zA-Z0-9_-]+/g, '_');
        const pngFile = label + '_' + index.padStart(live ? 3 : 2, '0') + '_' + slug + '.png';
        const target = path.join(rawDir, pngFile);
        fs.writeFileSync(target + '.tmp', Buffer.from(res.dataUrl.split(',')[1], 'base64'));
        fs.renameSync(target + '.tmp', target);
        results.set(key, { ...info, fingerprint, pngFile, meta: res.meta, ...(live ? { cubism: res.info?.cubism } : {}) });
        capturedSinceRestart++;
        log('captured');
      } catch (err) {
        results.set(key, { ...info, error: err.message });
        log('ERR: ' + err.message);
        flushManifest();
        if (i + 1 < requests.length) await ensureHealthySession(true);
      }
      flushManifest();
    }
    flushManifest();
    console.log('[done] wrote ' + results.size + ' entries to ' + manifestPath);
  } finally {
    closeSession(session);
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore temp profile cleanup errors while Edge exits
    }
    await vite.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
