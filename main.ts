// Driver for the diff-speed-01 entry: the harness runs `node /bot/main.ts`.
// It reads every case from the input directory's cases.json (an array of
// { id, input }), answers each case on its own with run() from ./solve.js,
// and writes the answers, in the cases' order, as a JSON array to the output
// directory's answers.json. Outside the grading container the directories
// come from MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR, defaulting to /input
// and /output.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setFlagsFromString } from 'node:v8';

// Turn V8's incremental marking off before solve.js is loaded, so the whole
// run happens under the same flag the house baseline uses.
setFlagsFromString('--no-incremental-marking');

const { run } = (await import(new URL('./solve.js', import.meta.url).href)) as {
  run: (input: unknown) => unknown;
};

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const cases = JSON.parse(readFileSync(join(inputDir, 'cases.json'), 'utf8')) as { id: string; input: unknown }[];
const answers: unknown[] = [];
for (const c of cases) answers.push(run(c.input));
writeFileSync(join(outputDir, 'answers.json'), JSON.stringify(answers));
