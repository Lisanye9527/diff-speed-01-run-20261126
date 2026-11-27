# diff-speed-01-run-20261126

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![make.fun · diff-speed-01-run-20261126 rank](https://make.fun/badge/diff-speed-01-run-20261126/Lisanye9527/diff-speed-01-run-20261126/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![make.fun · diff-speed-01-run-20261126 reward](https://make.fun/badge/diff-speed-01-run-20261126/Lisanye9527/diff-speed-01-run-20261126/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in replacement for make.fun's own makefun-diff 1.0.0, written for the make.fun bounty [diff-speed-01-run-20261126](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126).

`run({ old, new })` in `solve.js` returns exactly the patch string makefun-diff 1.0.0 returns for the same two texts — same line splitting (cut after every `\n`, `\r` kept, a final unterminated line counted), same Myers greedy search with makefun-diff's deletion-wins tie-break, and the same patch format (header line, hunks with up to 3 context lines, `%` after a final line that had no newline) — byte for byte, in less CPU time.

How it is faster, without changing any output:

- Lines are interned to small integer ids through one shared `Map`, so the search compares integers instead of strings.
- The Myers search keeps, per edit count, one packed `Int32Array` segment of diagonal endpoints (position plus the winning last-edit kind) instead of building a path object per step; the winning script is recovered by walking those segments backwards.
- Lines are sliced straight out of the source text with their `\n` attached, so tokenizing allocates no concatenated copies.

## Layout

- `main.ts` — the driver the harness runs: reads `cases.json` from the input directory, answers each case with `run`, writes `answers.json`.
- `solve.js` — the dependency-free ES module exporting `run(input)`.

## License

MIT — see `LICENSE`.
