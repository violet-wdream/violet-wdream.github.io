import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';

// A zip checkout has no Git configuration. Never change a parent repository.
if (existsSync('.git')) {
  const options = { encoding: 'utf8', windowsHide: true };
  const configured = spawnSync('git', ['config', '--get', 'core.hooksPath'], options);
  if (configured.error) throw configured.error;
  if (configured.status === 0 && configured.stdout.trim() === '.githooks') {
    console.log('[hooks] 已启用私有文章检查。');
  } else {
    const hooks = execFileSync('git', ['rev-parse', '--git-path', 'hooks'], options).trim();
    if (configured.status !== 1 || (existsSync(hooks) && readdirSync(hooks).some(name => !name.endsWith('.sample')))) {
      console.warn('[hooks] 保留现有 Git 钩子配置。请在原 pre-commit 中调用 node scripts/check-private-posts.mjs。');
    } else {
      execFileSync('git', ['config', '--worktree', 'core.hooksPath', '.githooks'], options);
      console.log('[hooks] 已启用私有文章检查。');
    }
  }
}
