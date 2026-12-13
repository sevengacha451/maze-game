// state.js — one run of Threadbell: the player, the golden thread, explored
// fog, seals, hearts and the clock. Movement and rewind rules live here so
// the tests can drive a run without a browser.

import { buildLevel, canMove, keyOf } from './maze.js';
import { makeWarden, makeShade } from './enemies.js';
import { bellState, ventIsHot } from './scoring.js';
import { bellClock } from './abilities.js';

export function createRun(level, ghostThread = null) {
  const maze = buildLevel(level);
  const run = {
    level, maze,
    player: { x: maze.start.x, y: maze.start.y, px: maze.start.x, py: maze.start.y, dir: 'E' },
    thread: [{ ...maze.start }],
    ghost: ghostThread,
    explored: new Set(),
    sealsGot: 0, shardsGot: 0, hearts: 3, maxHearts: 3, steps: 0, elapsed: 0, penalty: 0,
    bellTime: 0, freezeLeft: 0, freezeCooldown: 0,
    speedMul: 1, shardMagnet: 0, relics: [],
    status: 'play', checkpoint: { ...maze.start },
    wardens: maze.wardenSpawns.map((s, i) => makeWarden(s, i)),
    shades: maze.shadeSpawns.map((s, i) => makeShade(s, i)),
    particles: [], floaters: [], shake: 0, hurtFlash: 0, fogPulse: 0,
    gateOpenAnnounced: false, riftCooldown: 0, invulnerable: 0,
    bellPhase: 0, lastBellWarn: -1,
  };
  revealAround(run, maze.start.x, maze.start.y, 3);
  return run;
}

/** Fog reveal: cells within radius become explored (minimap fills). */
export function revealAround(run, cx, cy, radius) {
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if (x < 0 || y < 0 || x >= run.maze.w || y >= run.maze.h) continue;
      if (Math.abs(x - cx) + Math.abs(y - cy) <= radius + 1) {
        run.explored.add(keyOf(x, y));
      }
    }
  }
}

export const gateIsOpen = (run) => run.sealsGot >= run.maze.seals.length;
export const runSeconds = (run) => run.elapsed + run.penalty;

/**
 * Try to step the player one cell. Returns an event string the caller turns
 * into sound/particles: 'move' | 'bump' | 'seal' | 'shard' | 'gate' | 'win' | 'rift'.
 */
export function tryStep(run, dir) {
  if (run.status !== 'play') return 'bump';
  const { phase } = bellState(bellClock(run), run.level.bell);
  const p = run.player;
  p.dir = dir.name;
  if (!canMove(run.maze, p.x, p.y, dir, phase)) return 'bump';
  p.x += dir.dx; p.y += dir.dy;
  run.steps++;
  run.thread.push({ x: p.x, y: p.y });
  revealAround(run, p.x, p.y, 3);

  const seal = run.maze.seals.find((s) => !s.taken && s.x === p.x && s.y === p.y);
  if (seal) {
    seal.taken = true;
    run.sealsGot++;
    run.checkpoint = { x: p.x, y: p.y };
    return gateIsOpen(run) ? 'gate' : 'seal';
  }
  const shard = run.maze.shards.find((s) => !s.taken && s.x === p.x && s.y === p.y);
  if (shard) {
    shard.taken = true;
    run.shardsGot++;
    return 'shard';
  }
  if (p.x === run.maze.exit.x && p.y === run.maze.exit.y && gateIsOpen(run)) {
    run.status = 'win';
    return 'win';
  }
  if (run.riftCooldown <= 0) {
    for (const rift of run.maze.rifts) {
      const other = (rift.a.x === p.x && rift.a.y === p.y) ? rift.b
        : (rift.b.x === p.x && rift.b.y === p.y) ? rift.a : null;
      if (other) {
        p.x = other.x; p.y = other.y; p.px = other.x; p.py = other.y;
        run.thread.push({ x: p.x, y: p.y });
        run.riftCooldown = 1.2;
        revealAround(run, p.x, p.y, 3);
        return 'rift';
      }
    }
  }
  return 'move';
}

/**
 * Rewind the golden thread to the last junction or checkpoint. Costs a
 * 3-second penalty: a wrong turn is recoverable, never free.
 */
export function rewindThread(run) {
  if (run.status !== 'play' || run.thread.length < 2) return 0;
  let cut = 1;
  for (let i = run.thread.length - 2; i >= 1; i--) {
    const c = run.thread[i];
    const open = run.maze.walls[c.y * run.maze.w + c.x];
    const degree = [1, 2, 4, 8].filter((bit) => !(open & bit)).length;
    if (degree >= 3 || (c.x === run.checkpoint.x && c.y === run.checkpoint.y)) {
      cut = i; break;
    }
  }
  const removed = run.thread.length - 1 - cut;
  if (removed <= 0) return 0;
  run.thread.length = cut + 1;
  const at = run.thread[cut];
  run.player.x = at.x; run.player.y = at.y;
  run.penalty += 3;
  revealAround(run, at.x, at.y, 3);
  return removed;
}

/** Standing on a hot vent burns a heart (checked by the main loop). */
export function ventBurningPlayer(run) {
  return run.maze.vents.some((v) =>
    v.x === run.player.x && v.y === run.player.y && ventIsHot(v, run.elapsed));
}

/** Lose a heart and fall back to the checkpoint; 0 hearts ends the run. */
export function hurtPlayer(run, reason) {
  if (run.invulnerable > 0 || run.status !== 'play') return false;
  run.hearts--;
  run.hurtFlash = 1;
  run.shake = Math.max(run.shake, 8);
  run.invulnerable = 1.6;
  run.penalty += 5;
  if (run.hearts <= 0) { run.status = 'lose'; run.loseReason = reason; return true; }
  run.player.x = run.checkpoint.x; run.player.y = run.checkpoint.y;
  run.player.px = run.checkpoint.x; run.player.py = run.checkpoint.y;
  run.thread.push({ ...run.checkpoint });
  revealAround(run, run.checkpoint.x, run.checkpoint.y, 3);
  return true;
}

export function spawnBurst(run, x, y, color, count = 18) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const sp = 0.6 + Math.random() * 1.6;
    run.particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.4,
      life: 0.7 + Math.random() * 0.5, maxLife: 1.2, color,
      size: 2 + Math.random() * 3,
    });
  }
}

export function addFloater(run, x, y, text, color = '#ffd166') {
  run.floaters.push({ x, y, text, color, life: 1.4 });
}
