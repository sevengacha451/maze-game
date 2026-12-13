// logic.test.mjs — Threadbell rules under Node: generation solvability in
// both bell phases, movement/collision, seals and gate, thread rewind,
// enemy AI, vents, scoring boundaries, daily/endless level shapes.
// Run: node tests/logic.test.mjs
import assert from 'node:assert/strict';
import { LEVELS, ZONES, dailyLevel, endlessLevel } from '../game/src/levels.js';
import { buildLevel, canMove, findPath, bfsDistances, isSolvableBothPhases, dirByName, DIRS } from '../game/src/maze.js';
import { createRun, tryStep, rewindThread, gateIsOpen, hurtPlayer, ventBurningPlayer, revealAround } from '../game/src/state.js';
import { stepWarden, stepShade, shadeBlinkTarget, makeWarden } from '../game/src/enemies.js';
import { starsForRun, scoreForRun, formatTime, ventIsHot, bellState } from '../game/src/scoring.js';
import { makeRng, hashSeed } from '../game/src/rng.js';
import { tryBellFreeze, tickAbilities, freezeActive, freezeReady, bellClock } from '../game/src/abilities.js';
import { RELICS, applyRelic, magnetCollect } from '../game/src/relics.js';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`ok ${passed} - ${name}`); };

check('campaign has 18 levels in 3 zones with growing mazes', () => {
  assert.equal(LEVELS.length, 18);
  assert.equal(ZONES.length, 3);
  assert.ok(LEVELS[17].w > LEVELS[0].w && LEVELS[17].h > LEVELS[0].h);
  assert.ok(LEVELS.every((l) => l.bell >= 4 && l.seals >= 1));
});

check('every campaign level is solvable in both bell phases', () => {
  for (const level of LEVELS) {
    const maze = buildLevel(level);
    assert.ok(isSolvableBothPhases(maze), level.name);
    assert.equal(maze.seals.length, level.seals, level.name);
    assert.equal(maze.wardens ?? maze.wardenSpawns.length, level.wardens);
    assert.equal(maze.shadeSpawns.length, level.shades);
    assert.equal(maze.vents.length, level.vents);
    assert.equal(maze.rifts.length, level.rifts);
    assert.ok(maze.turnstiles.size >= 1, `${level.name} has turnstiles`);
    assert.ok(maze.par.steps > 10 && maze.par.seconds > 10);
  }
});

check('generation is deterministic per seed', () => {
  const a = buildLevel(LEVELS[8]);
  const b = buildLevel(LEVELS[8]);
  assert.deepEqual([...a.walls], [...b.walls]);
  assert.deepEqual(a.exit, b.exit);
  assert.deepEqual(a.seals, b.seals);
});

check('walls block movement; open passages allow it', () => {
  const run = createRun(LEVELS[0]);
  const { maze, player } = run;
  for (const dir of DIRS) {
    const walled = (maze.walls[player.y * maze.w + player.x] & dir.bit) !== 0;
    assert.equal(canMove(maze, player.x, player.y, dir, 0), !walled || false, dir.name);
  }
});

check('turnstile entry follows the bell axis', () => {
  const maze = buildLevel(LEVELS[5]);
  assert.ok(maze.turnstiles.size > 0);
  for (const k of maze.turnstiles) {
    const [x, y] = k.split(',').map(Number);
    // From the west heading east: allowed in phase 0 if no wall.
    const fromWest = canMove(maze, x - 1, y, dirByName('E'), 0);
    const fromWestPhase1 = canMove(maze, x - 1, y, dirByName('E'), 1);
    assert.equal(fromWestPhase1, false);
    const fromNorthPhase0 = canMove(maze, x, y - 1, dirByName('S'), 0);
    assert.equal(fromNorthPhase0, false);
    assert.equal(typeof fromWest, 'boolean');
  }
});

