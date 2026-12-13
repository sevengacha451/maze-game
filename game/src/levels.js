// levels.js — the campaign table: 18 levels across 3 themed zones, plus the
// daily-seed and endless-descent generators. Difficulty grows for a reason:
// bigger mazes, more seals, faster bells, then wardens, shades, vents, rifts.

export const ZONES = [
  {
    id: 'cloister', name: 'Verdant Cloister',
    wall: '#2a7a63', wallTop: '#46c294', wallEdge: '#7fe0bd',
    floorA: '#17503f', floorB: '#1c5c49', fog: '#04090c',
    accent: '#ffd166', glow: '#8ff5cf', sky: ['#07231d', '#0b3a2f'],
    blurb: 'Moss, bells and quiet halls. Learn the thread.',
  },
  {
    id: 'vaults', name: 'Ember Vaults',
    wall: '#9c4226', wallTop: '#d97a45', wallEdge: '#ffb37a',
    floorA: '#4d2717', floorB: '#592e1b', fog: '#0a0508',
    accent: '#ffd166', glow: '#ff9d5c', sky: ['#230d07', '#3a170b'],
    blurb: 'Vents breathe fire on the bell. Wardens walk here.',
  },
  {
    id: 'deep', name: 'Violet Deep',
    wall: '#5a439e', wallTop: '#8a6fe0', wallEdge: '#c4a8ff',
    floorA: '#2c1f52', floorB: '#34265e', fog: '#05040c',
    accent: '#ffd166', glow: '#b79cff', sky: ['#0d0723', '#1c0b3a'],
    blurb: 'Rifts fold the deep. Shades steal your minutes.',
  },
];

// w/h in cells; bell = seconds per turnstile phase.
const TABLE = [
  // Verdant Cloister — teach movement, seals, the bell.
  [13, 9, 1, 0, 0, 0, 0, 1, 9], [15, 9, 1, 0, 0, 0, 0, 2, 9],
  [15, 11, 2, 0, 0, 0, 0, 2, 8], [17, 11, 2, 1, 0, 0, 0, 3, 8],
  [17, 13, 2, 1, 0, 0, 0, 3, 7], [19, 13, 3, 1, 0, 0, 0, 4, 7],
  // Ember Vaults — vents and wardens join.
  [19, 13, 2, 1, 0, 3, 0, 3, 8], [21, 13, 2, 1, 0, 4, 0, 4, 7],
  [21, 15, 3, 2, 0, 4, 0, 4, 7], [23, 15, 3, 2, 0, 5, 0, 5, 6],
  [23, 15, 3, 2, 1, 5, 0, 5, 6], [25, 17, 3, 2, 1, 6, 0, 6, 6],
  // Violet Deep — rifts and shades.
  [21, 15, 2, 1, 1, 0, 1, 4, 7], [23, 15, 3, 1, 1, 2, 1, 5, 6],
  [23, 17, 3, 2, 1, 2, 2, 5, 6], [25, 17, 3, 2, 2, 3, 2, 6, 6],
  [27, 19, 3, 2, 2, 3, 2, 6, 5], [27, 19, 3, 3, 2, 4, 3, 7, 5],
];

const NAMES = [
  'First Bell', 'Moss Corridor', 'Two Seals', 'The Warden Wakes',
  'Turning Hall', 'Cloister Heart', 'Warm Stone', 'Vent Garden',
  'Ashen Crossroads', 'The Long Vault', 'Shade at the Door', 'Ember Crown',
  'First Rift', 'Folded Stairs', 'Twin Rifts', 'The Violet Maze',
  'Deep Bell', 'Threadbell Throne',
];

export const LEVELS = TABLE.map((row, i) => ({
  index: i,
  name: NAMES[i],
  zone: Math.floor(i / 6),
  w: row[0], h: row[1], seals: row[2], wardens: row[3], shades: row[4],
  vents: row[5], rifts: row[6], turnstiles: row[7], bell: row[8],
  seed: `threadbell-level-${i + 1}`,
}));

/** Daily seed: same maze for everyone on a given calendar day. */
export function dailyLevel(date = new Date()) {
  const key = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  return {
    index: -1, name: `Daily Bell ${key}`, zone: date.getDate() % 3,
    w: 23, h: 15, seals: 3, wardens: 2, shades: 1, vents: 3, rifts: 1,
    turnstiles: 5, bell: 6, seed: `threadbell-daily-${key}`, mode: 'daily',
  };
}

/** Endless descent: floor N is bigger, faster-belled and more haunted. */
export function endlessLevel(depth) {
  const grow = Math.min(depth, 12);
  return {
    index: -2, name: `Descent Floor ${depth}`, zone: (depth - 1) % 3,
    w: 17 + grow, h: 11 + Math.floor(grow * 0.7),
    seals: 2 + (depth > 3 ? 1 : 0),
    wardens: Math.min(1 + Math.floor(depth / 3), 4),
    shades: depth > 2 ? Math.min(Math.floor(depth / 3), 3) : 0,
    vents: Math.min(2 + depth, 8), rifts: depth > 4 ? 2 : depth > 1 ? 1 : 0,
    turnstiles: Math.min(3 + depth, 8),
    bell: Math.max(8 - Math.floor(depth / 2), 4),
    seed: `threadbell-descent-${depth}`, mode: 'endless', depth,
  };
}
