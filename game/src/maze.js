// maze.js — seeded maze generation and the rules of moving through it.
// Pure logic, no DOM: the Node tests import this file directly. Walls are a
// per-cell bitmask (N=1 E=2 S=4 W=8). A turnstile cell only lets you enter
// along one axis; the bell flips that axis every phase, so routes open and
// close on a timer the player can read. Generation proves with BFS that the
// start, every seal and the exit stay reachable in BOTH bell phases.

import { makeRng } from './rng.js';

export const DIRS = [
  { name: 'N', dx: 0, dy: -1, bit: 1, opposite: 4 },
  { name: 'E', dx: 1, dy: 0, bit: 2, opposite: 8 },
  { name: 'S', dx: 0, dy: 1, bit: 4, opposite: 1 },
  { name: 'W', dx: -1, dy: 0, bit: 8, opposite: 2 },
];
export const dirByName = (name) => DIRS.find((d) => d.name === name);
export const keyOf = (x, y) => `${x},${y}`;

/** Carve a perfect maze (recursive backtracker), then braid in loops. */
export function carveMaze(w, h, rng, braid = 0.14) {
  const walls = new Uint8Array(w * h).fill(15);
  const seen = new Uint8Array(w * h);
  const stack = [[0, h - 1]];
  seen[(h - 1) * w] = 1;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const options = DIRS.filter((d) => {
      const nx = x + d.dx, ny = y + d.dy;
      return nx >= 0 && ny >= 0 && nx < w && ny < h && !seen[ny * w + nx];
    });
    if (!options.length) { stack.pop(); continue; }
    const d = rng.pick(options);
    const nx = x + d.dx, ny = y + d.dy;
    walls[y * w + x] &= ~d.bit;
    walls[ny * w + nx] &= ~d.opposite;
    seen[ny * w + nx] = 1;
    stack.push([nx, ny]);
  }
  // Braid: knock extra walls so there are loops to route around a turnstile.
  const loops = Math.floor(w * h * braid);
  for (let i = 0; i < loops; i++) {
    const x = rng.int(w), y = rng.int(h);
    const d = rng.pick(DIRS);
    const nx = x + d.dx, ny = y + d.dy;
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
    walls[y * w + x] &= ~d.bit;
    walls[ny * w + nx] &= ~d.opposite;
  }
  return walls;
}

/**
 * Can an actor step from (x,y) along dir in this bell phase?
 * Entering a turnstile cell is only allowed along the axis the bell
 * currently opens (phase 0: east-west, phase 1: north-south); leaving one
 * is always allowed, so nobody is ever trapped inside a turnstile.
 */
export function canMove(maze, x, y, dir, phase) {
  const nx = x + dir.dx, ny = y + dir.dy;
  if (nx < 0 || ny < 0 || nx >= maze.w || ny >= maze.h) return false;
  if (maze.walls[y * maze.w + x] & dir.bit) return false;
  if (maze.turnstiles.has(keyOf(nx, ny))) {
    const horizontal = dir.dx !== 0;
    if (phase === 0 && !horizontal) return false;
    if (phase === 1 && horizontal) return false;
  }
  return true;
}

/** Open neighbours of a cell in a bell phase. */
export function neighbours(maze, x, y, phase) {
  return DIRS.filter((d) => canMove(maze, x, y, d, phase))
    .map((d) => ({ x: x + d.dx, y: y + d.dy, dir: d }));
}

/** BFS distances from a cell; -1 where unreachable in this phase. */
export function bfsDistances(maze, sx, sy, phase) {
  const dist = new Int32Array(maze.w * maze.h).fill(-1);
  const queue = [[sx, sy]];
  dist[sy * maze.w + sx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    for (const n of neighbours(maze, x, y, phase)) {
      if (dist[n.y * maze.w + n.x] === -1) {
        dist[n.y * maze.w + n.x] = dist[y * maze.w + x] + 1;
        queue.push([n.x, n.y]);
      }
    }
  }
  return dist;
}

