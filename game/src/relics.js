// relics.js — between levels the thread offers a choice: pick 1 of 3
// relics and carry it for the rest of the run. Extra Heart survives one
// more mistake, Swift Boots quicken every step, and the Chime Magnet
// pulls dead-end shards to you from two cells away.

export const RELICS = [
  { id: 'heart', icon: '♥', name: 'Extra Heart', desc: '+1 heart on every level from now on.' },
  { id: 'boots', icon: '»', name: 'Swift Boots', desc: 'Every step 25% faster. Par is watching.' },
  { id: 'magnet', icon: '✦', name: 'Chime Magnet', desc: 'Chime shards within 2 cells fly to you.' },
];

export const relicById = (id) => RELICS.find((r) => r.id === id);

/** Apply one relic to a fresh run; stacking the same relic is allowed. */
export function applyRelic(run, id) {
  if (!relicById(id)) return false;
  run.relics = run.relics || [];
  run.relics.push(id);
  if (id === 'heart') { run.maxHearts = (run.maxHearts || 3) + 1; run.hearts++; }
  if (id === 'boots') run.speedMul = (run.speedMul || 1) * 1.25;
  if (id === 'magnet') run.shardMagnet = Math.max(run.shardMagnet || 0, 2);
  return true;
}

/**
 * Magnet pull after a step: collect untaken shards within Manhattan
 * range of the player. Returns how many shards flew in.
 */
export function magnetCollect(run) {
  const range = run.shardMagnet || 0;
  if (!range || run.status !== 'play') return 0;
  let got = 0;
  for (const shard of run.maze.shards) {
    if (shard.taken) continue;
    const d = Math.abs(shard.x - run.player.x) + Math.abs(shard.y - run.player.y);
    if (d <= range) { shard.taken = true; run.shardsGot++; got++; }
  }
  return got;
}
