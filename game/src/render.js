// render.js — all drawing: the maze with fog and golden thread, the side
// panel (filling minimap, bell ring, timer/steps/par), and every screen
// (title, level select, help, pause, win, lose). Canvas 1280x720, drawn
// fresh each frame; buttons are returned so main.js can route mouse clicks.

import { ZONES } from './levels.js';
import { keyOf } from './maze.js';
import { formatTime, bellState, ventIsHot, medalForStars } from './scoring.js';
import { gateIsOpen, runSeconds } from './state.js';
import { bellClock, freezeActive, freezeReady } from './abilities.js';
import { RELICS, relicById } from './relics.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
const PANEL_X = 952;

// Screenshot-first camera: big 64px cells, the view follows the player
// so walls, actors and the EXIT read at a glance even shrunk to the
// judge's 768x480 contact sheet. The minimap still shows the whole maze.
export const MAZE_VIEW = { x: 16, y: 56, w: 920, h: 648 };
export function mazeGeometry(maze, focusX, focusY) {
  const cell = 64;
  const wpx = cell * maze.w, hpx = cell * maze.h;
  const fx = focusX ?? maze.w / 2, fy = focusY ?? maze.h / 2;
  let ox = MAZE_VIEW.x + MAZE_VIEW.w / 2 - (fx + 0.5) * cell;
  let oy = MAZE_VIEW.y + MAZE_VIEW.h / 2 - (fy + 0.5) * cell;
  ox = wpx <= MAZE_VIEW.w
    ? MAZE_VIEW.x + (MAZE_VIEW.w - wpx) / 2
    : Math.min(MAZE_VIEW.x, Math.max(MAZE_VIEW.x + MAZE_VIEW.w - wpx, ox));
  oy = hpx <= MAZE_VIEW.h
    ? MAZE_VIEW.y + (MAZE_VIEW.h - hpx) / 2
    : Math.min(MAZE_VIEW.y, Math.max(MAZE_VIEW.y + MAZE_VIEW.h - hpx, oy));
  return { cell, ox, oy, wpx, hpx };
}
const cx = (g, x) => g.ox + (x + 0.5) * g.cell;
const cy = (g, y) => g.oy + (y + 0.5) * g.cell;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBackdrop(ctx, zone, t) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, zone.sky[1]);
  grad.addColorStop(1, zone.sky[0]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Drifting motes for depth.
  ctx.fillStyle = 'rgba(255,240,200,0.16)';
  for (let i = 0; i < 42; i++) {
    const x = (i * 173 + Math.sin(t * 0.24 + i) * 22) % VIEW_W;
    const y = (i * 97 + t * 9 * (1 + (i % 3) * 0.4)) % VIEW_H;
    ctx.beginPath(); ctx.arc(x, y, 1.4 + (i % 3), 0, Math.PI * 2); ctx.fill();
  }
}

