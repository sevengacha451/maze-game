// main.js — Threadbell's conductor: screens, the game loop, keyboard and
// mouse input, enemy turns, bell tolls, saved progress and the staged
// ?shot= states used for the entry screenshots (real renders of this code).

import { LEVELS, dailyLevel, endlessLevel } from './levels.js';
import { findPath, dirByName, keyOf } from './maze.js';
import { createRun, tryStep, rewindThread, hurtPlayer, ventBurningPlayer, spawnBurst, addFloater, runSeconds, gateIsOpen } from './state.js';
import { stepWarden, stepShade, shadeBlinkTarget, sameCell } from './enemies.js';
import { starsForRun, scoreForRun, bellState } from './scoring.js';
import { makeRng } from './rng.js';
import { drawFrame, mazeGeometry, VIEW_W, VIEW_H } from './render.js';
import { initAudio, sfx, setMuted, isMuted, startPad } from './audio.js';
import { tryBellFreeze, tickAbilities, bellClock, freezeActive } from './abilities.js';
import { applyRelic, magnetCollect, relicById } from './relics.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W; canvas.height = VIEW_H;

const store = {
  load() {
    try { return JSON.parse(localStorage.getItem('threadbell-progress')) || {}; }
    catch { return {}; }
  },
  save(data) {
    try { localStorage.setItem('threadbell-progress', JSON.stringify(data)); } catch { /* private mode */ }
  },
};

let progress = store.load();
let run = createRun(LEVELS[3]);
let ui = freshUi('menu');
let buttons = [];
let heldDir = null;
let stepCooldown = 0;
let clickPath = [];
let descentDepth = 1;
let carriedRelics = []; // relics chosen between levels, kept all run
const enemyRng = makeRng('threadbell-enemies');

function freshUi(screen) {
  const unlocked = Math.max(0, ...Object.keys(progress).map((k) => Number(k) + 1), 0);
  return {
    screen, banner: '', result: null, hasNext: false, loseReason: '',
    progress, unlocked: Math.min(17, unlocked),
    levelNames: LEVELS.map((l) => l.name),
    totalStars: Object.values(progress).reduce((sum, p) => sum + (p.stars || 0), 0),
    best: null,
  };
}

function startLevel(level) {
  const ghost = level.index >= 0 ? progress[level.index]?.thread : null;
  run = createRun(level, ghost);
  for (const id of carriedRelics) applyRelic(run, id);
  ui = freshUi('play');
  ui.best = level.index >= 0 ? progress[level.index] : null;
  ui.banner = `${level.name} — gather ${run.maze.seals.length} seal${run.maze.seals.length > 1 ? 's' : ''}, then reach the EXIT`;
  clickPath = [];
  heldDir = null;
  startPad(level.zone);
}

function finishWin() {
  const seconds = Math.round(runSeconds(run));
  const result = {
    seconds, steps: run.steps, seals: run.sealsGot, hearts: run.hearts,
    shards: run.shardsGot, shardsTotal: run.maze.shards.length,
    stars: starsForRun({ seconds, steps: run.steps }, run.maze.par),
  };
  result.score = scoreForRun(result, run.maze.par);
  ui.result = result;
  ui.screen = 'win';
  ui.hasNext = run.level.index >= 0 && run.level.index < 17 || run.level.mode === 'endless';
  sfx.win();
  spawnBurst(run, run.maze.exit.x, run.maze.exit.y, '#ffd166', 42);
  if (run.level.index >= 0) {
    const prev = progress[run.level.index];
    if (!prev || result.seconds < prev.seconds) {
      progress[run.level.index] = { ...result, thread: run.thread };
    } else if (result.stars > prev.stars) {
      progress[run.level.index] = { ...prev, stars: result.stars };
    }
    store.save(progress);
  }
}

