// A faster drop-in for makefun-diff 1.0.0: run({ old, new }) returns exactly
// the patch string makefun-diff returns for the same two texts, byte for byte.
//
// The semantics are makefun-diff's own (see the competition rules):
//   - A text is cut into lines after every "\n"; "\r" belongs to its line, and
//     a trailing segment with no "\n" is a line too. Lines are equal only as
//     whole code-unit strings, trailing "\n" (or its absence) included.
//   - The longest common prefix of lines is kept, then the longest common
//     suffix of what remains. Between them runs Myers's greedy search: for
//     d = 0, 1, 2, ... edits, each diagonal k keeps the path that reaches
//     furthest into the old text; when a deletion and an insertion reach the
//     same point the deletion wins; no move may pass either text's end; no
//     edge diagonal is pruned; every run of equal lines (a snake) is followed
//     to its end. The first path reaching both ends is the edit script.
//   - The patch text: a header line, then hunks. Each change run lists its
//     deletions before its insertions, carries up to 3 kept lines of context
//     on each side, and two runs at most 6 kept lines apart share a hunk. A
//     final line without a trailing "\n" is written with one and followed by
//     a "%" line. Identical texts produce the header alone.
//
// Where the speed comes from (the output rule is untouched):
//   - Lines are interned to small integer ids once (one Map over both texts),
//     so every comparison inside the search is an integer comparison.
//   - The search stores, per edit count d, one packed Int32Array segment for
//     the diagonals k = -d, -d+2, ..., d: each entry is (x << 1) | choice,
//     where x is how many old lines the best path on that diagonal consumes
//     after its snake, and choice says whether its last edit was a deletion.
//     No path objects are built per step; the winning script is recovered by
//     walking the segments backwards from the finishing diagonal.

const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/** Cut a text into its lines, each keeping its "\n" when it has one. */
function tokenize(text) {
  const lines = [];
  let start = 0;
  for (;;) {
    const nl = text.indexOf('\n', start);
    if (nl === -1) break;
    lines.push(text.slice(start, nl + 1));
    start = nl + 1;
  }
  if (start < text.length) lines.push(text.slice(start));
  return lines;
}

/**
 * The edit runs of the middle slices, as two parallel arrays (kinds, counts)
 * in forward order. A and B are the middle lines' integer ids; n = A.length,
 * m = B.length, and neither slice shares a first or last line with the other.
 */
function editRuns(A, B, n, m) {
  if (n === 0) return m === 0 ? [[], []] : [[INSERT], [m]];
  if (m === 0) return [[DELETE], [n]];

  // Forward pass. segs[d] is the packed segment for edit count d; index
  // (k + d) / 2 holds diagonal k. A dead diagonal (no legal path) is -1.
  const segs = [];
  let seg = new Int32Array(1);
  {
    let x = 0;
    while (x < n && x < m && A[x] === B[x]) x++;
    seg[0] = x << 1;
    segs.push(seg);
    if (x >= n && x >= m) return [[KEEP], [x]];
  }
  let finalD = -1;
  let finalK = 0;
  for (let d = 1; finalD < 0; d++) {
    const prev = seg;
    seg = new Int32Array(d + 1);
    segs.push(seg);
    // Index i of a segment holds diagonal k = 2i - d. In the previous
    // segment the deletion's predecessor (diagonal k - 1) is index i - 1 and
    // the insertion's (diagonal k + 1) is index i, when inside its range.
    for (let i = 0; i <= d; i++) {
      const k = 2 * i - d;
      const xv = (i > 0 ? prev[i - 1] : -1) >> 1;
      const av = (i < d ? prev[i] : -1) >> 1;
      const canDel = xv >= 0 && xv < n;
      const canIns = av >= 0 && av - 1 - k < m;
      if (!canDel && !canIns) {
        seg[i] = -1;
        continue;
      }
      // The candidate further into the old text wins; on a tie (both reach
      // one point) the deletion wins: deletion iff xv >= av - 1, comparing
      // the two candidates' old positions as the reference compares them.
      let x;
      let choice;
      if (canDel && (!canIns || xv >= av - 1)) {
        x = xv + 1;
        choice = 1;
      } else {
        x = av;
        choice = 0;
      }
      let y = x - k;
      while (x < n && y < m && A[x] === B[y]) {
        x++;
        y++;
      }
      seg[i] = (x << 1) | choice;
      if (x >= n && y >= m) {
        finalD = d;
        finalK = k;
        break;
      }
    }
  }

  // Backtrack from the finishing point, collecting runs in reverse order
  // (merging neighbours of a kind as they accumulate).
  const revKinds = [];
  const revCounts = [];
  const pushRev = (kind, count) => {
    if (count <= 0) return;
    const last = revKinds.length - 1;
    if (last >= 0 && revKinds[last] === kind) revCounts[last] += count;
    else {
      revKinds.push(kind);
      revCounts.push(count);
    }
  };
  let k = finalK;
  let x = segs[finalD][(k + finalD) >> 1] >> 1;
  for (let d = finalD; d >= 1; d--) {
    const packed = segs[d][(k + d) >> 1];
    const choice = packed & 1;
    const pk = choice === 1 ? k - 1 : k + 1;
    const px = segs[d - 1][(pk + d - 1) >> 1] >> 1;
    const afterEdit = choice === 1 ? px + 1 : px;
    pushRev(KEEP, x - afterEdit);
    pushRev(choice === 1 ? DELETE : INSERT, 1);
    x = px;
    k = pk;
  }
  pushRev(KEEP, x);
  revKinds.reverse();
  revCounts.reverse();
  return [revKinds, revCounts];
}

