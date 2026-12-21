// Keep startup independent of node_modules and newer Node APIs until the version check passes.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile, spawnSync } from 'node:child_process';
import * as util from 'node:util';

const root = fileURLToPath(new URL('../', import.meta.url));
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const run = util.promisify(execFile);

function below(version, minimum) {
  const actual = version.split('.').map(Number);
  for (const [i, value] of minimum.split('.').map(Number).entries()) {
    if (actual[i] !== value) return actual[i] < value;
  }
  return false;
}

export function runtimeErrors(engines, version, npm, proxyFlag) {
  const errors = [];
  if (below(version, engines.node.slice(2)) || !proxyFlag) {
    errors.push('Node.js ' + version + ' 不满足要求（' + engines.node + ' 且支持 --use-env-proxy）。请切换到 Node.js 26 LTS。');
  }
  if (npm && below(npm, engines.npm.slice(2))) {
    errors.push('npm ' + npm + ' 过旧，要求 ' + engines.npm + '。请更新 npm 或使用 Node.js 26 LTS 自带的 npm。');
  }
  return errors;
}

function setup() {
  // npm ci deletes existing node_modules, including the local R2 sync baseline.
  if (!fs.existsSync(path.join(root, 'node_modules'))) {
    console.log('[setup] 安装锁文件中的依赖…');
    const result = spawnSync(process.execPath, [process.env.npm_execpath, 'ci', '--include=dev'], { cwd: root, stdio: 'inherit' });
    if (result.status !== 0) {
      console.error('[setup] 依赖安装失败。请检查上述 npm 日志和网络设置，再运行 npm ci。');
      return false;
    }
  }
  const target = path.join(root, '.env.local');
  if (!fs.existsSync(target)) {
    try {
      fs.copyFileSync(path.join(root, '.env.example'), target, fs.constants.COPYFILE_EXCL);
    } catch {
      console.error('[setup] 无法创建 .env.local。请检查 .env.example 是否存在及项目目录的写入权限。');
      return false;
    }
    console.log('[setup] 已从 .env.example 创建 .env.local，可按需填写。');
  }
  return true;
}

function checkPackages(pkg, lock, errors, notices) {
  const modules = path.join(root, 'node_modules');
  if (!fs.existsSync(modules)) {
    errors.push('缺少 node_modules。首次使用请执行 npm run setup，或只安装依赖 npm ci。');
    return;
  }
  const stale = [];
  for (const [group, destination] of [['dependencies', errors], ['devDependencies', notices]]) {
    const missing = [];
    for (const name of Object.keys(pkg[group])) {
      try {
        const installed = readJson(path.join(modules, name, 'package.json'));
        if (installed.version !== lock['node_modules/' + name]?.version) stale.push(name);
      } catch {
        missing.push(name);
      }
    }
    if (missing.length) {
      const label = group === 'dependencies' ? '缺少或损坏的站点依赖' : '类型检查或测试缺少依赖';
      destination.push(label + ' ' + missing.join(', ') + '。请执行 npm ci --include=dev。');
    }
  }
  if (!fs.existsSync(path.join(modules, '.bin', process.platform === 'win32' ? 'astro.cmd' : 'astro')) && !errors.length) {
    errors.push('找不到本地 Astro 命令。请执行 npm ci，确认 npm 未禁用 bin-links。');
  }
  if (stale.length) notices.push('版本与锁文件不一致的依赖 ' + stale.join(', ') + '。请执行 npm ci。');
  if ((errors.length || notices.length) && fs.existsSync(path.join(modules, '.cache/assets-sync-state.json'))) {
    console.log('[注意] npm ci 会清空 node_modules。请先备份 node_modules/.cache/assets-sync-state.json，安装完成后放回原位。');
  }
}

function checkAssets(env, errors, notices) {
  const direct = !env.PUBLIC_ASSET_DEV_MODE && env.PUBLIC_ASSET_USE_REMOTE_IN_DEV === '1';
  const mode = env.PUBLIC_ASSET_DEV_MODE || (direct ? 'remote' : 'auto');
  if (!['auto', 'local', 'remote'].includes(mode)) {
    errors.push('PUBLIC_ASSET_DEV_MODE 无效。请改为 auto、local 或 remote。');
  }
  const base = env.PUBLIC_ASSET_BASE_URL;
  if (!base) {
    notices.push((direct ? '直连模式' : '静态预览') + '缺少模型地址。请设置 PUBLIC_ASSET_BASE_URL=https://cdn.wdream.site。');
  } else {
    try {
      const url = new URL(base);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash ||
          /\/assets\/?$/.test(url.pathname)) throw new Error();
    } catch {
      notices.push('模型地址格式有误。请使用 PUBLIC_ASSET_BASE_URL=https://cdn.wdream.site，不要附加 /assets 或凭据。');
    }
  }
  const local = ['l2d', 'spine'].some(name => {
    const dir = path.join(root, 'assets', name);
    return fs.existsSync(dir) && fs.readdirSync(dir).length > 0;
  });
  if (!local) {
    const fallback = mode === 'local' ? '离线模式无法显示模型，请改用 PUBLIC_ASSET_DEV_MODE=auto。' : '开发时可用 CDN。';
    notices.push('缺少本地模型。' + fallback + '截图前可配置 R2 并运行 npm run assets:pull -- --id 模型ID。');
  }
}