function doAction(action) {
  initAudio(); sfx.click();
  if (action === 'campaign') startLevel(LEVELS[Math.min(ui.unlocked, 17)]);
  else if (action === 'levels') ui = freshUi('levels');
  else if (action === 'daily') startLevel(dailyLevel());
  else if (action === 'endless') { descentDepth = 1; startLevel(endlessLevel(1)); }
  else if (action === 'help') ui.screen = 'help';
  else if (action === 'menu') { ui = freshUi('menu'); }
  else if (action === 'resume') ui.screen = 'play';
  else if (action === 'restart') startLevel(run.level);
  else if (action === 'next') {
    // Between levels: choose 1 of 3 relics before the next maze.
    ui.pendingLevel = run.level.mode === 'endless'
      ? endlessLevel(descentDepth + 1) : LEVELS[run.level.index + 1];
    ui.pendingName = ui.pendingLevel.name;
    ui.screen = 'relic';
  } else if (action.startsWith('relic:')) {
    const id = action.slice(6);
    carriedRelics.push(id);
    if (ui.pendingLevel?.mode === 'endless') descentDepth++;
    startLevel(ui.pendingLevel);
    ui.banner = `${relicById(id).icon} ${relicById(id).name} carried — ${ui.banner}`;
  } else if (action.startsWith('level:')) startLevel(LEVELS[Number(action.slice(6))]);
}

function handleStepEvent(event) {
  const p = run.player;
  if (event === 'move') sfx.step();
  else if (event === 'bump') { sfx.bump(); run.shake = Math.max(run.shake, 1.6); }
  else if (event === 'shard') {
    sfx.shard(run.shardsGot);
    spawnBurst(run, p.x, p.y, '#7fe7ff', 20);
    addFloater(run, p.x, p.y, `Chime shard ${run.shardsGot}/${run.maze.shards.length} · +150`, '#7fe7ff');
  }
  else if (event === 'seal') {
    sfx.seal(run.sealsGot);
    spawnBurst(run, p.x, p.y, '#ffd166', 24);
    addFloater(run, p.x, p.y, `Seal ${run.sealsGot}/${run.maze.seals.length}`);
    ui.banner = 'Seal gathered — checkpoint set';
  } else if (event === 'gate') {
    sfx.gateOpen();
    spawnBurst(run, run.maze.exit.x, run.maze.exit.y, '#7CFC9A', 36);
    addFloater(run, p.x, p.y, 'THE GATE IS OPEN', '#7CFC9A');
    ui.banner = 'All seals gathered — the EXIT gate is open!';
  } else if (event === 'rift') {
    clickPath = []; // the old route no longer connects after a teleport
    sfx.rift();
    spawnBurst(run, p.x, p.y, '#b79cff', 26);
    addFloater(run, p.x, p.y, 'Rift!', '#c4a8ff');
  } else if (event === 'win') finishWin();
}

function playerStep(dirName) {
  handleStepEvent(tryStep(run, dirByName(dirName)));
  const pulled = magnetCollect(run);
  if (pulled > 0) {
    sfx.shard(run.shardsGot);
    spawnBurst(run, run.player.x, run.player.y, '#7fe7ff', 16);
    addFloater(run, run.player.x, run.player.y, `Magnet shard +${pulled * 150}`, '#7fe7ff');
  }
}

function tickEnemies(dt) {
  const { phase } = bellState(bellClock(run), run.level.bell);
  for (const warden of run.wardens) {
    warden.moveTimer -= dt;
    const interval = warden.alert ? 0.27 : 0.4;
    if (warden.moveTimer <= 0) {
      warden.moveTimer = interval;
      const wasAlert = warden.alert;
      stepWarden(run.maze, warden, run.player, phase, enemyRng);
      if (warden.alert && !wasAlert) sfx.alert();
    }
    warden.px += (warden.x - warden.px) * Math.min(1, dt * 9);
    warden.py += (warden.y - warden.py) * Math.min(1, dt * 9);
    if (sameCell(warden, run.player) && hurtPlayer(run, 'A warden caught you in the corridor.')) {
      sfx.hurt();
      addFloater(run, run.player.x, run.player.y, 'Caught! −1 ♥', '#ff8a9a');
      if (run.status === 'lose') { ui.screen = 'lose'; ui.loseReason = run.loseReason; sfx.lose(); }
    }
  }
  for (const shade of run.shades) {
    shade.moveTimer -= dt;
    shade.blinkTimer -= dt;
    if (shade.blinkTimer <= 0) {
      shade.blinkTimer = 9;
      const target = shadeBlinkTarget(run.maze, run.player, phase, enemyRng);
      if (target) {
        spawnBurst(run, shade.x, shade.y, '#b79cff', 14);
        shade.x = target.x; shade.y = target.y; shade.px = target.x; shade.py = target.y;
        spawnBurst(run, shade.x, shade.y, '#b79cff', 14);
      }
    } else if (shade.moveTimer <= 0) {
      shade.moveTimer = 0.46;
      stepShade(run.maze, shade, phase, enemyRng);
    }
    shade.px += (shade.x - shade.px) * Math.min(1, dt * 7);
    shade.py += (shade.y - shade.py) * Math.min(1, dt * 7);
    if (sameCell(shade, run.player) && run.invulnerable <= 0) {
      run.penalty += 5;
      run.invulnerable = 1.6;
      run.fogPulse = 1;
      run.shake = Math.max(run.shake, 5);
      sfx.shadeSteal();
      addFloater(run, run.player.x, run.player.y, 'Shade stole 5s!', '#c4a8ff');
      shade.blinkTimer = 0.1;
    }
  }
}

