// enemies.js — the two hunters. A Warden patrols waypoints and chases by
// BFS gradient when the player is near; a Shade drifts at random and blinks
// to a cell near the player on a timer, stealing time on touch. Both obey
// walls and turnstile phases exactly like the player.

import { bfsDistances, neighbours, keyOf } from './maze.js';

export function makeWarden(spawn, index) {
  return {
    kind: 'warden', x: spawn.x, y: spawn.y, px: spawn.x, py: spawn.y,
    home: { ...spawn }, waypoint: null, alert: false, moveTimer: index * 0.13,
    speed: 0.34, // seconds per cell while patrolling; faster when chasing
  };
}

export function makeShade(spawn, index) {
  return {
    kind: 'shade', x: spawn.x, y: spawn.y, px: spawn.x, py: spawn.y,
    home: { ...spawn }, blinkTimer: 6 + index * 2.5, moveTimer: index * 0.21,
    speed: 0.42,
  };
}

/**
 * One warden step. Chases when the player's BFS distance is within 6,
 * otherwise walks to a far waypoint and picks another on arrival.
 */
export function stepWarden(maze, warden, player, phase, rng) {
  const distFromPlayer = bfsDistances(maze, player.x, player.y, phase);
  const myDist = distFromPlayer[warden.y * maze.w + warden.x];
  warden.alert = myDist >= 0 && myDist <= 6;
  const options = neighbours(maze, warden.x, warden.y, phase);
  if (!options.length) return warden;
  let next = null;
  if (warden.alert) {
    next = options.reduce((best, o) => {
      const d = distFromPlayer[o.y * maze.w + o.x];
      return d >= 0 && (best === null || d < best.d) ? { ...o, d } : best;
    }, null);
  } else {
    if (!warden.waypoint || (warden.x === warden.waypoint.x && warden.y === warden.waypoint.y)) {
      warden.waypoint = {
        x: Math.max(0, Math.min(maze.w - 1, warden.home.x + rng.int(11) - 5)),
        y: Math.max(0, Math.min(maze.h - 1, warden.home.y + rng.int(9) - 4)),
      };
    }
    const distToWaypoint = bfsDistances(maze, warden.waypoint.x, warden.waypoint.y, phase);
    next = options.reduce((best, o) => {
      const d = distToWaypoint[o.y * maze.w + o.x];
      return d >= 0 && (best === null || d < best.d) ? { ...o, d } : best;
    }, null);
  }
  if (next) { warden.x = next.x; warden.y = next.y; }
  return warden;
}

/** One shade step: random drift, avoiding immediate backtracking. */
export function stepShade(maze, shade, phase, rng) {
  const options = neighbours(maze, shade.x, shade.y, phase)
    .filter((o) => !(o.x === shade.prevX && o.y === shade.prevY));
  const pool = options.length ? options : neighbours(maze, shade.x, shade.y, phase);
  if (!pool.length) return shade;
  const next = rng.pick(pool);
  shade.prevX = shade.x; shade.prevY = shade.y;
  shade.x = next.x; shade.y = next.y;
  return shade;
}

/** A cell 3-5 steps from the player for the shade to blink to, or null. */
export function shadeBlinkTarget(maze, player, phase, rng) {
  const dist = bfsDistances(maze, player.x, player.y, phase);
  const candidates = [];
  for (let y = 0; y < maze.h; y++) for (let x = 0; x < maze.w; x++) {
    const d = dist[y * maze.w + x];
    if (d >= 3 && d <= 5) candidates.push({ x, y });
  }
  return candidates.length ? rng.pick(candidates) : null;
}

export const sameCell = (a, b) => a.x === b.x && a.y === b.y;
export const cellKey = (c) => keyOf(c.x, c.y);
