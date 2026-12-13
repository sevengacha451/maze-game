// abilities.js — the Bell Freeze: press Space and the whole maze holds
// its breath. Wardens, shades and turnstiles stop for 3 seconds while
// the run clock keeps counting, so it is an escape tool, never free time.
// Cooldown is shown in the HUD; the bell clock (run.bellTime) only
// advances while the freeze is not active, which is what stops the
// turnstiles mid-phase.

export const FREEZE_SECONDS = 3;
export const FREEZE_COOLDOWN = 12;

/** The clock the bell and turnstiles read; paused during a freeze. */
export const bellClock = (run) => run.bellTime ?? run.elapsed;

export const freezeActive = (run) => (run.freezeLeft || 0) > 0;
export const freezeReady = (run) =>
  !freezeActive(run) && (run.freezeCooldown || 0) <= 0 && run.status === 'play';

/** Start a freeze if ready. Returns true when the bell froze. */
export function tryBellFreeze(run) {
  if (!freezeReady(run)) return false;
  run.freezeLeft = FREEZE_SECONDS;
  run.freezeCooldown = FREEZE_COOLDOWN;
  return true;
}

/**
 * Advance ability timers by dt. The bell clock advances only while not
 * frozen, so turnstile phases, warnings and tolls all hold still.
 */
export function tickAbilities(run, dt) {
  run.freezeCooldown = Math.max(0, (run.freezeCooldown || 0) - dt);
  if (freezeActive(run)) {
    const overflow = dt - run.freezeLeft;
    run.freezeLeft = Math.max(0, run.freezeLeft - dt);
    if (overflow > 0) run.bellTime = bellClock(run) + overflow;
  } else {
    run.bellTime = bellClock(run) + dt;
  }
}
