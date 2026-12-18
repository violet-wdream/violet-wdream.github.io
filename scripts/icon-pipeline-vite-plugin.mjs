import { createFingerprinter, planBatch } from './icon-pipeline-scope.mjs';
import { readResourceReport } from './pipeline-resource-report.mjs';
import { createUsageReader } from './r2-usage.mjs';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Request payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function safeReadJson(filePath, fallback = null) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function buildPythonEnv(exePath, baseEnv = process.env) {
  const env = { ...baseEnv };
  if (process.platform !== 'win32' || !path.isAbsolute(exePath)) {
    return env;
  }
  const exeDir = path.dirname(exePath);
  const extraDirs = [
    exeDir,
    path.join(exeDir, 'Library', 'mingw-w64', 'bin'),
    path.join(exeDir, 'Library', 'usr', 'bin'),
    path.join(exeDir, 'Library', 'bin'),
    path.join(exeDir, 'Scripts'),
    path.join(exeDir, 'DLLs'),
  ].filter((dir) => fs.existsSync(dir));

  const rawPath = baseEnv.Path || baseEnv.PATH || '';
  const seen = new Set();
  const merged = [];
  for (const dir of [...extraDirs, ...rawPath.split(';')]) {
    const trimmed = dir.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(trimmed);
  }
  delete env.PATH;
  delete env.Path;
  env.Path = merged.join(';');
  return env;
}

function resolvePythonRuntime(preferredBin = process.env.PYTHON_BIN) {
  const candidates = [];
  if (preferredBin) {
    candidates.push(preferredBin);
  } else if (process.platform === 'win32') {
    const res = spawnSync('where.exe', ['python'], { encoding: 'utf8', windowsHide: true });
    if (res.status === 0 && res.stdout) {
      for (const line of res.stdout.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || /\\WindowsApps\\python\.exe$/i.test(trimmed)) continue;
        candidates.push(trimmed);
      }
    }
  }
  if (!candidates.length) candidates.push('python');

  for (const cand of candidates) {
    const env = buildPythonEnv(cand);
    const probe = spawnSync(cand, ['-c', 'import numpy, PIL.Image'], {
      env,
      encoding: 'utf8',
      windowsHide: true,
    });
    if (probe.status === 0) {
      return { command: cand, env };
    }
  }
  return { command: candidates[0], env: buildPythonEnv(candidates[0]) };
}