/** Shortest path (list of cells, start excluded) or null if unreachable. */
export function findPath(maze, sx, sy, tx, ty, phase) {
  if (sx === tx && sy === ty) return [];
  const prev = new Map([[keyOf(sx, sy), null]]);
  const queue = [[sx, sy]];
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    for (const n of neighbours(maze, x, y, phase)) {
      const k = keyOf(n.x, n.y);
      if (prev.has(k)) continue;
      prev.set(k, { x, y });
      if (n.x === tx && n.y === ty) {
        const path = [];
        let cur = { x: tx, y: ty };
        while (cur && !(cur.x === sx && cur.y === sy)) {
          path.unshift(cur);
          cur = prev.get(keyOf(cur.x, cur.y));
        }
        return path;
      }
      queue.push([n.x, n.y]);
    }
  }
  return null;
}

function farCells(maze, dist, count, rng, taken, minGap) {
  const cells = [];
  for (let y = 0; y < maze.h; y++) for (let x = 0; x < maze.w; x++) {
    const d = dist[y * maze.w + x];
    if (d > 4 && !taken.has(keyOf(x, y))) cells.push({ x, y, d });
  }
  cells.sort((a, b) => b.d - a.d);
  const picked = [];
  for (const c of cells) {
    if (picked.length >= count) break;
    if (picked.every((p) => Math.abs(p.x - c.x) + Math.abs(p.y - c.y) >= minGap)) {
      picked.push(c); taken.add(keyOf(c.x, c.y));
    }
  }
  // Relax the spacing if the maze was too tight to honour it.
  for (const c of cells) {
    if (picked.length >= count) break;
    if (!taken.has(keyOf(c.x, c.y))) { picked.push(c); taken.add(keyOf(c.x, c.y)); }
  }
  return picked;
}

/** True when start reaches exit + all seals in both bell phases. */
export function isSolvableBothPhases(maze) {
  for (const phase of [0, 1]) {
    const dist = bfsDistances(maze, maze.start.x, maze.start.y, phase);
    const targets = [maze.exit, ...maze.seals];
    if (targets.some((t) => dist[t.y * maze.w + t.x] < 0)) return false;
  }
  return true;
}

/**
 * Build a full level from its table row: maze, exit, seals, turnstiles,
 * vents, rift pairs and enemy spawns, all seeded and solvability-checked.
 */