function walkRoute(run) {
  // Greedy seal route then exit, phase 0 (elapsed pinned to 0).
  run.elapsed = 0;
  const events = [];
  const remaining = [...run.maze.seals];
  let guard = 0;
  while ((remaining.length || !gateIsOpen(run) || run.status === 'play') && guard++ < 4000) {
    const target = remaining.length
      ? remaining.sort((a, b) =>
          (findPath(run.maze, run.player.x, run.player.y, a.x, a.y, 0)?.length ?? 1e9) -
          (findPath(run.maze, run.player.x, run.player.y, b.x, b.y, 0)?.length ?? 1e9))[0]
      : run.maze.exit;
    const path = findPath(run.maze, run.player.x, run.player.y, target.x, target.y, 0);
    assert.ok(path && path.length, 'route exists');
    // Step one cell, then recompute: a rift teleport invalidates the route.
    const next = path[0];
    const dx = next.x - run.player.x, dy = next.y - run.player.y;
    const dir = dx === 1 ? 'E' : dx === -1 ? 'W' : dy === 1 ? 'S' : 'N';
    events.push(tryStep(run, dirByName(dir)));
    if (run.status === 'win') return events;
    const idx = remaining.findIndex((s) => s.taken);
    if (idx >= 0) remaining.splice(idx, 1);
    if (!remaining.length && run.player.x === run.maze.exit.x && run.player.y === run.maze.exit.y) break;
  }
  return events;
}

check('walking the seal route opens the gate and wins', () => {
  for (const i of [0, 5, 8, 14, 17]) {
    const run = createRun(LEVELS[i]);
    const events = walkRoute(run);
    assert.equal(run.status, 'win', LEVELS[i].name);
    assert.ok(events.includes('gate'), LEVELS[i].name);
    // Rifts may shortcut or detour the greedy route; par is the plain route.
    assert.ok(run.steps > 0 && run.steps <= run.maze.par.steps * 1.3, `${run.steps} vs par ${run.maze.par.steps}`);
    assert.equal(run.sealsGot, run.maze.seals.length);
  }
});

check('exit stays shut before seals are gathered', () => {
  const run = createRun(LEVELS[2]);
  run.elapsed = 0;
  const path = findPath(run.maze, run.player.x, run.player.y, run.maze.exit.x, run.maze.exit.y, 0);
  for (const next of path) {
    const dx = next.x - run.player.x, dy = next.y - run.player.y;
    tryStep(run, dirByName(dx === 1 ? 'E' : dx === -1 ? 'W' : dy === 1 ? 'S' : 'N'));
  }
  assert.equal(run.status, 'play');
  assert.equal(gateIsOpen(run), false);
});

check('thread records the route and rewind cuts it with a penalty', () => {
  const run = createRun(LEVELS[5]);
  run.elapsed = 0;
  const seal = run.maze.seals[0];
  const path = findPath(run.maze, run.player.x, run.player.y, seal.x, seal.y, 0);
  for (const next of path.slice(0, 14)) {
    const dx = next.x - run.player.x, dy = next.y - run.player.y;
    tryStep(run, dirByName(dx === 1 ? 'E' : dx === -1 ? 'W' : dy === 1 ? 'S' : 'N'));
  }
  const before = run.thread.length;
  const removed = rewindThread(run);
  assert.ok(removed > 0 && run.thread.length < before);
  assert.equal(run.penalty, 3);
  assert.equal(run.player.x, run.thread[run.thread.length - 1].x);
});

check('fog reveal fills the explored map around the player', () => {
  const run = createRun(LEVELS[0]);
  const start = run.explored.size;
  revealAround(run, 6, 4, 3);
  assert.ok(run.explored.size > start);
});

check('warden chases by BFS gradient when the player is near', () => {
  const maze = buildLevel(LEVELS[8]);
  const player = { x: maze.start.x, y: maze.start.y };
  const dist = bfsDistances(maze, player.x, player.y, 0);
  // Place the warden 4 steps away along the distance field.
  let spawn = null;
  for (let y = 0; y < maze.h && !spawn; y++) for (let x = 0; x < maze.w; x++) {
    if (dist[y * maze.w + x] === 4) { spawn = { x, y }; break; }
  }
  const warden = makeWarden(spawn, 0);
  const rng = makeRng(7);
  let steps = 0;
  while (!(warden.x === player.x && warden.y === player.y) && steps < 10) {
    stepWarden(maze, warden, player, 0, rng);
    steps++;
  }
  assert.equal(steps, 4);
  assert.equal(warden.alert, true);
});

