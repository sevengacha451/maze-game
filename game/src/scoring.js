// scoring.js — how a finished run is judged: stars against par, a score
// that rewards speed, clean routes and seals, and the medal names the win
// screen shows. Pure functions so the tests can pin the boundaries.

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** 3 stars: beat par time and near-par steps. 2: beat one of them. Else 1. */
export function starsForRun(run, par) {
  const fast = run.seconds <= par.seconds;
  const clean = run.steps <= Math.ceil(par.steps * 1.25);
  if (fast && clean) return 3;
  if (fast || clean) return 2;
  return 1;
}

export function scoreForRun(run, par) {
  const timeBonus = Math.max(0, Math.round((par.seconds * 1.6 - run.seconds) * 12));
  const stepBonus = Math.max(0, Math.round((par.steps * 1.6 - run.steps) * 6));
  return 500 + run.seals * 250 + (run.shards || 0) * 150 + timeBonus + stepBonus + run.hearts * 150;
}

export function medalForStars(stars) {
  return ['—', 'Bronze Thread', 'Silver Thread', 'Golden Thread'][stars] || '—';
}

/** Vent hazard timing: each vent breathes fire for 1.1s of every 3.4s. */
export function ventIsHot(vent, elapsed) {
  const cycle = (elapsed + vent.offset * 3.4) % 3.4;
  return cycle < 1.1;
}

/** Bell phase + progress through it, from elapsed run time. */
export function bellState(elapsed, bellSeconds) {
  const phase = Math.floor(elapsed / bellSeconds) % 2;
  const progress = (elapsed % bellSeconds) / bellSeconds;
  return { phase, progress, warning: progress > 0.82 };
}