async function checkRclone(env) {
  const remote = env.ASSETS_R2_REMOTE;
  const hint = '运行 rclone config 配置只读远端，设置 ASSETS_R2_REMOTE=r2:桶名/assets。';
  if (remote) {
    const { readAssetConfig } = await import('./model-asset-manifest.mjs');
    try {
      readAssetConfig(root);
    } catch {
      return 'ASSETS_R2_REMOTE 格式无效。' + hint;
    }
  }
  try {
    const bin = env.ASSETS_RCLONE_BIN || 'rclone';
    // Only inspect local remote names. Never query a bucket or echo command output.
    const { stdout } = await run(bin, remote ? ['listremotes', '--ask-password=false'] : ['version'],
      { windowsHide: true, timeout: 2000, killSignal: 'SIGKILL' });
    if (!remote) return 'R2 下载未配置。' + hint;
    if (!stdout.split(/\r?\n/).includes(remote.split(':')[0] + ':')) {
      return 'rclone 中找不到指定的远端。' + hint;
    }
  } catch (error) {
    return error.code === 'ENOENT'
      ? 'R2 下载缺少 rclone。请安装 rclone 或指定 ASSETS_RCLONE_BIN。' + (!remote ? hint : '')
      : '无法检查 rclone。请核对 ASSETS_RCLONE_BIN 和 RCLONE_CONFIG，运行 rclone listremotes 查看原因。';
  }
}

async function checkOptions(errors, notices) {
  const file = path.join(root, '.env.local');
  const hasLocal = fs.existsSync(file);
  const local = hasLocal ? util.parseEnv(fs.readFileSync(file, 'utf8')) : {};
  const env = { ...local, ...process.env };
  if (!hasLocal) notices.unshift('未创建 .env.local。可运行 npm run setup 从 .env.example 初始化配置。');
  // Even on a fresh clone, explain optional features before the first npm ci.
  let publicEnv = env;
  if (!errors.length) {
    try {
      const { loadEnv } = await import('vite');
      publicEnv = loadEnv('development', root, 'PUBLIC_');
    } catch {
      errors.push('无法加载 Vite 或开发配置。请检查 .env 文件和本地依赖，换机后请执行 npm ci。');
    }
  }
  checkAssets(publicEnv, errors, notices);
  if (!env.BANGUMI_USERNAME?.trim()) {
    notices.push('ACG 收藏为空。设置 BANGUMI_USERNAME 为 Bangumi 用户名或 ID 后运行 npm run acg:sync。');
  } else if (!/^[\w-]+$/.test(env.BANGUMI_USERNAME.trim())) {
    notices.push('BANGUMI_USERNAME 格式无效。只填写个人主页 /user/ 后面的用户名或 ID。');
  }
  const { probePython, resolveCaptureBrowser } = await import('./icon-runtime.mjs');
  const [rclone, python] = await Promise.all([checkRclone(env), probePython(root)]);
  if (rclone) notices.push(rclone);
  const analytics = ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN'].filter(key => !env[key]?.trim());
  if (analytics.length) {
    notices.push('查看 R2 账户用量需设置 ' + analytics.join(' 和 ') + '，令牌仅需 Account Analytics Read。');
  } else {
    const day = Number(env.R2_BILLING_DAY?.trim() || 1);
    if (!/^[a-f0-9]{32}$/i.test(env.CLOUDFLARE_ACCOUNT_ID.trim())) notices.push('R2 用量统计需要 32 位十六进制的 CLOUDFLARE_ACCOUNT_ID。');
    if (!Number.isInteger(day) || day < 1 || day > 31) notices.push('R2_BILLING_DAY 应填写 1 至 31 的整数，默认值为 1。');
  }
  if (!resolveCaptureBrowser(root)) notices.push('图标截图缺少浏览器。请安装 Edge 或 Chrome，或指定 CAPTURE_BROWSER_BIN。');
  if (python.error) {
    notices.push('Python 探测' + (python.error === 'timeout' ? '超时' : '失败') + '。请核对 PYTHON_BIN，运行 python --version 确认使用 Python 3。');
  } else if (!python.available) {
    notices.push('图标裁剪未找到可用的 Python。请安装 Python 3 或指定 PYTHON_BIN，再运行 python -m pip install -r requirements.txt。');
  } else if (python.missing.length) {
    notices.push('图标裁剪无法导入 ' + python.missing.join(', ') + '。请在对应环境运行 python -m pip install -r requirements.txt。');
  }
}

async function main() {
  const pkg = readJson(path.join(root, 'package.json'));
  const npm = process.env.npm_config_user_agent?.match(/\bnpm\/([\d.]+)/)?.[1];
  console.log('[doctor] 开发环境检查 · Node.js ' + process.versions.node + (npm ? ' · npm ' + npm : ''));
  const errors = runtimeErrors(pkg.engines, process.versions.node, npm, process.allowedNodeEnvironmentFlags.has('--use-env-proxy'));
  const notices = [];
  let lock;
  try {
    lock = readJson(path.join(root, 'package-lock.json')).packages;
  } catch { /* Report missing and invalid lock files together. */ }
  if (!lock) errors.push('package-lock.json 缺失或损坏。请从当前分支恢复锁文件，然后运行 npm ci。');
  if (!errors.length) {
    if (process.argv.includes('--setup') && !setup()) return 1;
    checkPackages(pkg, lock, errors, notices);
    try {
      await checkOptions(errors, notices);
    } catch {
      notices.push('可选工具检查未完成。请检查 .env.local、assets 和工具目录的读取权限，再运行 npm run doctor。');
    }
  }
  for (const issue of errors) console.error('[必需] ' + issue);
  if (notices.length) {
    console.log('[可选] 以下项目不阻止启动。配置请写入 .env.local，修改后重启。');
    for (const issue of notices) console.log('  - ' + issue);
  }
  if (errors.length) {
    console.error('[doctor] 启动检查未通过。修复后运行 npm run doctor 复查。');
    return 1;
  }
  console.log('[doctor] 必需项检查通过。' + (process.argv.includes('--setup') ? '运行 npm run dev 启动开发服务。' : ''));
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main();
}