/** One line as the patch writes it: op, the line, and "%" when it had no "\n". */
function written(op, line) {
  return line.charCodeAt(line.length - 1) === 10 ? op + line : op + line + '\n%\n';
}

/** makefun-diff 1.0.0's patch of input.old into input.new. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const a = tokenize(input.old);
  const b = tokenize(input.new);
  const n = a.length;
  const m = b.length;

  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;

  // Intern the middle lines to integer ids, one table for both texts.
  const midA = n - prefix - suffix;
  const midB = m - prefix - suffix;
  const A = new Int32Array(midA);
  const B = new Int32Array(midB);
  {
    const ids = new Map();
    let next = 0;
    for (let i = 0; i < midA; i++) {
      const line = a[prefix + i];
      let id = ids.get(line);
      if (id === undefined) {
        id = next++;
        ids.set(line, id);
      }
      A[i] = id;
    }
    for (let i = 0; i < midB; i++) {
      const line = b[prefix + i];
      let id = ids.get(line);
      if (id === undefined) {
        id = next++;
        ids.set(line, id);
      }
      B[i] = id;
    }
  }
  const [runKinds, runCounts] = editRuns(A, B, midA, midB);

  // Walk the full run list (prefix keep, middle runs, suffix keep) and fold
  // it into change runs: stretches of deletions and insertions at one place.
  const changes = [];
  let deleted = 0;
  let inserted = 0;
  {
    let o = 0;
    let p = 0;
    const feed = (kind, count) => {
      if (kind === KEEP) {
        o += count;
        p += count;
        return;
      }
      let c = changes.length > 0 ? changes[changes.length - 1] : undefined;
      if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
        c = { o, p, dels: 0, ins: 0 };
        changes.push(c);
      }
      if (kind === DELETE) {
        c.dels += count;
        o += count;
        deleted += count;
      } else {
        c.ins += count;
        p += count;
        inserted += count;
      }
    };
    if (prefix > 0) feed(KEEP, prefix);
    for (let i = 0; i < runKinds.length; i++) feed(runKinds[i], runCounts[i]);
    if (suffix > 0) feed(KEEP, suffix);
  }

  // Group change runs into hunks: runs at most 6 kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks.length > 0 ? hunks[hunks.length - 1] : undefined;
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 6) h.push(c);
    else hunks.push([c]);
  }

  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - 3);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(3, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written('=', a[at]));
      for (let i = 0; i < c.dels; i++) out.push(written('-', a[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written('+', b[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', a[at]));
  }
  return out.join('');
}