export function buildLevel(level) {
  const rng = makeRng(level.seed);
  const maze = {
    w: level.w, h: level.h,
    walls: carveMaze(level.w, level.h, rng),
    start: { x: 0, y: level.h - 1 },
    exit: null, seals: [], shards: [], vents: [], rifts: [],
    turnstiles: new Set(), wardenSpawns: [], shadeSpawns: [],
    level,
  };
  const dist0 = bfsDistances(maze, maze.start.x, maze.start.y, 0);
  let far = maze.start, farD = -1;
  for (let y = 0; y < maze.h; y++) for (let x = 0; x < maze.w; x++) {
    if (dist0[y * maze.w + x] > farD) { farD = dist0[y * maze.w + x]; far = { x, y }; }
  }
  maze.exit = far;
  const taken = new Set([keyOf(maze.start.x, maze.start.y), keyOf(far.x, far.y)]);
  // Seals spread along the journey (distance bands from the start), so each
  // one is a detour decision instead of a cluster beside the exit.
  const candidates = [];
  for (let y = 0; y < maze.h; y++) for (let x = 0; x < maze.w; x++) {
    const d = dist0[y * maze.w + x];
    if (d > 6 && !taken.has(keyOf(x, y))) candidates.push({ x, y, d });
  }
  rng.shuffle(candidates);
  maze.seals = [];
  for (let i = 0; i < level.seals; i++) {
    const targetDist = farD * ((i + 1) / (level.seals + 1)) + 4;
    const sorted = [...candidates].sort((a, b) =>
      Math.abs(a.d - targetDist) - Math.abs(b.d - targetDist));
    const pick = sorted.find((c) =>
      !taken.has(keyOf(c.x, c.y)) &&
      maze.seals.every((s) => Math.abs(s.x - c.x) + Math.abs(s.y - c.y) >= 5)) || sorted[0];
    if (pick) {
      maze.seals.push({ x: pick.x, y: pick.y, taken: false });
      taken.add(keyOf(pick.x, pick.y));
    }
  }

  // Turnstiles on junction cells; keep only placements that stay solvable
  // in both phases, so the bell can inconvenience but never soft-lock.
  const junctions = [];
  for (let y = 1; y < maze.h - 1; y++) for (let x = 1; x < maze.w - 1; x++) {
    const open = DIRS.filter((d) => !(maze.walls[y * maze.w + x] & d.bit)).length;
    if (open >= 3 && !taken.has(keyOf(x, y))) junctions.push({ x, y });
  }
  rng.shuffle(junctions);
  for (const c of junctions) {
    if (maze.turnstiles.size >= level.turnstiles) break;
    maze.turnstiles.add(keyOf(c.x, c.y));
    if (!isSolvableBothPhases(maze)) maze.turnstiles.delete(keyOf(c.x, c.y));
    else taken.add(keyOf(c.x, c.y));
  }

  // Chime shards: optional score pickups tucked into dead ends, so a wrong
  // turn can still pay. Deeper zones hide more; never on the critical path.
  const deadEnds = [];
  for (let y = 0; y < maze.h; y++) for (let x = 0; x < maze.w; x++) {
    const open = DIRS.filter((d) => !(maze.walls[y * maze.w + x] & d.bit)).length;
    if (open === 1 && dist0[y * maze.w + x] > 5 && !taken.has(keyOf(x, y))) {
      deadEnds.push({ x, y });
    }
  }
  rng.shuffle(deadEnds);
  const shardGoal = 3 + level.zone;
  for (const c of deadEnds) {
    if (maze.shards.length >= shardGoal) break;
    if (maze.shards.every((s) => Math.abs(s.x - c.x) + Math.abs(s.y - c.y) >= 4)) {
      maze.shards.push({ x: c.x, y: c.y, taken: false });
      taken.add(keyOf(c.x, c.y));
    }
  }

  maze.vents = farCells(maze, dist0, level.vents, rng, taken, 4)
    .map((c, i) => ({ x: c.x, y: c.y, offset: i * 0.37 }));
  const riftCells = farCells(maze, dist0, level.rifts * 2, rng, taken, 8);
  for (let i = 0; i + 1 < riftCells.length; i += 2) {
    maze.rifts.push({ a: riftCells[i], b: riftCells[i + 1] });
  }
  maze.wardenSpawns = farCells(maze, dist0, level.wardens, rng, taken, 7);
  maze.shadeSpawns = farCells(maze, dist0, level.shades, rng, taken, 7);
  maze.par = computePar(maze);
  return maze;
}

/** Par steps/time from the greedy seal route a good player would take. */
export function computePar(maze) {
  let at = maze.start, steps = 0;
  const remaining = [...maze.seals];
  while (remaining.length) {
    let best = null, bestLen = Infinity, bestIdx = -1;
    remaining.forEach((seal, i) => {
      const path = findPath(maze, at.x, at.y, seal.x, seal.y, 0);
      if (path && path.length < bestLen) { best = seal; bestLen = path.length; bestIdx = i; }
    });
    if (!best) break;
    steps += bestLen; at = best; remaining.splice(bestIdx, 1);
  }
  const toExit = findPath(maze, at.x, at.y, maze.exit.x, maze.exit.y, 0);
  steps += toExit ? toExit.length : 0;
  return { steps, seconds: Math.round(steps * 0.55 + maze.seals.length * 4 + 6) };
}