let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  const t = now / 1000;
  if (ui.screen === 'play' && run.status === 'play' && !shot) {
    run.elapsed += dt;
    tickAbilities(run, dt); // bell clock holds still while frozen
    run.invulnerable = Math.max(0, run.invulnerable - dt);
    run.riftCooldown = Math.max(0, run.riftCooldown - dt);
    run.fogPulse = Math.max(0, run.fogPulse - dt * 0.5);
    const bell = bellState(bellClock(run), run.level.bell);
    if (bell.phase !== run.bellPhase) {
      run.bellPhase = bell.phase;
      sfx.bellToll(); sfx.turnstile();
      clickPath = [];
      ui.banner = bell.phase === 0 ? 'Bell tolls — turnstiles open ↔' : 'Bell tolls — turnstiles open ↕';
    }
    const warnSlot = Math.floor(bellClock(run) / run.level.bell);
    if (bell.warning && run.lastBellWarn !== warnSlot) {
      run.lastBellWarn = warnSlot;
      sfx.bellWarn();
    }
    stepCooldown -= dt;
    if (stepCooldown <= 0) {
      if (clickPath.length) {
        const next = clickPath.shift();
        const dx = next.x - run.player.x, dy = next.y - run.player.y;
        const dir = dx === 1 ? 'E' : dx === -1 ? 'W' : dy === 1 ? 'S' : dy === -1 ? 'N' : null;
        if (dir) { playerStep(dir); stepCooldown = 0.15 / run.speedMul; }
        else clickPath = [];
      } else if (heldDir) {
        playerStep(heldDir);
        stepCooldown = 0.16 / run.speedMul;
      }
    }
    if (!freezeActive(run)) tickEnemies(dt); // Bell Freeze stops them all
    if (ventBurningPlayer(run) && hurtPlayer(run, 'The ember vent took your last heart.')) {
      sfx.hurt();
      addFloater(run, run.player.x, run.player.y, 'Burned! −1 ♥', '#ffb37a');
      if (run.status === 'lose') { ui.screen = 'lose'; ui.loseReason = run.loseReason; sfx.lose(); }
    }
  }
  // Smooth actor motion + particles always animate.
  run.player.px += (run.player.x - run.player.px) * Math.min(1, dt * 11);
  run.player.py += (run.player.y - run.player.py) * Math.min(1, dt * 11);
  for (const p of run.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += dt * 1.4; p.life -= dt;
  }
  run.particles = run.particles.filter((p) => p.life > 0);
  for (const f of run.floaters) f.life -= dt;
  run.floaters = run.floaters.filter((f) => f.life > 0);
  run.shake = Math.max(0, run.shake - dt * 26);
  run.hurtFlash = Math.max(0, run.hurtFlash - dt * 2.2);
  buttons = drawFrame(ctx, run, ui, t);
  requestAnimationFrame(frame);
}