check('shade drifts legally and blinks near the player', () => {
  const run = createRun(LEVELS[14]);
  const rng = makeRng(11);
  const shade = run.shades[0];
  for (let i = 0; i < 60; i++) {
    const before = { x: shade.x, y: shade.y };
    stepShade(run.maze, shade, i % 2, rng);
    assert.ok(Math.abs(shade.x - before.x) + Math.abs(shade.y - before.y) <= 1);
  }
  const target = shadeBlinkTarget(run.maze, run.player, 0, rng);
  assert.ok(target);
  const d = bfsDistances(run.maze, run.player.x, run.player.y, 0)[target.y * run.maze.w + target.x];
  assert.ok(d >= 3 && d <= 5);
});

check('vents burn on their cycle; hurt costs a heart and respawns', () => {
  const run = createRun(LEVELS[8]);
  const vent = run.maze.vents[0];
  run.player.x = vent.x; run.player.y = vent.y;
  let sawHot = false, sawCold = false;
  for (let t = 0; t < 7; t += 0.2) {
    run.elapsed = t;
    if (ventBurningPlayer(run)) sawHot = true; else sawCold = true;
  }
  assert.ok(sawHot && sawCold);
  assert.equal(ventIsHot({ offset: 0 }, 0.5), true);
  assert.equal(ventIsHot({ offset: 0 }, 2.0), false);
  const hearts = run.hearts;
  assert.equal(hurtPlayer(run, 'test'), true);
  assert.equal(run.hearts, hearts - 1);
  assert.equal(run.player.x, run.checkpoint.x);
});

check('losing the last heart ends the run', () => {
  const run = createRun(LEVELS[0]);
  run.hearts = 1;
  hurtPlayer(run, 'test');
  assert.equal(run.status, 'lose');
});

check('scoring: stars, score and time format boundaries', () => {
  const par = { steps: 40, seconds: 60 };
  assert.equal(starsForRun({ steps: 40, seconds: 60 }, par), 3);
  assert.equal(starsForRun({ steps: 90, seconds: 55 }, par), 2);
  assert.equal(starsForRun({ steps: 45, seconds: 90 }, par), 2);
  assert.equal(starsForRun({ steps: 90, seconds: 90 }, par), 1);
  assert.ok(scoreForRun({ steps: 40, seconds: 50, seals: 2, hearts: 3 }, par) >
            scoreForRun({ steps: 80, seconds: 90, seals: 2, hearts: 1 }, par));
  assert.equal(formatTime(65), '1:05');
  assert.equal(formatTime(0), '0:00');
});

check('bell phase flips on schedule with a warning window', () => {
  assert.equal(bellState(0, 6).phase, 0);
  assert.equal(bellState(6, 6).phase, 1);
  assert.equal(bellState(12, 6).phase, 0);
  assert.equal(bellState(5.5, 6).warning, true);
  assert.equal(bellState(2, 6).warning, false);
});

check('daily and endless levels are shaped and solvable', () => {
  const daily = dailyLevel(new Date(2026, 11, 12));
  assert.ok(isSolvableBothPhases(buildLevel(daily)));
  for (const depth of [1, 3, 6, 12]) {
    const level = endlessLevel(depth);
    assert.ok(isSolvableBothPhases(buildLevel(level)), `depth ${depth}`);
  }
  assert.ok(endlessLevel(10).w > endlessLevel(1).w);
  assert.ok(endlessLevel(10).bell < endlessLevel(1).bell);
});

check('rng is seeded and stable', () => {
  const a = makeRng('threadbell');
  const b = makeRng('threadbell');
  assert.deepEqual([a.next(), a.next(), a.int(100)], [b.next(), b.next(), b.int(100)]);
  assert.notEqual(hashSeed('a'), hashSeed('b'));
});

