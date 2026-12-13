# maze-game

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/sevengacha451/maze-game/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/sevengacha451/maze-game/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Threadbell** — a maze game where the walls turn on the bell. Turnstile
gates rotate 90° every toll, opening one axis and closing the other, while
your golden thread records the route and can be rewound (Q, +3s) when a
turn goes wrong. Gather the seals to open the EXIT gate, outrun BFS wardens
and time-stealing shades, dodge ember vents, ride violet rifts, and beat
par time and par steps for three stars. Cyan chime shards hide in dead
ends — optional detours worth +150 score each, so a wrong turn can pay.

- 18 campaign levels across 3 zones (Verdant Cloister, Ember Vaults, Violet Deep)
- Fog of war with a minimap that fills as you explore; timed + step-counted runs
- Chime shards in dead ends, turnstile next-phase previews, exit light pillar
- **Bell Freeze** (Space): wardens, shades and turnstiles stop for 3s
- **Relic draft** between levels: pick 1 of 3 — Extra Heart, Swift Boots, Chime Magnet
- Close camera with big readable walls; fog-black unexplored, bright explored
- Daily Seed maze and an Endless Descent mode; ghost thread of your best run
- Keyboard (WASD/arrows, Space freeze, Q rewind, P pause, R restart, M mute) and mouse click-to-walk
- Fully offline static files, synthesized WebAudio sound, no assets, no network

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Hand in / verify the entry bundle with:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
node tests/logic.test.mjs
```

---

<sub>Entered on [make.fun](https://make.fun/?ref={referral_code}&utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