const KEY_DIRS = {
  ArrowUp: 'N', KeyW: 'N', ArrowRight: 'E', KeyD: 'E',
  ArrowDown: 'S', KeyS: 'S', ArrowLeft: 'W', KeyA: 'W',
};
window.addEventListener('keydown', (event) => {
  initAudio();
  if (KEY_DIRS[event.code]) {
    event.preventDefault();
    if (ui.screen === 'play') { heldDir = KEY_DIRS[event.code]; clickPath = []; stepCooldown = Math.min(stepCooldown, 0); }
  } else if (event.code === 'Space' && ui.screen === 'play') {
    event.preventDefault();
    if (tryBellFreeze(run)) {
      sfx.bellToll(); sfx.gateOpen();
      spawnBurst(run, run.player.x, run.player.y, '#9fe8ff', 30);
      addFloater(run, run.player.x, run.player.y, '❄ BELL FROZEN', '#c9f4ff');
      ui.banner = 'Bell Freeze — wardens, shades and turnstiles stop for 3s!';
    }
  } else if (event.code === 'KeyQ' && ui.screen === 'play') {
    const removed = rewindThread(run);
    if (removed > 0) {
      sfx.rewind();
      addFloater(run, run.player.x, run.player.y, `Thread rewound +3s`, '#ffd166');
      clickPath = [];
    }
  } else if (event.code === 'KeyP' || event.code === 'Escape') {
    if (ui.screen === 'play') ui.screen = 'pause';
    else if (ui.screen === 'pause') ui.screen = 'play';
  } else if (event.code === 'KeyR' && (ui.screen === 'play' || ui.screen === 'win' || ui.screen === 'lose')) {
    startLevel(run.level);
  } else if (event.code === 'KeyM') {
    ui.banner = setMuted(!isMuted()) ? 'Sound off' : 'Sound on';
  } else if (event.code === 'Enter' && ui.screen === 'menu') doAction('campaign');
});
window.addEventListener('keyup', (event) => {
  if (KEY_DIRS[event.code] === heldDir) heldDir = null;
});

canvas.addEventListener('pointerdown', (event) => {
  initAudio();
  const rect = canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) * (VIEW_W / rect.width);
  const y = (event.clientY - rect.top) * (VIEW_H / rect.height);
  const hit = buttons.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  if (hit) { doAction(hit.action); return; }
  if (ui.screen !== 'play') return;
  const g = mazeGeometry(run.maze, run.player.px, run.player.py);
  const cellX = Math.floor((x - g.ox) / g.cell);
  const cellY = Math.floor((y - g.oy) / g.cell);
  if (cellX < 0 || cellY < 0 || cellX >= run.maze.w || cellY >= run.maze.h) return;
  const { phase } = bellState(bellClock(run), run.level.bell);
  const path = findPath(run.maze, run.player.x, run.player.y, cellX, cellY, phase);
  if (path) { clickPath = path; heldDir = null; sfx.click(); }
});

/** Walk the greedy seal route in phase 0 to stage a screenshot state. */
function stageWalk(fraction, shardCap = 22) {
  run.elapsed = 0; run.bellTime = 0;
  // Measure the full route length first (for the fraction), then walk it
  // step by step, recomputing after any rift teleport.
  const targets = [];
  let at = { ...run.player };
  const remaining = run.maze.seals.filter((s) => !s.taken).map((s) => ({ ...s }));
  let routeLength = 0;
  while (remaining.length) {
    let best = null, bestPath = null, bestIdx = -1;
    remaining.forEach((seal, i) => {
      const path = findPath(run.maze, at.x, at.y, seal.x, seal.y, 0);
      if (path && (!bestPath || path.length < bestPath.length)) { best = seal; bestPath = path; bestIdx = i; }
    });
    if (!bestPath) break;
    routeLength += bestPath.length;
    targets.push(best);
    at = best; remaining.splice(bestIdx, 1);
  }
  const toExit = findPath(run.maze, at.x, at.y, run.maze.exit.x, run.maze.exit.y, 0);
  routeLength += toExit ? toExit.length : 0;
  targets.push(run.maze.exit);
  const steps = Math.floor(routeLength * fraction);
  let taken = 0;
  for (const target of targets) {
    while (taken < steps && run.status === 'play' &&
           !(run.player.x === target.x && run.player.y === target.y)) {
      const path = findPath(run.maze, run.player.x, run.player.y, target.x, target.y, 0);
      if (!path || !path.length) break;
      const next = path[0];
      const dx = next.x - run.player.x, dy = next.y - run.player.y;
      const dir = dx === 1 ? 'E' : dx === -1 ? 'W' : dy === 1 ? 'S' : 'N';
      tryStep(run, dirByName(dir));
      taken++;
    }
    if (taken >= steps || run.status !== 'play') break;
  }
  // Detour to the nearest chime shard so staged shots show the optional
  // dead-end hunt (and the thread doubling back) as real walked state.
  if (run.status === 'play' && run.shardsGot === 0) {
    let best = null, bestPath = null;
    for (const shard of run.maze.shards) {
      if (shard.taken) continue;
      const path = findPath(run.maze, run.player.x, run.player.y, shard.x, shard.y, 0);
      if (path && (!bestPath || path.length < bestPath.length)) { best = shard; bestPath = path; }
    }
    if (bestPath && bestPath.length <= shardCap) {
      for (const next of bestPath) {
        const dx = next.x - run.player.x, dy = next.y - run.player.y;
        tryStep(run, dirByName(dx === 1 ? 'E' : dx === -1 ? 'W' : dy === 1 ? 'S' : 'N'));
        if (run.status !== 'play') break;
      }
      // Walk back out of the dead end toward the exit a few cells.
      const back = findPath(run.maze, run.player.x, run.player.y, run.maze.exit.x, run.maze.exit.y, 0);
      if (back) {
        for (const next of back.slice(0, Math.min(10, back.length))) {
          const dx = next.x - run.player.x, dy = next.y - run.player.y;
          tryStep(run, dirByName(dx === 1 ? 'E' : dx === -1 ? 'W' : dy === 1 ? 'S' : 'N'));
          if (run.status !== 'play') break;
        }
      }
    }
  }
  run.player.px = run.player.x; run.player.py = run.player.y;
  for (const w of run.wardens) { w.px = w.x; w.py = w.y; }
  for (const s of run.shades) { s.px = s.x; s.py = s.y; }
}