export function iconPipelineDevPlugin(rootDir = process.cwd()) {
  let comparing = null;
  const assetsDir = path.resolve(rootDir, 'assets');
  const capturesDir = path.resolve(rootDir, '.tmp-model-captures');
  const rawDir = path.join(capturesDir, 'raw');
  const capturesJsonPath = path.join(capturesDir, 'captures.json');
  const queuesJsonPath = path.join(capturesDir, 'review-queues.json');
  const overridesPath = path.resolve(rootDir, 'scripts', 'model-icon-overrides.json');
  const l2dModelsPath = path.resolve(rootDir, 'src', 'data', 'live2d-models.json');
  const spineModelsPath = path.resolve(rootDir, 'src', 'data', 'spine-models.json');
  const outManifestPath = path.resolve(rootDir, 'src', 'data', 'model-icons.json');

  let activeChild = null;
  let jobCounter = 0;
  let finalizedCompleted = false;
  let lastJob = {
    id: 0,
    task: null, // capture | generate | finalize
    status: 'idle', // idle | running | done | error | killed
    exitCode: null,
    startedAt: null,
    finishedAt: null,
    progress: { completed: 0, total: 0, percent: 0, label: '' },
    logs: [],
  };

  function catalog() {
    return { live2d: safeReadJson(l2dModelsPath, []), spine: safeReadJson(spineModelsPath, []) };
  }

  function currentBatch() {
    const report = safeReadJson(queuesJsonPath, null);
    if (!report?.scope || !report.items?.length || !fs.existsSync(capturesJsonPath)) return null;
    const hash = createHash('sha256').update(fs.readFileSync(capturesJsonPath)).digest('hex');
    return report.captureHash === hash ? report : null;
  }

  function checkedBatch(body) {
    const batch = currentBatch();
    if (!batch || !body.fingerprint || batch.fingerprint !== body.fingerprint) {
      throw new Error('当前批次已变化，请重新检查预览。');
    }
    return batch;
  }

  function updateProgressFromLine(part) {
    if (lastJob.task === 'capture') {
      const m = part.match(/^\[(l2d|spine)\s+(\d+)\].*\((\d+)\/(\d+)\)$/i);
      if (m) {
        lastJob.progress.completed = Number(m[3]);
        lastJob.progress.total = Number(m[4]);
        lastJob.progress.label = `${m[1].toUpperCase()} #${m[2]}`;
      }
    } else if (lastJob.task === 'generate' || lastJob.task === 'finalize') {
      const m = part.match(/^\[gen\]\s+(\d+)\/(\d+)\s+(\S+)\s+(\S+)/);
      if (m) {
        lastJob.progress.completed = Number(m[1]);
        lastJob.progress.total = Number(m[2]);
        lastJob.progress.label = `${m[3]} (${m[4]})`;
      }
    }

    if (lastJob.progress.total > 0) {
      lastJob.progress.percent = Math.min(
        100,
        Math.round((lastJob.progress.completed / lastJob.progress.total) * 100)
      );
    }
  }

  function appendLog(line) {
    const text = String(line || '').replace(/\r/g, '');
    for (const part of text.split('\n')) {
      if (!part) continue;
      updateProgressFromLine(part);
      lastJob.logs.push(part);
      if (lastJob.logs.length > 500) {
        lastJob.logs.shift();
      }
    }
  }

  function startProcess(taskName, command, args, targetTotal, env, next = null, previous = null) {
    if (activeChild) {
      return { ok: false, error: `已有任务正在运行 (${lastJob.task})` };
    }
    finalizedCompleted = false;

    const id = previous?.id ?? ++jobCounter;
    lastJob = {
      id,
      task: taskName,
      batch: next?.batch ?? previous?.batch,
      status: 'running',
      exitCode: null,
      startedAt: previous?.startedAt ?? new Date().toISOString(),
      finishedAt: null,
      progress: { completed: 0, total: targetTotal, percent: 0, label: '启动中...' },
      logs: [...(previous?.logs ?? []), taskName === 'capture' ? '[1/2] 开始截图' :
        taskName === 'generate' ? '[2/2] 自动裁剪与分级' : '正在生成正式图标'],
    };

    const child = spawn(command, args, {
      cwd: rootDir,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    activeChild = child;

    child.stdout?.on('data', (buf) => appendLog(buf.toString('utf8')));
    child.stderr?.on('data', (buf) => appendLog(buf.toString('utf8')));
    child.on('error', (err) => {
      appendLog(`[error] ${err.message}`);
      lastJob.status = 'error';
      lastJob.finishedAt = new Date().toISOString();
    });
    child.on('close', (code, signal) => {
      if (activeChild !== child) return;
      activeChild = null;
      if (next && code === 0 && !signal && lastJob.status === 'running') {
        startProcess('generate', next.command, next.args, targetTotal, next.env, null, lastJob);
        return;
      }
      lastJob.exitCode = code;
      lastJob.finishedAt = new Date().toISOString();
      if (lastJob.status === 'running') {
        lastJob.status = code === 0 ? 'done' : signal ? 'killed' : 'error';
      }
      if (lastJob.status === 'done') {
        lastJob.progress.percent = 100;
        if (lastJob.progress.total > 0) {
          lastJob.progress.completed = lastJob.progress.total;
        }
        if (taskName === 'finalize') {
          finalizedCompleted = true;
        }
      }
      appendLog(`[exit] code=${code ?? 'null'}${signal ? ` signal=${signal}` : ''}`);
      if (code === 3228369023) {
        appendLog('[hint] Windows 0xC06D007F：Python 扩展 DLL 加载失败，请确认环境 Library\\bin 或设置 PYTHON_BIN');
      }
    });

    return { ok: true, job: lastJob };
  }

  function buildGenerateArgs(body, selected, scope, stage) {
    const high = Number(body.highThreshold ?? 0.78);
    const med = Number(body.mediumThreshold ?? 0.48);
    if (!Number.isFinite(high) || !Number.isFinite(med) || !(0 < med && med < high && high <= 1)) {
      throw new Error('阈值无效：需满足 0 < medium < high <= 1.0');
    }
    const args = [
      'scripts/generate-model-icons.py',
      '--captures-dir',
      '.tmp-model-captures',
      '--out-public-dir',
      'public/model-icons',
      '--out-manifest',
      'src/data/model-icons.json',
      '--overrides',
      'scripts/model-icon-overrides.json',
      '--review-html',
      '.tmp-model-captures/review.html',
      '--queue-manifest',
      '.tmp-model-captures/review-queues.json',
      '--high-threshold',
      String(high),
      '--medium-threshold',
      String(med),
    ];
    args.push('--stage', stage, '--selection', selected.join(','), '--scope', JSON.stringify(scope));
    return args;
  }

  function summarizeCaptures() {
    const rawCaptures = safeReadJson(capturesJsonPath, []);
    if (!Array.isArray(rawCaptures)) return [];
    return rawCaptures.map((c) => {
      const m = c.meta || {};
      return {
        kind: c.kind,
        index: c.index,
        name: c.name,
        id: c.id || null,
        cubism: c.cubism || null,
        pngFile: c.pngFile || null,
        error: c.error || null,
        stats: {
          eyes: Array.isArray(m.eyeDrawableBoxes) ? m.eyeDrawableBoxes.length : 0,
          faces: Array.isArray(m.faceDrawableBoxes) ? m.faceDrawableBoxes.length : 0,
          hitAreas: Array.isArray(m.hitAreaBoxes) ? m.hitAreaBoxes.length : 0,
          headBones: Array.isArray(m.headBones) ? m.headBones.length : 0,
          torsoBones: Array.isArray(m.torsoBones) ? m.torsoBones.length : 0,
        },
      };
    });
  }

  return {
    name: 'icon-pipeline-dev-api',
    configureServer(server) {
      const readUsage = createUsageReader(rootDir);
      // The Vite watcher ignores generated files. Serve new icons immediately
      // without restarting dev or reloading the page during a batch.
      const serveFiles = (root, allowed) => (req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next();
        let urlPath;
        try { urlPath = decodeURIComponent((req.url || '/').split('?')[0]); }
        catch { return sendJson(res, 400, { error: 'Invalid path' }); }
        if (!allowed.test(urlPath)) return next();
        const target = path.resolve(root, '.' + urlPath);
        if (!target.startsWith(root + path.sep)) return next();
        fs.readFile(target, (err, buffer) => {
          if (err) return next();
          res.setHeader('Content-Type', MIME_TYPES[path.extname(target).toLowerCase()]);
          res.setHeader('Cache-Control', 'no-store');
          res.end(req.method === 'HEAD' ? undefined : buffer);
        });
      };
      server.middlewares.use('/model-icons', serveFiles(
        path.resolve(rootDir, 'public/model-icons'), /^\/(?:avatars|thumbs)\/[^/\\:]+\.webp$/i,
      ));
      server.middlewares.use('/__api/icon-pipeline/files', serveFiles(
        capturesDir, /^\/(?:raw\/[^/\\:]+\.png|review-drafts\/(?:avatars|thumbs|auto)\/[^/\\:]+\.webp|review\.html|review-queues\.json|captures\.json)$/i,
      ));

      server.middlewares.use('/__api/icon-pipeline', async (req, res, next) => {
        const subUrl = (req.url || '/').split('?')[0];

        if (req.method === 'GET' && ['/resources/diff', '/resources/usage'].includes(subUrl)) {
          const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
          const host = req.headers.host;
          if (!server.config.env.DEV || !local || !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)
            || req.headers['sec-fetch-site'] !== 'same-origin') {
            return sendJson(res, 403, { error: '请从本机开发页面查看资源信息。' });
          }
          if (subUrl === '/resources/usage') return sendJson(res, 200, await readUsage());
          try {
            comparing ??= readResourceReport(rootDir).finally(() => { comparing = null; });
            return sendJson(res, 200, { report: await comparing });
          } catch (error) {
            return sendJson(res, 500, { error: error.message });
          }
        }

        if (req.method === 'GET' && subUrl === '/status') {
          let rawCount = 0;
          if (fs.existsSync(rawDir)) {
            rawCount = fs.readdirSync(rawDir).filter((f) => f.endsWith('.png')).length;
          }
          // The capture child replaces captures.json after every model. While
          // preparing, the UI only needs job progress, never a partial batch.
          const preparing = activeChild !== null && lastJob.task !== 'finalize';
          const capturesSummary = preparing ? [] : summarizeCaptures();
          const queues = preparing ? null : currentBatch();
          const overrides = safeReadJson(overridesPath, {});
          const published = safeReadJson(outManifestPath, []);
          const publishedItems = Array.isArray(published) ? published : [];

          return sendJson(res, 200, {
            devApiOnline: true,
            assetsExists: fs.existsSync(assetsDir),
            expectedTotal: Object.values(catalog()).reduce((sum, models) => sum + models.length, 0),
            capturesReady: capturesSummary.length > 0,
            captures: capturesSummary,
            rawCount,
            publishedCount: publishedItems.length,
            publishedItems,
            overridesCount: overrides && typeof overrides === 'object' ? Object.keys(overrides).length : 0,
            overrides: overrides || {},
            queues,
            finalizedCompleted,
            job: lastJob,
          });
        }

        if (req.method === 'POST' && (subUrl === '/capture' || subUrl === '/plan')) {
          try {
            if (!fs.existsSync(assetsDir)) throw new Error('本地缺少 assets 目录，请先下载模型文件。');
            const body = await readJsonBody(req);
            const batch = planBatch(rootDir, body, catalog(), safeReadJson(outManifestPath, []));
            const { selected, scope } = batch;
            if (subUrl === '/plan') return sendJson(res, 200, batch);
            if (activeChild) return sendJson(res, 409, { error: '请等待当前任务结束。' });
            if (!selected.length) return sendJson(res, 200, { ok: true, skipped: true });
            const args = ['scripts/capture-model-renders.mjs'];
            for (const kind of ['live2d', 'spine']) {
              const indices = selected.filter(key => key.startsWith(kind + ':')).map(key => key.split(':')[1]);
              if (indices.length) args.push(kind === 'live2d' ? '--l2d' : '--spine', indices.join(','));
            }
            if (body.resume !== false) args.push('--resume');
            const generate = buildGenerateArgs(body, selected, scope, 'generate');
            const next = {
              ...resolvePythonRuntime(), args: generate,
              batch: { scope, thresholds: { high: Number(body.highThreshold ?? 0.78), medium: Number(body.mediumThreshold ?? 0.48) } },
            };
            const started = startProcess('capture', process.execPath, args, selected.length, process.env, next);
            return sendJson(res, started.ok ? 200 : 409, started);
          } catch (err) {
            return sendJson(res, 400, { ok: false, error: err.message });
          }
        }

        if (req.method === 'POST' && subUrl === '/generate') {
          try {
            const body = await readJsonBody(req);
            if (body.stage !== 'finalize') throw new Error('请从第 1 步启动截图与裁剪。');
            if (activeChild) return sendJson(res, 409, { error: '请等待当前任务结束。' });
            const batch = checkedBatch(body);
            const models = catalog();
            const fingerprint = createFingerprinter(rootDir);
            const selected = batch.items.map(item => {
              const model = models[item.kind]?.[item.index];
              if (!model || model.id !== item.id || fingerprint(item.kind, model) !== item.sourceHash) {
                throw new Error(`${item.name} 的资源已变化，请重新运行第 1 步。`);
              }
              return item.kind + ':' + item.index;
            });
            const args = buildGenerateArgs({
              highThreshold: batch.thresholds.high, mediumThreshold: batch.thresholds.medium,
            }, selected, batch.scope, 'finalize');
            const runtime = resolvePythonRuntime();
            const started = startProcess('finalize', runtime.command, args, selected.length, runtime.env);
            return sendJson(res, started.ok ? 200 : 409, started);
          } catch (err) {
            return sendJson(res, 400, { ok: false, error: err.message });
          }
        }

        if (req.method === 'POST' && subUrl === '/overrides') {
          let body = {};
          try {
            body = await readJsonBody(req);
          } catch (err) {
            return sendJson(res, 400, { ok: false, error: err.message });
          }
          if (activeChild) return sendJson(res, 409, { ok: false, error: '任务运行期间无法修改校准记录' });
          const incoming = body.overrides;
          if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
            return sendJson(res, 400, { ok: false, error: 'overrides 必须是对象字典' });
          }
          let batch;
          try { batch = checkedBatch(body); }
          catch (err) { return sendJson(res, 409, { error: err.message }); }
          const allowed = new Set(batch.items.map(item => item.baseKey));
          const sanitized = safeReadJson(overridesPath, {});
          if (!Array.isArray(body.reset ?? [])) return sendJson(res, 400, { error: '重置列表无效。' });
          for (const key of body.reset ?? []) {
            if (!allowed.has(key)) return sendJson(res, 400, { error: '只能重置本批模型。' });
            delete sanitized[key];
          }
          for (const [key, val] of Object.entries(incoming)) {
            if (!allowed.has(key)) return sendJson(res, 400, { error: '只能保存本批模型。' });
            if (!val || typeof val !== 'object') continue;
            const entry = {};
            if (Array.isArray(val.avatarBox) && val.avatarBox.length === 4) {
              entry.avatarBox = val.avatarBox.map((n) => Math.max(0, Math.min(1024, Math.round(Number(n) || 0))));
            }
            if (val.focus && typeof val.focus === 'object') {
              entry.focus = {
                x: Number(Math.max(0, Math.min(100, Number(val.focus.x) || 0)).toFixed(1)),
                y: Number(Math.max(0, Math.min(100, Number(val.focus.y) || 0)).toFixed(1)),
              };
            }
            if (typeof val.coverScale === 'number' && Number.isFinite(val.coverScale)) {
              entry.coverScale = Number(Math.max(1, Math.min(2.5, val.coverScale)).toFixed(2));
            }
            if (entry.avatarBox) {
              const [x, y, u, v] = entry.avatarBox;
              if (x >= u || y >= v || u - x !== v - y) {
                return sendJson(res, 400, { ok: false, error: `${key} 的头像框必须是有效正方形` });
              }
            }
            if (Object.keys(entry).length) sanitized[key] = entry;
          }

          fs.mkdirSync(path.dirname(overridesPath), { recursive: true });
          fs.writeFileSync(overridesPath + '.tmp', JSON.stringify(sanitized, null, 2) + '\n', 'utf8');
          fs.renameSync(overridesPath + '.tmp', overridesPath);
          finalizedCompleted = false;

          return sendJson(res, 200, {
            ok: true,
            savedCount: Object.keys(sanitized).length,
            overrides: sanitized,
          });
        }

        if (req.method === 'POST' && subUrl === '/kill') {
          if (!activeChild) {
            return sendJson(res, 200, { ok: true, message: '当前无运行中任务' });
          }
          if (lastJob.task === 'finalize') {
            return sendJson(res, 409, { ok: false, error: '正式文件写入期间无法停止，请等待完成' });
          }
          lastJob.status = 'killed';
          try {
            activeChild.kill('SIGTERM');
          } catch { }
          appendLog('[killed by user]');
          return sendJson(res, 200, { ok: true, job: lastJob });
        }

        if (req.method === 'POST' && subUrl === '/cleanup') {
          if (activeChild) {
            return sendJson(res, 409, { ok: false, error: '请先等待或停止当前运行中的任务' });
          }
          // Other tools also keep reports and recovery files in the parent folder.
          for (const dir of [rawDir, path.join(capturesDir, 'review-drafts')]) {
            fs.rmSync(dir, { recursive: true, force: true });
          }
          for (const file of [capturesJsonPath, queuesJsonPath, path.join(capturesDir, 'review.html')]) {
            fs.rmSync(file, { force: true });
          }
          finalizedCompleted = false;
          return sendJson(res, 200, { ok: true });
        }

        return next();
      });
    },
  };
}
