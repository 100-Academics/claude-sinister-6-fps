# C.L.A.U.D.E. vs. The Mutant Sinister 6 (3D FPS)

![The Billionaire Syndicate Cover Poster](./poster.jpg)

A zero-dependency, browser-playable **3D First-Person Shooter** built with pure WebGL 1.0 and custom procedural 3D models.

You are a top field agent for **C.L.A.U.D.E.** (*Central Liaison Agency for Unconventional Defense and Espionage*). Briefed by **3D Director Dario Amodei**, infiltrate six massive multi-zone billionaire strongholds, solve each sector's security puzzle, fight upgraded animated goons, survive **The Sky** AI interceptor flights between missions, and stop the **Mutant Sinister 6** before the world gets **Rate Limited**.

---

## Play Locally
- **Fastest:** Double-click `index.html` (all 8 custom 3D models & textures are bundled in `models_bundle.js`, zero internet or `npm install` needed!).
- **Windows Server Launcher:** Double-click `launch_game.bat` to open at `http://localhost:8765/index.html`.

---

## Controls
| Key | Action |
|---|---|
| `WASD` | Move (and steer during Sky Transit) |
| `Mouse` / `Trackpad` | Aim / Look *(click canvas to lock pointer; drag or `Arrow Keys` also work)* |
| `SPACE` | Jump *(jump over boss shockwave rings!)* |
| `Shift` | Crouch *(lower profile & tighter aim)* |
| `Ctrl` | Sprint *(speed & FOV boost)* |
| `Left-Click` | Fire active weapon |
| `Right-Click` / `F` | 4× Sniper Scope *(when `[6]` Sniper is equipped)* |
| `1` – `6` / Scroll | Switch weapons |
| `E` | Hack nearby node / Open **Agent Inventory** |
| `Q` | Drop active weapon into the 3D world |
| `R` | Flush Token Cache (`+35` tokens) |
| `M` | Toggle procedural Web Audio SFX & synthwave pulse |
| `P` | Pause / Mission Select |

---

## Arsenal (`1`–`6`)
1. **Token Blaster** — Unlimited cyan plasma pistol
2. **Context Cannon** — 8-pellet emerald shotgun
3. **Prompt Rifle** — Rapid-fire precision golden laser rifle
4. **Hallucination Orb** — Bouncing purple AoE plasma grenade
5. **Rate-Limit Breaker** — Piercing mythic railbeam
6. **Long-Context Sniper** — 4× tactical scope, 290 DMG extreme-range bolt

---

## Sectors & Bosses
1. **AI Data Center** — *RAM Altman* (`RAM Drones, Biped Robots, Server Bots, Rate Turrets`)
2. **The White House** — *Don Trump* (`FBI Agents, JD Vance, Stormy NDA`) — **Side Quest: Shoot the 3 chandelier chain locks to rescue Joe Biden!**
3. **Meta Cyber-Dome** — *ZUCK-9000* (`Cyber Robots, Lizard-Zuck Mutants, UFOs, Aliens`)
4. **SpaceX Orbital Bay** — *DOGEFATHER* (`Starships, AI Flying Tesla Cars, Baby-Bots, Chrome Robots, 𝕏 Ninja Stars`) — *Defeating Elon transforms him into the Dead Twitter Bird memorial!*
5. **Amazon Warehouse** — *Lex Bezos* (`Prime Delivery Vans, Flying Books, Kryptonite Drones, Fulfillment Bots`)
6. **Nvidia HQ — Taiwan** — *Mr. Affairs (Jensen)* (`Glam Admirers, Shadow Spies, RTX-6090 Drones`)

---

## Contents
- `index.html` — Game UI, HQ Briefing Room, HUD, Scope Overlay, Inventory, Radar
- `game.js` — Pure WebGL 1.0 3D FPS engine, AI, Sky Transit, 6 multi-zone arenas, Web Audio synth
- `models_bundle.js` — 8 custom procedural 3D models (`dario_amodei`, `ram_altman`, `don_trump`, `zuck_cyborg`, `elon_dogefather`, `elon_dead_bird`, `lex_bezos`, `jensen_affairs`)
- `poster.jpg` — Cover poster art
- `launch_game.bat` — One-click Windows local server launcher