check('chime shards hide in dead ends, more in deeper zones', () => {
  for (const level of LEVELS) {
    const maze = buildLevel(level);
    assert.equal(maze.shards.length, 3 + level.zone, level.name);
    const occupied = new Set([
      `${maze.start.x},${maze.start.y}`, `${maze.exit.x},${maze.exit.y}`,
      ...maze.seals.map((s) => `${s.x},${s.y}`),
    ]);
    for (const shard of maze.shards) {
      const open = DIRS.filter((d) => !(maze.walls[shard.y * maze.w + shard.x] & d.bit)).length;
      assert.equal(open, 1, `${level.name} shard at ${shard.x},${shard.y} is a dead end`);
      assert.ok(!occupied.has(`${shard.x},${shard.y}`), 'shard never overlaps start/exit/seal');
      assert.equal(shard.taken, false);
    }
  }
  assert.ok(isSolvableBothPhases(buildLevel(dailyLevel(new Date(2026, 11, 13)))));
  assert.ok(buildLevel(endlessLevel(6)).shards.length >= 3);
});

check('stepping on a chime shard collects it once', () => {
  const run = createRun(LEVELS[8]);
  const shard = run.maze.shards[0];
  // Walk the real route to the shard in phase 0.
  const path = findPath(run.maze, run.player.x, run.player.y, shard.x, shard.y, 0);
  assert.ok(path && path.length > 0);
  let event = '';
  for (const next of path) {
    const dx = next.x - run.player.x, dy = next.y - run.player.y;
    event = tryStep(run, dirByName(dx === 1 ? 'E' : dx === -1 ? 'W' : dy === 1 ? 'S' : 'N'));
  }
  assert.equal(event, 'shard');
  assert.equal(run.shardsGot, 1);
  assert.equal(shard.taken, true);
});

check('shards add score without changing stars', () => {
  const par = { seconds: 100, steps: 120 };
  const base = { seconds: 90, steps: 110, seals: 3, hearts: 3, shards: 0 };
  assert.equal(scoreForRun({ ...base, shards: 4 }, par) - scoreForRun(base, par), 600);
  assert.equal(scoreForRun({ ...base, shards: undefined }, par), scoreForRun(base, par));
});

console.log(`\n${passed} tests passed`);

check('bell freeze stops the bell clock for 3s, then cools down', () => {
  const run = createRun(LEVELS[8]);
  assert.ok(freezeReady(run));
  assert.ok(tryBellFreeze(run));
  assert.ok(freezeActive(run));
  assert.ok(!tryBellFreeze(run), 'no re-freeze while active');
  const bellAt = bellClock(run);
  tickAbilities(run, 2);
  assert.equal(bellClock(run), bellAt, 'turnstile clock held still');
  tickAbilities(run, 1.5);
  assert.ok(!freezeActive(run));
  assert.ok(bellClock(run) > bellAt, 'bell resumes after 3s');
  assert.ok(!freezeReady(run), 'cooldown still charging');
  tickAbilities(run, 12);
  assert.ok(freezeReady(run));
});

check('relics: heart, boots and chime magnet apply and stack', () => {
  assert.equal(RELICS.length, 3);
  const run = createRun(LEVELS[8]);
  assert.ok(applyRelic(run, 'heart'));
  assert.equal(run.hearts, 4);
  assert.equal(run.maxHearts, 4);
  assert.ok(applyRelic(run, 'boots'));
  assert.ok(run.speedMul > 1.2);
  assert.ok(!applyRelic(run, 'nope'));
  assert.equal(magnetCollect(run), 0, 'no magnet, no pull');
  assert.ok(applyRelic(run, 'magnet'));
  const shard = run.maze.shards[0];
  run.player.x = shard.x; run.player.y = shard.y + 2;
  const before = run.shardsGot;
  assert.ok(magnetCollect(run) >= 1, 'shard within 2 cells flies in');
  assert.ok(run.shardsGot > before && shard.taken);
});
