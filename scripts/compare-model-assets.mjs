import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { readResourceReport } from './pipeline-resource-report.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

async function main() {
  const { values: { engine, id, group, verbose, help } } = parseArgs({
    options: {
      engine: { type: 'string' }, id: { type: 'string' }, group: { type: 'string' },
      verbose: { type: 'boolean' }, help: { type: 'boolean' },
    },
  });
  if (help) {
    console.log('npm run assets:status -- [--engine live2d|spine] [--id ID] [--group GROUP] [--verbose]');
    return;
  }
  if (engine && !['live2d', 'spine'].includes(engine)) throw new Error('Use --engine live2d or --engine spine.');
  const { rows, durationMs } = await readResourceReport(root);
  const selected = rows.filter(row => (!engine || row.kind === engine) &&
    (!id || row.id === id) && (!group || row.group === group));
  if (!selected.length && (id || group || engine)) throw new Error('No matching model files.');
  const differences = new Map(selected.flatMap(row => row.differences).map(file => [file.path, file.status]));
  const matched = selected.filter(row => !row.differences.length).length;
  console.log(`[assets] ${matched}/${selected.length} entries match. Compared in ${durationMs} ms.`);
  for (const status of ['localOnly', 'remoteOnly', 'changed', 'unverified']) {
    const paths = [...differences.keys()].filter(key => differences.get(key) === status);
    console.log(`[assets] ${status}: ${paths.length}`);
    for (const key of verbose ? paths : paths.slice(0, 8)) console.log('  ' + key);
    if (!verbose && paths.length > 8) console.log('  … use --verbose for all paths');
  }
}

main().catch(error => {
  console.error('[assets]', error.message);
  process.exitCode = 1;
});