// Staged screenshot states (?shot=play|menu|deep|win): real game states
// reached by walking the actual route, used for the entry screenshots.
const shot = new URLSearchParams(location.search).get('shot');
if (shot === 'play') {
  startLevel(LEVELS[8]); // Ashen Crossroads: vents, wardens, turnstiles
  stageWalk(0.84); // far enough to gather every seal and near the exit
  run.elapsed = Math.round(run.steps * 0.62);
  run.bellTime = run.elapsed;
  run.bellPhase = bellState(run.bellTime, run.level.bell).phase;
  carriedRelics = ['boots'];
  applyRelic(run, 'boots');
  run.freezeLeft = 2.4; run.freezeCooldown = 12; // cover shows the freeze
  ui.banner = gateIsOpen(run)
    ? 'Ashen Crossroads — all seals gathered, the EXIT gate is open!'
    : 'Ashen Crossroads — gather the seals, mind the turnstiles';
} else if (shot === 'deep') {
  startLevel(LEVELS[14]); // Twin Rifts: shades and rifts
  stageWalk(0.78);
  run.elapsed = Math.round(run.steps * 0.58);
  run.bellTime = run.elapsed;
  run.bellPhase = bellState(run.bellTime, run.level.bell).phase;
  ui.banner = 'Twin Rifts — mind the shades, use the rifts';
  ui.pendingLevel = LEVELS[15];
  ui.pendingName = LEVELS[15].name;
  ui.screen = 'relic'; // deep shot: the 1-of-3 relic choice over Violet Deep
} else if (shot === 'win') {
  startLevel(LEVELS[5]); // Cloister Heart, walked to completion
  stageWalk(0.9, 8); // short shard detour first, then the final leg
  stageWalk(1, 0);
  run.elapsed = Math.max(20, run.maze.par.seconds - 9);
  run.bellTime = run.elapsed;
  finishWin();
} else if (shot === 'menu') {
  startLevel(LEVELS[3]);
  stageWalk(0.4);
  run.elapsed = 26;
  ui = freshUi('menu');
  progress = { 0: { stars: 3 }, 1: { stars: 3 }, 2: { stars: 2 }, 3: { stars: 2 }, 4: { stars: 1 } };
  ui = freshUi('menu');
} else {
  startLevel(LEVELS[3]);
  stageWalk(0.25);
  run.elapsed = 12;
  ui = freshUi('menu');
}

window.__threadbell = {
  get state() {
    return {
      screen: ui.screen, status: run.status, level: run.level.name,
      player: { x: run.player.x, y: run.player.y },
      steps: run.steps, seals: run.sealsGot, shards: run.shardsGot, hearts: run.hearts,
      explored: run.explored.size, gateOpen: gateIsOpen(run),
      freezeLeft: run.freezeLeft, relics: run.relics,
      thread: run.thread.length,
    };
  },
  startLevel: (i) => startLevel(LEVELS[i]),
  step: (dir) => playerStep(dir),
};

requestAnimationFrame(frame);