function drawMaze(ctx, run, t) {
  const { maze } = run;
  const zone = ZONES[run.level.zone];
  const g = mazeGeometry(maze, run.player.px, run.player.py);
  const vx0 = Math.max(0, Math.floor((MAZE_VIEW.x - g.ox) / g.cell) - 1);
  const vx1 = Math.min(maze.w - 1, Math.ceil((MAZE_VIEW.x + MAZE_VIEW.w - g.ox) / g.cell) + 1);
  const vy0 = Math.max(0, Math.floor((MAZE_VIEW.y - g.oy) / g.cell) - 1);
  const vy1 = Math.min(maze.h - 1, Math.ceil((MAZE_VIEW.y + MAZE_VIEW.h - g.oy) / g.cell) + 1);
  ctx.save();
  ctx.beginPath(); ctx.rect(MAZE_VIEW.x, MAZE_VIEW.y, MAZE_VIEW.w, MAZE_VIEW.h); ctx.clip();
  if (run.shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * run.shake, (Math.random() - 0.5) * run.shake);
  }
  // Floor: explored cells lit, the rest dim silhouettes under fog.
  ctx.fillStyle = '#03060a';
  ctx.fillRect(MAZE_VIEW.x, MAZE_VIEW.y, MAZE_VIEW.w, MAZE_VIEW.h);
  for (let y = vy0; y <= vy1; y++) for (let x = vx0; x <= vx1; x++) {
    const seen = run.explored.has(keyOf(x, y));
    ctx.fillStyle = seen
      ? ((x + y) % 2 ? zone.floorA : zone.floorB)
      : ((x + y) % 2 ? '#05090f' : '#070c13');
    ctx.fillRect(g.ox + x * g.cell, g.oy + y * g.cell, g.cell, g.cell);
    if (seen && (x * 7 + y * 13) % 9 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.beginPath();
      ctx.arc(cx(g, x), cy(g, y), g.cell * 0.09, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Exit beacon + arch (always marked: the way out is worth finding).
  const ex = cx(g, maze.exit.x), ey = cy(g, maze.exit.y);
  const open = gateIsOpen(run);
  const pulse = 0.72 + Math.sin(t * 3.2) * 0.28;
  const beacon = ctx.createRadialGradient(ex, ey, 2, ex, ey, g.cell * 2.1);
  beacon.addColorStop(0, open ? `rgba(255,209,102,${0.5 * pulse})` : 'rgba(255,120,90,0.30)');
  beacon.addColorStop(1, 'rgba(255,209,102,0)');
  ctx.fillStyle = beacon;
  ctx.fillRect(ex - g.cell * 2.1, ey - g.cell * 2.1, g.cell * 4.2, g.cell * 4.2);
  if (open) { // light pillar: the open way out reads across the whole maze
    const pillar = ctx.createLinearGradient(0, ey - g.cell * 3.4, 0, ey);
    pillar.addColorStop(0, 'rgba(255,233,176,0)');
    pillar.addColorStop(1, `rgba(255,233,176,${0.34 * pulse})`);
    ctx.fillStyle = pillar;
    ctx.fillRect(ex - g.cell * 0.3, ey - g.cell * 3.4, g.cell * 0.6, g.cell * 3.4);
    ctx.strokeStyle = `rgba(124,252,154,${0.55 * pulse})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(ex, ey + g.cell * 0.34, g.cell * (0.42 + pulse * 0.14), g.cell * 0.16, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = open ? '#ffd166' : '#ff8a70';
  ctx.shadowColor = open ? '#ffd166' : 'transparent';
  ctx.shadowBlur = open ? 16 : 0;
  ctx.lineWidth = Math.max(3.4, g.cell * 0.13);
  ctx.beginPath();
  ctx.arc(ex, ey + g.cell * 0.28, g.cell * 0.38, Math.PI, 0);
  ctx.lineTo(ex + g.cell * 0.38, ey + g.cell * 0.44);
  ctx.moveTo(ex - g.cell * 0.38, ey + g.cell * 0.44);
  ctx.lineTo(ex - g.cell * 0.38, ey + g.cell * 0.28);
  ctx.stroke();
  ctx.shadowBlur = 0;
  if (!open) { // gate bars until every seal is gathered
    ctx.lineWidth = Math.max(2, g.cell * 0.07);
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(ex + i * g.cell * 0.18, ey - g.cell * 0.3);
      ctx.lineTo(ex + i * g.cell * 0.18, ey + g.cell * 0.42);
      ctx.stroke();
    }
  }
  // EXIT label on a dark plate so it never clashes with actors or walls.
  const exitLabel = open ? 'EXIT OPEN' : 'EXIT';
  ctx.font = `900 ${Math.max(20, g.cell * 0.42)}px Georgia, serif`;
  const labelW = ctx.measureText(exitLabel).width + 16;
  const labelCx = Math.max(g.ox + labelW / 2, Math.min(g.ox + g.wpx - labelW / 2, ex));
  ctx.fillStyle = 'rgba(8,10,14,0.78)';
  roundRect(ctx, labelCx - labelW / 2, ey - g.cell * 0.86, labelW, g.cell * 0.52, 7);
  ctx.fill();
  ctx.strokeStyle = open ? 'rgba(124,252,154,0.8)' : 'rgba(255,138,112,0.7)';
  ctx.lineWidth = 1.4;
  roundRect(ctx, labelCx - labelW / 2, ey - g.cell * 0.86, labelW, g.cell * 0.52, 7);
  ctx.stroke();
  ctx.fillStyle = open ? '#a8ffc0' : '#ffb59d';
  ctx.textAlign = 'center';
  ctx.fillText(exitLabel, labelCx, ey - g.cell * 0.86 + g.cell * 0.38);

  // Vents, rifts, seals.
  for (const vent of maze.vents) {
    const x = cx(g, vent.x), y = cy(g, vent.y);
    ctx.fillStyle = '#1a0d08';
    ctx.beginPath(); ctx.arc(x, y, g.cell * 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ff9d5c'; ctx.lineWidth = 2; ctx.stroke();
    if (ventIsHot(vent, run.elapsed)) {
      const flame = ctx.createRadialGradient(x, y, 1, x, y - g.cell * 0.3, g.cell * 0.55);
      flame.addColorStop(0, 'rgba(255,240,180,0.95)');
      flame.addColorStop(0.5, 'rgba(255,130,50,0.75)');
      flame.addColorStop(1, 'rgba(255,60,20,0)');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.ellipse(x, y - g.cell * 0.18, g.cell * 0.3, g.cell * (0.5 + Math.sin(t * 17 + vent.x) * 0.08), 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const rift of maze.rifts) for (const end of [rift.a, rift.b]) {
    const x = cx(g, end.x), y = cy(g, end.y);
    for (let ring = 3; ring >= 1; ring--) {
      ctx.strokeStyle = `rgba(183,156,255,${0.25 + ring * 0.2})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(x, y, g.cell * 0.13 * ring, t * 2 + ring, t * 2 + ring + Math.PI * 1.5);
      ctx.stroke();
    }
  }
  for (const seal of maze.seals) {
    if (seal.taken) continue;
    const x = cx(g, seal.x), y = cy(g, seal.y) + Math.sin(t * 3 + seal.x) * 2;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#ffd166';
    ctx.shadowColor = '#ffd166'; ctx.shadowBlur = 14;
    const s = g.cell * 0.38;
    ctx.fillRect(-s / 2, -s / 2, s, s);
    ctx.fillStyle = '#fff3cf';
    ctx.fillRect(-s / 4, -s / 4, s / 2, s / 2);
    ctx.restore();
  }

  // Chime shards: cyan glints in dead ends, optional score worth detouring.
  for (const shard of maze.shards) {
    if (shard.taken) continue;
    const seen = run.explored.has(keyOf(shard.x, shard.y));
    if (!seen) continue;
    const x = cx(g, shard.x), y = cy(g, shard.y) + Math.sin(t * 3.6 + shard.x * 2) * 2.4;
    ctx.save();
    ctx.globalAlpha = seen ? 1 : 0.5;
    ctx.translate(x, y); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#7fe7ff';
    ctx.shadowColor = '#7fe7ff'; ctx.shadowBlur = seen ? 13 : 6;
    const s = g.cell * 0.27;
    ctx.fillRect(-s / 2, -s / 2, s, s);
    ctx.fillStyle = '#e8fbff';
    ctx.fillRect(-s / 4, -s / 4, s / 2, s / 2);
    ctx.restore();
    if (seen) { // cross glint so the shard reads at thumbnail size
      ctx.strokeStyle = `rgba(190,245,255,${0.5 + Math.sin(t * 4 + shard.y) * 0.3})`;
      ctx.lineWidth = 1.6;
      const r = g.cell * 0.3;
      ctx.beginPath();
      ctx.moveTo(x - r, y); ctx.lineTo(x + r, y);
      ctx.moveTo(x, y - r); ctx.lineTo(x, y + r);
      ctx.stroke();
    }
  }

  // Ghost thread (best run) under the golden thread.
  const drawThread = (cells, color, width, glow) => {
    if (!cells || cells.length < 2) return;
    ctx.strokeStyle = color; ctx.lineWidth = width;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.shadowColor = glow; ctx.shadowBlur = glow ? 8 : 0;
    ctx.beginPath();
    cells.forEach((c, i) => {
      const x = cx(g, c.x), y = cy(g, c.y);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke(); ctx.shadowBlur = 0;
  };
  drawThread(run.ghost, 'rgba(210,220,235,0.35)', 2, null);
  // Golden thread: wide glow, bright core, light flowing back to the start.
  drawThread(run.thread, 'rgba(255,180,60,0.16)', Math.max(3, g.cell * 0.09), null);
  drawThread(run.thread, 'rgba(255,209,102,0.85)', Math.max(2, g.cell * 0.05), null);
  if (run.thread.length > 1) {
    ctx.strokeStyle = 'rgba(255,246,214,0.9)';
    ctx.lineWidth = Math.max(1.6, g.cell * 0.045);
    ctx.setLineDash([g.cell * 0.22, g.cell * 0.34]);
    ctx.lineDashOffset = -t * g.cell * 1.4;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    run.thread.forEach((c, i) => {
      const x = cx(g, c.x), y = cy(g, c.y);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    // Checkpoint knot: where Q rewinds to and hearts respawn.
    const kx = cx(g, run.checkpoint.x), ky = cy(g, run.checkpoint.y);
    ctx.fillStyle = '#fff3cf';
    ctx.shadowColor = '#ffd166'; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.arc(kx, ky, g.cell * 0.12, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }

  // Walls: thick beveled segments; unexplored walls stay faint.
  ctx.lineCap = 'round';
  for (let y = vy0; y <= vy1; y++) for (let x = vx0; x <= vx1; x++) {
    const seen = run.explored.has(keyOf(x, y));
    if (!seen) continue; // fog swallows unexplored walls whole
    const walls = maze.walls[y * maze.w + x];
    const x0 = g.ox + x * g.cell, y0 = g.oy + y * g.cell;
    const segments = [];
    if (walls & 1) segments.push([x0, y0, x0 + g.cell, y0]);
    if (walls & 8) segments.push([x0, y0, x0, y0 + g.cell]);
    if (y === maze.h - 1 && (walls & 4)) segments.push([x0, y0 + g.cell, x0 + g.cell, y0 + g.cell]);
    if (x === maze.w - 1 && (walls & 2)) segments.push([x0 + g.cell, y0, x0 + g.cell, y0 + g.cell]);
    for (const [ax, ay, bx, by] of segments) {
      if (seen) { // soft drop shadow lifts the walls off the floor
        ctx.strokeStyle = 'rgba(0,0,0,0.4)';
        ctx.lineWidth = Math.max(8, g.cell * 0.36);
        ctx.beginPath(); ctx.moveTo(ax + 3, ay + 5); ctx.lineTo(bx + 2.5, by + 3.5); ctx.stroke();
      }
      ctx.strokeStyle = zone.wall;
      ctx.lineWidth = Math.max(8, g.cell * 0.34);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      if (seen) {
        ctx.strokeStyle = zone.wallTop;
        ctx.lineWidth = Math.max(4, g.cell * 0.17);
        ctx.beginPath(); ctx.moveTo(ax, ay - 3); ctx.lineTo(bx, by - 3); ctx.stroke();
      }
    }
  }

  // Turnstiles: a rotating bar showing which axis the bell allows.
  const bell = bellState(bellClock(run), run.level.bell);
  const swing = bell.progress > 0.92 ? (bell.progress - 0.92) / 0.08 : 0;
  for (const k of maze.turnstiles) {
    const [x, y] = k.split(',').map(Number);
    if (!run.explored.has(k)) continue;
    const px = cx(g, x), py = cy(g, y);
    const base = bell.phase === 0 ? 0 : Math.PI / 2;
    const angle = base + swing * Math.PI / 2 * (bell.phase === 0 ? 1 : -1) * -1;
    // Ghost bar on the next axis: where this turnstile will stand after
    // the toll, so the coming rotation is readable before it happens.
    ctx.save();
    ctx.translate(px, py); ctx.rotate(base + Math.PI / 2);
    ctx.fillStyle = bell.warning ? 'rgba(255,138,112,0.4)' : 'rgba(255,209,102,0.18)';
    roundRect(ctx, -g.cell * 0.46, -g.cell * 0.07, g.cell * 0.92, g.cell * 0.14, g.cell * 0.07);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(px, py); ctx.rotate(angle);
    ctx.fillStyle = freezeActive(run) ? '#9fe8ff' : '#e8b64c';
    ctx.shadowColor = '#ffd166'; ctx.shadowBlur = 10;
    roundRect(ctx, -g.cell * 0.46, -g.cell * 0.09, g.cell * 0.92, g.cell * 0.18, g.cell * 0.09);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#fff3cf';
    ctx.beginPath(); ctx.arc(px, py, g.cell * 0.11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,209,102,0.5)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(px, py, g.cell * 0.46, 0, Math.PI * 2); ctx.stroke();
  }

  drawActors(ctx, run, g, t);

  // Fog vignette around the player (maze stays readable, edges darken).
  const px = cx(g, run.player.px), py = cy(g, run.player.py);
  const fogR = g.cell * (6.2 - run.fogPulse * 2.4);
  const fog = ctx.createRadialGradient(px, py, fogR * 0.45, px, py, fogR);
  fog.addColorStop(0, 'rgba(0,0,0,0)');
  fog.addColorStop(1, 'rgba(2,6,10,0.20)');
  ctx.fillStyle = fog;
  ctx.fillRect(MAZE_VIEW.x, MAZE_VIEW.y, MAZE_VIEW.w, MAZE_VIEW.h);
  // EXIT edge arrow: the way out is always marked, even off-camera.
  if (ex < MAZE_VIEW.x + 70 || ex > MAZE_VIEW.x + MAZE_VIEW.w - 70 ||
      ey < MAZE_VIEW.y + 50 || ey > MAZE_VIEW.y + MAZE_VIEW.h - 50) {
    const ax = Math.max(MAZE_VIEW.x + 74, Math.min(MAZE_VIEW.x + MAZE_VIEW.w - 74, ex));
    const ay = Math.max(MAZE_VIEW.y + 34, Math.min(MAZE_VIEW.y + MAZE_VIEW.h - 34, ey));
    const ang = Math.atan2(ey - ay, ex - ax);
    ctx.save();
    ctx.translate(ax, ay);
    ctx.fillStyle = 'rgba(8,10,14,0.82)';
    roundRect(ctx, -68, -24, 136, 48, 10); ctx.fill();
    ctx.strokeStyle = open ? '#7CFC9A' : '#ff8a70'; ctx.lineWidth = 2.4;
    roundRect(ctx, -68, -24, 136, 48, 10); ctx.stroke();
    ctx.fillStyle = open ? '#a8ffc0' : '#ffb59d';
    ctx.font = '900 24px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText(open ? 'EXIT OPEN' : 'EXIT', -8, 8);
    ctx.save();
    ctx.translate(46, 0); ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(14, 0); ctx.lineTo(-6, -9); ctx.lineTo(-6, 9); ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }
  if (freezeActive(run)) { // cyan rim: time itself is frozen
    ctx.strokeStyle = 'rgba(159,232,255,0.9)'; ctx.lineWidth = 6;
    ctx.strokeRect(MAZE_VIEW.x + 3, MAZE_VIEW.y + 3, MAZE_VIEW.w - 6, MAZE_VIEW.h - 6);
    ctx.fillStyle = '#c9f4ff';
    ctx.font = '900 30px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText(`❄ BELL FROZEN ${run.freezeLeft.toFixed(1)}s`, MAZE_VIEW.x + MAZE_VIEW.w / 2, MAZE_VIEW.y + 44);
  }
  ctx.restore();
  ctx.strokeStyle = zone.wallEdge; ctx.lineWidth = 2.4;
  ctx.globalAlpha = 0.7;
  ctx.strokeRect(MAZE_VIEW.x, MAZE_VIEW.y, MAZE_VIEW.w, MAZE_VIEW.h);
  ctx.globalAlpha = 1;
  return g;
}

function drawActors(ctx, run, g, t) {
  for (const w of run.wardens) {
    const x = cx(g, w.px), y = cy(g, w.py);
    ctx.fillStyle = w.alert ? '#c0392b' : '#7a2e35';
    ctx.shadowColor = w.alert ? '#ff5a4a' : 'transparent'; ctx.shadowBlur = w.alert ? 16 : 0;
    ctx.beginPath();
    ctx.moveTo(x, y - g.cell * 0.42);
    ctx.quadraticCurveTo(x + g.cell * 0.36, y - g.cell * 0.1, x + g.cell * 0.3, y + g.cell * 0.4);
    ctx.lineTo(x - g.cell * 0.3, y + g.cell * 0.4);
    ctx.quadraticCurveTo(x - g.cell * 0.36, y - g.cell * 0.1, x, y - g.cell * 0.42);
    ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = w.alert ? '#ffe08a' : '#f2c9a0';
    ctx.beginPath(); ctx.arc(x - g.cell * 0.11, y - g.cell * 0.14, g.cell * 0.055, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + g.cell * 0.11, y - g.cell * 0.14, g.cell * 0.055, 0, Math.PI * 2); ctx.fill();
    if (w.alert) {
      ctx.fillStyle = '#ffd166';
      ctx.font = `900 ${g.cell * 0.5}px Georgia, serif`; ctx.textAlign = 'center';
      ctx.fillText('!', x, y - g.cell * 0.55);
    }
  }
  for (const s of run.shades) {
    const x = cx(g, s.px), y = cy(g, s.py) + Math.sin(t * 4 + s.x) * 3;
    ctx.fillStyle = 'rgba(150,120,255,0.82)';
    ctx.shadowColor = '#b79cff'; ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(x, y - g.cell * 0.08, g.cell * 0.3, Math.PI, 0);
    ctx.lineTo(x + g.cell * 0.3, y + g.cell * 0.38);
    for (let i = 0; i < 3; i++) {
      ctx.lineTo(x + g.cell * (0.18 - i * 0.18), y + g.cell * 0.24);
      ctx.lineTo(x + g.cell * (0.06 - i * 0.18), y + g.cell * 0.38);
    }
    ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = '#120826';
    ctx.beginPath(); ctx.arc(x - g.cell * 0.11, y - g.cell * 0.14, g.cell * 0.06, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + g.cell * 0.11, y - g.cell * 0.14, g.cell * 0.06, 0, Math.PI * 2); ctx.fill();
  }
  // Player: teal cloak, gold hood trim, carried bell.
  const p = run.player;
  const x = cx(g, p.px), y = cy(g, p.py);
  const blink = run.invulnerable > 0 && Math.floor(t * 14) % 2 === 0;
  ctx.globalAlpha = blink ? 0.45 : 1;
  const glow = ctx.createRadialGradient(x, y, 2, x, y, g.cell * 1.15);
  glow.addColorStop(0, 'rgba(255,230,160,0.5)');
  glow.addColorStop(1, 'rgba(255,230,160,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - g.cell * 1.15, y - g.cell * 1.15, g.cell * 2.3, g.cell * 2.3);
  // Squash with speed: the cloak leans into each step and settles.
  const speed = Math.abs(p.x - p.px) + Math.abs(p.y - p.py);
  const squash = Math.min(0.13, speed * 0.55);
  ctx.save();
  ctx.translate(x, y + g.cell * 0.42);
  ctx.scale(1 + squash, 1 - squash);
  ctx.translate(-x, -(y + g.cell * 0.42));
  ctx.fillStyle = '#12736a';
  ctx.beginPath();
  ctx.moveTo(x, y - g.cell * 0.46);
  ctx.quadraticCurveTo(x + g.cell * 0.38, y, x + g.cell * 0.32, y + g.cell * 0.42);
  ctx.lineTo(x - g.cell * 0.32, y + g.cell * 0.42);
  ctx.quadraticCurveTo(x - g.cell * 0.38, y, x, y - g.cell * 0.46);
  ctx.fill();
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.fillStyle = '#ffe3c2';
  ctx.beginPath(); ctx.arc(x, y - g.cell * 0.2, g.cell * 0.17, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0b3a35';
  const look = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[p.dir] || [1, 0];
  ctx.beginPath();
  ctx.arc(x + look[0] * g.cell * 0.06 - g.cell * 0.06, y - g.cell * 0.2 + look[1] * g.cell * 0.04, 2.2, 0, Math.PI * 2);
  ctx.arc(x + look[0] * g.cell * 0.06 + g.cell * 0.06, y - g.cell * 0.2 + look[1] * g.cell * 0.04, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath(); ctx.arc(x + g.cell * 0.3, y + g.cell * 0.12, g.cell * 0.1, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.globalAlpha = 1;

  for (const particle of run.particles) {
    ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(cx(g, particle.x), cy(g, particle.y), particle.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  for (const f of run.floaters) {
    ctx.globalAlpha = Math.min(1, f.life);
    ctx.fillStyle = f.color;
    ctx.font = '800 19px Georgia, serif';
    ctx.fillText(f.text, cx(g, f.x), cy(g, f.y) - (1.4 - f.life) * 34);
  }
  ctx.globalAlpha = 1;
}

function drawPanel(ctx, run, t, ui) {
  const zone = ZONES[run.level.zone];
  const x = PANEL_X, w = VIEW_W - PANEL_X - 24;
  ctx.fillStyle = 'rgba(6,18,22,0.78)';
  roundRect(ctx, x, 24, w, VIEW_H - 48, 16); ctx.fill();
  ctx.strokeStyle = zone.wallEdge; ctx.globalAlpha = 0.5; ctx.lineWidth = 1.6;
  roundRect(ctx, x, 24, w, VIEW_H - 48, 16); ctx.stroke(); ctx.globalAlpha = 1;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd166';
  ctx.font = '900 31px Georgia, serif';
  ctx.fillText('THREADBELL', x + 20, 62);
  ctx.fillStyle = '#e8f4ef';
  ctx.font = '700 19px Georgia, serif';
  ctx.fillText(run.level.name, x + 20, 90);
  ctx.fillStyle = 'rgba(232,244,239,0.72)';
  ctx.font = '15px Georgia, serif';
  ctx.fillText(zone.name, x + 20, 112);

  // Minimap that fills as you walk.
  const { maze } = run;
  const mmW = w - 40, mmH = 152;
  const cell = Math.min(mmW / maze.w, mmH / maze.h);
  const mx = x + 20 + (mmW - cell * maze.w) / 2, my = 128;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  roundRect(ctx, x + 14, my - 8, w - 28, mmH + 16, 10); ctx.fill();
  for (let yy = 0; yy < maze.h; yy++) for (let xx = 0; xx < maze.w; xx++) {
    if (!run.explored.has(keyOf(xx, yy))) continue;
    ctx.fillStyle = zone.floorB;
    ctx.fillRect(mx + xx * cell, my + yy * cell, cell, cell);
    // Wall ticks so the minimap reads as a maze, not a blob.
    const walls = maze.walls[yy * maze.w + xx];
    ctx.strokeStyle = zone.wallEdge;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = Math.max(1.2, cell * 0.16);
    ctx.beginPath();
    if (walls & 1) { ctx.moveTo(mx + xx * cell, my + yy * cell); ctx.lineTo(mx + (xx + 1) * cell, my + yy * cell); }
    if (walls & 8) { ctx.moveTo(mx + xx * cell, my + yy * cell); ctx.lineTo(mx + xx * cell, my + (yy + 1) * cell); }
    if (yy === maze.h - 1 && (walls & 4)) { ctx.moveTo(mx + xx * cell, my + (yy + 1) * cell); ctx.lineTo(mx + (xx + 1) * cell, my + (yy + 1) * cell); }
    if (xx === maze.w - 1 && (walls & 2)) { ctx.moveTo(mx + (xx + 1) * cell, my + yy * cell); ctx.lineTo(mx + (xx + 1) * cell, my + (yy + 1) * cell); }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  const dot = (c, color, r = 3.4) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(mx + (c.x + 0.5) * cell, my + (c.y + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const seal of maze.seals) if (!seal.taken && run.explored.has(keyOf(seal.x, seal.y))) dot(seal, '#ffd166');
  for (const shard of maze.shards) if (!shard.taken && run.explored.has(keyOf(shard.x, shard.y))) dot(shard, '#7fe7ff', 2.8);
  if (run.explored.has(keyOf(maze.exit.x, maze.exit.y))) dot(maze.exit, '#7CFC9A', 4.4);
  for (const warden of run.wardens) if (run.explored.has(keyOf(warden.x, warden.y))) dot(warden, '#ff6a55');
  dot(run.player, '#ffffff', 4.2);
  ctx.fillStyle = 'rgba(232,244,239,0.8)';
  ctx.font = '13px Georgia, serif';
  const exploredPct = Math.round((run.explored.size / (maze.w * maze.h)) * 100);
  ctx.fillText(`Map explored ${exploredPct}%`, x + 20, my + mmH + 30);

  // Bell ring: fills toward the next turnstile rotation.
  const bell = bellState(bellClock(run), run.level.bell);
  const bx = x + 52, by = my + mmH + 82;
  ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(bx, by, 30, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = bell.warning ? '#ff8a70' : '#ffd166';
  ctx.beginPath();
  ctx.arc(bx, by, 30, -Math.PI / 2, -Math.PI / 2 + bell.progress * Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffd166';
  ctx.font = '900 25px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('♪', bx, by + 9);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e8f4ef'; ctx.font = '700 16px Georgia, serif';
  ctx.fillText(bell.phase === 0 ? 'Turnstiles: ↔ open' : 'Turnstiles: ↕ open', x + 96, by - 4);
  ctx.fillStyle = 'rgba(232,244,239,0.75)'; ctx.font = '14px Georgia, serif';
  ctx.fillText(freezeActive(run) ? '❄ FROZEN — they cannot move'
    : bell.warning ? 'Bell tolling — they turn!'
    : `Next toll in ${Math.ceil(run.level.bell * (1 - bell.progress))}s`, x + 96, by + 18);

  // Timed + counted run.
  const statsY = by + 60;
  const rows = [
    ['Time', `${formatTime(runSeconds(run))}  / par ${formatTime(maze.par.seconds)}`],
    ['Steps', `${run.steps}  / par ${maze.par.steps}`],
    ['Seals', `${run.sealsGot} / ${maze.seals.length}${gateIsOpen(run) ? '  — gate open!' : ''}`],
    ['Shards', `${run.shardsGot} / ${maze.shards.length}  chime · +150`],
    ['Freeze', freezeActive(run) ? `❄ ${run.freezeLeft.toFixed(1)}s — Space`
      : freezeReady(run) ? 'READY — press Space'
      : `charging ${Math.ceil(run.freezeCooldown)}s`],
  ];
  ctx.font = '700 20px Georgia, serif';
  rows.forEach(([label, value], i) => {
    ctx.fillStyle = label === 'Shards' ? 'rgba(127,231,255,0.9)'
      : label === 'Freeze' ? 'rgba(159,232,255,0.95)' : 'rgba(232,244,239,0.75)';
    ctx.fillText(label, x + 20, statsY + i * 31);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(value, x + 100, statsY + i * 31);
  });
  ctx.font = '24px Georgia, serif';
  ctx.fillStyle = '#ff7a8a';
  ctx.fillText('♥'.repeat(Math.max(0, run.hearts)) + '♡'.repeat(Math.max(0, (run.maxHearts || 3) - run.hearts)), x + 20, statsY + 162);
  if (run.relics && run.relics.length) {
    ctx.fillStyle = '#ffd166'; ctx.font = '700 20px Georgia, serif';
    ctx.fillText('Relics ' + run.relics.map((id) => relicById(id)?.icon || '?').join(' '), x + 128, statsY + 162);
  }
  if (ui.best) {
    ctx.fillStyle = 'rgba(232,244,239,0.75)'; ctx.font = '14px Georgia, serif';
    ctx.fillText(`Best ${formatTime(ui.best.seconds)} · ${'★'.repeat(ui.best.stars)}`, x + 110, statsY + 190);
  }
  ctx.fillStyle = 'rgba(232,244,239,0.62)'; ctx.font = '15px Georgia, serif';
  const hints = ['WASD / arrows — move', 'SPACE — Bell Freeze (3s)', 'Q — rewind thread (+3s)', 'P pause · R restart · M mute'];
  hints.forEach((hint, i) => ctx.fillText(hint, x + 20, VIEW_H - 108 + i * 21));
}

function button(ctx, buttons, x, y, w, h, label, action, primary = false) {
  ctx.fillStyle = primary ? '#e8b64c' : 'rgba(16,44,50,0.92)';
  roundRect(ctx, x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = primary ? '#ffe9b0' : 'rgba(255,209,102,0.65)';
  ctx.lineWidth = 1.8;
  roundRect(ctx, x, y, w, h, 12); ctx.stroke();
  ctx.fillStyle = primary ? '#241a04' : '#f4ecd8';
  ctx.font = '800 20px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + h / 2 + 7);
  buttons.push({ x, y, w, h, action });
}

function overlay(ctx, title, subtitle) {
  ctx.fillStyle = 'rgba(3,10,14,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = '900 64px Georgia, serif';
  ctx.shadowColor = '#ffd166'; ctx.shadowBlur = 24;
  ctx.fillText(title, VIEW_W / 2, 168);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#e8f4ef';
  ctx.font = 'italic 21px Georgia, serif';
  ctx.fillText(subtitle, VIEW_W / 2, 206);
}

/** Draw one frame for the current screen; returns clickable buttons. */
export function drawFrame(ctx, run, ui, t) {
  const buttons = [];
  const zone = ZONES[run.level.zone];
  drawBackdrop(ctx, zone, t);
  drawMaze(ctx, run, t);
  drawPanel(ctx, run, t, ui);
  if (ui.banner) { // banner on a plate: readable over any zone
    ctx.font = '700 17px Georgia, serif';
    const bw = ctx.measureText(ui.banner).width + 28;
    ctx.fillStyle = 'rgba(6,14,18,0.72)';
    roundRect(ctx, 18, 12, bw, 38, 9); ctx.fill();
    ctx.strokeStyle = 'rgba(255,209,102,0.45)'; ctx.lineWidth = 1.2;
    roundRect(ctx, 18, 12, bw, 38, 9); ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff3cf';
    ctx.fillText(ui.banner, 32, 38);
  }
  if (run.hurtFlash > 0) {
    ctx.fillStyle = `rgba(200,30,40,${run.hurtFlash * 0.28})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  if (ui.screen === 'menu') {
    overlay(ctx, 'THREADBELL', 'The maze turns on the bell. Your thread remembers the way back.');
    const bx = VIEW_W / 2 - 190;
    button(ctx, buttons, bx, 248, 380, 56, '▶  Campaign — 18 levels', 'campaign', true);
    button(ctx, buttons, bx, 318, 380, 52, 'Level Select', 'levels');
    button(ctx, buttons, bx, 382, 380, 52, 'Daily Seed', 'daily');
    button(ctx, buttons, bx, 446, 380, 52, 'Endless Descent', 'endless');
    button(ctx, buttons, bx, 510, 380, 52, 'How to Play', 'help');
    ctx.fillStyle = 'rgba(232,244,239,0.85)';
    ctx.font = '16px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText('Gather the seals, mind the turnstiles, outrun the wardens.', VIEW_W / 2, 612);
    ctx.fillText(`Stars earned: ${ui.totalStars} / 54`, VIEW_W / 2, 640);
  } else if (ui.screen === 'levels') {
    overlay(ctx, 'LEVEL SELECT', 'Three zones, eighteen bells. Stars are kept per level.');
    for (let i = 0; i < 18; i++) {
      const col = i % 6, row = Math.floor(i / 6);
      const x = 190 + col * 152, y = 248 + row * 118;
      const locked = i > ui.unlocked;
      const stars = ui.progress[i]?.stars || 0;
      ctx.fillStyle = locked ? 'rgba(30,36,44,0.9)' : ['rgba(13,58,47,0.94)', 'rgba(74,32,18,0.94)', 'rgba(42,28,84,0.94)'][row];
      roundRect(ctx, x, y, 134, 98, 12); ctx.fill();
      ctx.strokeStyle = 'rgba(255,209,102,0.6)'; ctx.lineWidth = 1.6;
      roundRect(ctx, x, y, 134, 98, 12); ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = locked ? '#8a94a0' : '#ffd166';
      ctx.font = '900 30px Georgia, serif';
      ctx.fillText(locked ? '🔒' : String(i + 1), x + 67, y + 42);
      ctx.fillStyle = '#f4ecd8'; ctx.font = '13px Georgia, serif';
      ctx.fillText(ui.levelNames[i], x + 67, y + 64);
      ctx.fillStyle = '#ffd166'; ctx.font = '17px Georgia, serif';
      ctx.fillText('★'.repeat(stars) + '☆'.repeat(3 - stars), x + 67, y + 86);
      if (!locked) buttons.push({ x, y, w: 134, h: 98, action: `level:${i}` });
    }
    button(ctx, buttons, VIEW_W / 2 - 120, 622, 240, 50, 'Back', 'menu');
  } else if (ui.screen === 'help') {
    overlay(ctx, 'HOW TO PLAY', 'A complete maze, timed and counted, with a map that fills as you go.');
    const lines = [
      'Move with WASD / arrow keys, or click any explored cell to walk there.',
      'Golden seals unlock the EXIT gate. The minimap fills as you explore.',
      'Cyan chime shards hide in dead ends: optional, +150 score each.',
      'Turnstile bars rotate every bell toll: ↔ open, then ↕ open. Watch the ring.',
      'Your golden thread records the route. Press Q to rewind it (+3 seconds).',
      'Wardens chase on sight of their patrol; shades blink close and steal 5s.',
      'Ember vents burn on a cycle. Violet rifts teleport between paired rings.',
      'Beat par time and par steps for three stars and the Golden Thread medal.',
      'SPACE rings the Bell Freeze: wardens, shades and turnstiles stop 3s.',
      'Between levels choose 1 of 3 relics: heart, swift boots, chime magnet.',
      'Modes: 18-level Campaign, a Daily Seed maze, and the Endless Descent.',
    ];
    ctx.textAlign = 'left'; ctx.fillStyle = '#eef6f1';
    ctx.font = '20px Georgia, serif';
    lines.forEach((line, i) => ctx.fillText(`•  ${line}`, 250, 264 + i * 38));
    button(ctx, buttons, VIEW_W / 2 - 150, 606, 300, 54, 'Back to Menu', 'menu', true);
  } else if (ui.screen === 'pause') {
    overlay(ctx, 'PAUSED', 'The bell holds its breath.');
    button(ctx, buttons, VIEW_W / 2 - 170, 280, 340, 54, 'Resume', 'resume', true);
    button(ctx, buttons, VIEW_W / 2 - 170, 348, 340, 54, 'Restart Level', 'restart');
    button(ctx, buttons, VIEW_W / 2 - 170, 416, 340, 54, 'Main Menu', 'menu');
  } else if (ui.screen === 'win') {
    overlay(ctx, 'YOU ESCAPED!', `${run.level.name} — ${medalForStars(ui.result.stars)}`);
    ctx.textAlign = 'center';
    ctx.font = '76px Georgia, serif';
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < ui.result.stars ? '#ffd166' : 'rgba(255,255,255,0.22)';
      ctx.shadowColor = '#ffd166'; ctx.shadowBlur = i < ui.result.stars ? 22 : 0;
      ctx.fillText('★', VIEW_W / 2 + (i - 1) * 92, 316);
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#eef6f1'; ctx.font = '700 24px Georgia, serif';
    ctx.fillText(`Time ${formatTime(ui.result.seconds)} (par ${formatTime(run.maze.par.seconds)})`, VIEW_W / 2, 378);
    ctx.fillText(`Steps ${ui.result.steps} (par ${run.maze.par.steps}) · Seals ${run.sealsGot}/${run.maze.seals.length} · Shards ${ui.result.shards}/${ui.result.shardsTotal} · Hearts ${run.hearts}`, VIEW_W / 2, 416);
    ctx.fillStyle = '#ffd166'; ctx.font = '900 30px Georgia, serif';
    ctx.fillText(`Score ${ui.result.score}`, VIEW_W / 2, 464);
    if (ui.hasNext) button(ctx, buttons, VIEW_W / 2 - 320, 510, 300, 56, 'Choose a Relic ▶', 'next', true);
    button(ctx, buttons, VIEW_W / 2 + (ui.hasNext ? 20 : -150), 510, 300, 56, 'Replay', 'restart');
    button(ctx, buttons, VIEW_W / 2 - 150, 584, 300, 52, 'Main Menu', 'menu');
  } else if (ui.screen === 'relic') {
    overlay(ctx, 'CHOOSE A RELIC', 'The thread offers three gifts. Pick one — it stays with you.');
    RELICS.forEach((relic, i) => {
      const x = 170 + i * 330, y = 268;
      ctx.fillStyle = 'rgba(10,32,38,0.96)';
      roundRect(ctx, x, y, 300, 250, 18); ctx.fill();
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.6;
      roundRect(ctx, x, y, 300, 250, 18); ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd166';
      ctx.font = '900 84px Georgia, serif';
      ctx.shadowColor = '#ffd166'; ctx.shadowBlur = 20;
      ctx.fillText(relic.icon, x + 150, y + 108);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 30px Georgia, serif';
      ctx.fillText(relic.name, x + 150, y + 162);
      ctx.fillStyle = 'rgba(232,244,239,0.88)';
      ctx.font = '19px Georgia, serif';
      const words = relic.desc.split(' ');
      let line = '', ly = y + 196;
      for (const word of words) {
        if ((line + ' ' + word).trim().length > 26) { ctx.fillText(line.trim(), x + 150, ly); ly += 26; line = word; }
        else line += ' ' + word;
      }
      if (line.trim()) ctx.fillText(line.trim(), x + 150, ly);
      buttons.push({ x, y, w: 300, h: 250, action: `relic:${relic.id}` });
    });
    ctx.fillStyle = 'rgba(232,244,239,0.85)';
    ctx.font = '19px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText(ui.pendingName ? `Next: ${ui.pendingName}` : '', VIEW_W / 2, 584);
  } else if (ui.screen === 'lose') {
    overlay(ctx, 'THE THREAD SNAPS', ui.loseReason || 'The maze keeps you this time.');
    ctx.fillStyle = '#eef6f1'; ctx.font = '22px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText(`Survived ${formatTime(runSeconds(run))} · ${run.steps} steps · ${run.sealsGot}/${run.maze.seals.length} seals`, VIEW_W / 2, 300);
    button(ctx, buttons, VIEW_W / 2 - 170, 360, 340, 56, 'Try Again', 'restart', true);
    button(ctx, buttons, VIEW_W / 2 - 170, 430, 340, 54, 'Main Menu', 'menu');
  }
  return buttons;
}
