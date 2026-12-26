# C.L.A.U.D.E. vs. The Mutant Sinister 6 (3D FPS — V3.0)

![The Billionaire Syndicate Cover Poster](./poster.jpg)

A zero-dependency, browser-playable **3D First-Person Shooter** built with pure WebGL 1.0 and custom procedural 3D models.

**Play Live:** https://100-academics.github.io/claude-sinister-6-fps/

You are Agent Zero for **C.L.A.U.D.E.** (*Central Liaison Agency for Unconventional Defense and Espionage*). Briefed across a **6-slide classified lore archive** by **3D Director Dario Amodei**, gear up at the **C.L.A.U.D.E. HQ Armory & Gunsmith**, pick your **3-gun loadout**, mod weapons with **elemental ammo** (`EMP` / `AP` / `CRYO`) to counter Syndicate armor scaling, fly **The Sky** between sectors, and infiltrate six massive **3-zone billionaire strongholds** (up to `72×140`) before the world gets **Rate Limited**.

---

## What's New in V3.0
- **C.L.A.U.D.E. HQ Armory & Gunsmith (Between Levels):** Spend Bounty Credits (`₵`) on **Barrel** (`+24% DMG`/level) and **Core** (`-12% CD` & `-14% Token cost`/level) upgrades for all 6 weapons, plus buy Medkits & Token Batteries.
- **3-Gun Loadout System (`[1]`–`[3]`):** Choose up to 3 weapons from the 6-gun arsenal before each mission to tailor your kit for the next stronghold.
- **Dynamic Syndicate Armor Scaling & Elemental Matchups:** Every Titan defeated raises remaining bosses' armor (`1.0×` → `2.2×`), so unmodded starter guns fall off hard. Swap ammo between `STD`, `EMP`, `AP`, and `CRYO` for **SUPER (`1.55×`)** damage against each boss's weakness (or `0.65×` if resisted).
- **Massive 3-Zone Strongholds (2 Blast Doors):** Expanded arenas (`72×140` units) with Zone 1 Perimeter Switches (Blast Door #1), Zone 2 Security Nodes / Joe Biden Chandelier Locks (Blast Door #2), and the Zone 3 Boss Sanctum.
- **6-Slide C.L.A.U.D.E. Lore Briefing:** Deeper classified dossier files narrated by 3D Director Dario Amodei (`[FILE 001]`–`[FILE 006]`).
- **Upgraded 3D Goon Models & Floating Nameplates:** Articulated biped robots with pauldrons & antennas, DDR5 RAM drones with gold pins, server rack bots, bearded JD Vance, FBI agents with badges & briefcases, Stormy NDA, VIP Admirers, Shadow Spies, Baby-Bots, Lizard-Zuck mutants, abduction-beam UFOs, Alien Greys, hovering Tesla cars, Amazon Prime vans, spinning triple-fan RTX-6090 GPU drones, Flying Books, Kryptonite drones, and `𝕏` ninja stars — each labeled with live screen-space nameplates and mini HP bars.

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
| `Right-Click` / `F` | 4× Sniper Scope *(when Long-Context Sniper is in your loadout)* |
| `1` – `3` / Scroll | Switch between your 3 equipped Loadout weapons |
| `E` | Hack nearby node / Lower Joe Biden pulley / Open **Field Kit Inventory** |
| `Q` | Drop active weapon into the 3D world *(walks over to retrieve)* |
| `R` | Flush Token Cache (`+35` tokens) |
| `M` | Toggle procedural Web Audio SFX & synthwave pulse |
| `P` | Pause / Return to HQ Armory |

---

## Moddable Arsenal (Pick 3 into Each Mission)
1. **Token Blaster** *(Default `STD`)* — Reliable sidearm; falls off vs armored bosses unless modded
2. **Context Cannon** *(Default `AP`)* — 8-pellet swarm shredder
3. **Prompt Rifle** *(Default `EMP`)* — High-RPM precision rifle
4. **Hallucination Orb** *(Default `CRYO`)* — Bouncing AoE plasma grenade
5. **Rate-Limit Breaker** *(Default `EMP`)* — Piercing mythic railbeam
6. **Long-Context Sniper** *(Default `AP`)* — 4× scope, 275 base DMG extreme-range bolt

---

## Sectors, Weaknesses & Bosses
| Sector | Location | Boss | Faction | Weak To | Resists |
|---|---|---|---|---|---|
| 1 | AI Data Center | **RAM ALTMAN** | Tech / AI | `EMP` | `CRYO` |
| 2 | The White House *(Save Joe Biden!)* | **DON TRUMP** | Heavy / Syndicate | `AP` | `EMP` |
| 3 | Meta Cyber-Dome | **ZUCK-9000** | Cyber / Alien | `EMP` | `AP` |
| 4 | SpaceX Orbital Bay | **DOGEFATHER** *(→ Dead Twitter Bird)* | Space / Thermal | `CRYO` | `EMP` |
| 5 | Amazon Warehouse | **LEX BEZOS** | Armored / Prime | `AP` | `CRYO` |
| 6 | Nvidia HQ — Taiwan | **MR. AFFAIRS (Jensen)** | Thermal / Covert | `CRYO` | `AP` |

---

## Contents
- `index.html` — Game UI, 6-slide Briefing Room, HQ Armory & Gunsmith, HUD, Floating Labels, Scope Overlay, Inventory, Radar
- `game.js` — Pure WebGL 1.0 3D FPS engine, elemental scaling, 3-zone strongholds, upgraded goons, Sky Transit, Web Audio synth
- `models_bundle.js` — 8 custom procedural 3D models (`dario_amodei`, `ram_altman`, `don_trump`, `zuck_cyborg`, `elon_dogefather`, `elon_dead_bird`, `lex_bezos`, `jensen_affairs`)
- `poster.jpg` — Cover poster art
- `launch_game.bat` — One-click Windows local server launcher
