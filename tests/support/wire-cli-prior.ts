import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { WireReplayTurn } from '../../apps/web/src/data/wire-eval.ts';
import { fitOxfordForecasts } from '../../scripts/fit-oxford-forecast.ts';
import { runTrainWireModel } from '../../scripts/train-wire-model.ts';

/* Fit the public artifact formats on a separate synthetic training session. */
export const fitCliPrior = async (root: string, turns: WireReplayTurn[]) => {
  const paths = { fi16: join(root, 'fi.ndjson'), 'pi-local': join(root, 'pi.ndjson') };
  for (const [source, file] of Object.entries(paths)) {
    writeFileSync(file, turns.map(t => JSON.stringify({ ...t, session: `${source}-${t.session}` })).join('\n'));
  }
  const modelFile = join(root, 'model.json'), forecastFile = join(root, 'forecast.json');
  const { data } = await runTrainWireModel(['--mode=pretrain', `--sources=pi-local=${paths['pi-local']}`, `--out=${modelFile}`]);
  const [, forecast] = await fitOxfordForecasts(paths);
  writeFileSync(forecastFile, JSON.stringify(forecast));
  return { data, forecast, modelFile, forecastFile, args: [`--wire-model=${modelFile}`, `--wire-forecast=${forecastFile}`] };
};
