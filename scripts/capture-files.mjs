import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const retryDelays = [25, 50, 100, 200, 400, 800, 1000];
const lockErrors = new Set(['EPERM', 'EACCES', 'EBUSY']);

// A reader on Windows can briefly prevent replacement. Keep the previous
// file intact until the new one can be installed in a single rename.
export async function replaceCaptureFile(temp, target) {
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.rename(temp, target);
      return;
    } catch (err) {
      if (!lockErrors.has(err.code) || attempt >= retryDelays.length) throw err;
      if (attempt === 0) console.warn(`[write] ${path.basename(target)} 暂时无法替换，正在重试（${err.code}）`);
      await wait(retryDelays[attempt]);
    }
  }
}

export async function writeCaptureFile(target, data) {
  const temp = target + '.' + process.pid + '.tmp';
  await fs.writeFile(temp, data);
  await replaceCaptureFile(temp, target);
}
