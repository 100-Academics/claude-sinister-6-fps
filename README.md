# C.L.A.U.D.E. vs. The Mutant Sinister 6 (3D FPS — V7.0)

![The Billionaire Syndicate Cover Poster](./poster.jpg)

A zero-dependency, browser-playable **3D First-Person Shooter** built with pure WebGL 1.0 and custom procedural 3D models.

**Play Live:** https://100-academics.github.io/claude-sinister-6-fps/

You are Agent Zero for **C.L.A.U.D.E.** (*Central Liaison Agency for Unconventional Defense and Espionage*). Briefed across a **10-slide hilarious IRL-parody lore archive** by **3D Director Dario Amodei**, gear up at the **C.L.A.U.D.E. HQ Armory** (with Gunsmith, Lore Terminal & Damage Matchup Chart tabs), choose a **3-gun loadout**, mod weapons with **elemental ammo** (`EMP` / `AP` / `CRYO`) under **soft-force damage scaling**, fly **The Sky** between sectors, and hike through **six massive 4-zone landmark expeditions** (up to `96×252`!) — including the **entire White House** and **walking Taiwan from Taipei Night Market to Nvidia HQ**.

---

## What's New in V5.0
- **Walkable 3D C.L.A.U.D.E. HQ & Sinister 6 Containment Jail (`🏢 HQ & Jail`):** Walk inside the 3D hangar featuring **6 high-tech laser-barred jail cells** (every defeated Titan — including `MEGA-ZUCK` / `DEAD TWITTER BIRD` — is literally locked up inside!), **3D Director Dario** behind the holo-desk (`[E]` Gunsmith/Armory), **Sleepy Joe Biden's lounge** (with his ice cream once rescued!), and the **Runway Stealth Jet**.
- **Connected Plane Mini-Game Loop:** Board the **C.L.A.U.D.E. Stealth Jet (`[E]`)** → **Take Off** → survive the **AI Air Intercept Battle** while collecting boost rings → **Auto-Land** right at your target sector's outer zone to explore & infiltrate! *(Also includes a `⚡ Skip Plane` fast-deploy option in the Armory.)*
- **Sector 6 Taiwan Skydive & Helicopter Escape:**
  - Can't land a jet in Taiwan! Jump out of the plane and **skydive through 3 golden hoops**, steering right into a **giant glowing emerald pile of RTX-6090 GPUs** to cushion your landing!
  - After defeating **Mr. Affairs (Jensen)** on the **Floor 101 Rooftop Penthouse**, **steal Jensen's emerald helicopter (`[E]`)** to fly back to C.L.A.U.D.E. HQ as a hero!
- **Even Bigger Explorable Maps:** Expanded up to **`108 × 264`** units across all 6 strongholds.

## V4.0 Highlights
- **Soft-Force Damage Matrix (Mods × Enemy Types × Factions):** No gun is ever locked or banned — every weapon still hurts every enemy (20% chip floor), **but** damage drops sharply if your Barrel/Core mods lag behind Syndicate alert level (`OLD MOD`), if your ammo mismatches the enemy's **Type** (`[ROBOT]`, `[CYBER]`, `[VEHICLE]`, `[BIO]`, `[SWARM]`, `[TITAN]`), or if the boss's **Faction** resists it. Swap ammo & mod up to trigger **STRONG!** and **SUPER!** hits!
- **Massive 4-Zone Landmark Expeditions (`96×252`, 3 Blast Doors):**
  - **AI Data Center:** Security Lobby → Liquid Cooling Hall → H100 Super-Cluster → RAM Vault
  - **The Entire White House:** South Lawn & Gate → Press Briefing Room & East Wing (podium, backdrop & flags!) → State Dining Room (*Joe Biden in the golden chandelier!*) → **The Oval Office** (Resolute Desk & presidential seal)
  - **Meta Cyber-Dome:** VR Arrival Plaza → AR Hologram Walkway → Alien Abduction Atrium → Lizard-Dome Sanctum
  - **SpaceX Orbital Bay:** Launchpad Perimeter → Cyber-Giga Garage → Starship Assembly Hangar (*giant rockets & Earth outside!*) → Doge Orbital Deck
  - **Amazon Warehouse:** Loading Docks & Prime Trucks → Prime Shipping Aisle Maze (yellow conveyor strip!) → Drone Fulfillment Hub → Lex's Kryptonite Vault
  - **Taiwan → Nvidia Tower (Stealth!):** **Taipei Night Market** (with hilarious **`WELCOME TO [TAIWAN → CHINA]`** sticker-covered billboards & lantern arches!) → **Taipei 101 Plaza** (sneak `[Ctrl]` past Shadow Spies' glowing detection rings for the **Ghost of Taipei** bonus!) → **Nvidia Tower Ascent (Fl. 1→100)** → **Floor 101 Rooftop Penthouse** (*Mr. Affairs*)
- **Funny C.L.A.U.D.E. & Sinister 6 Lore Expansion:**
  - **10-slide classified intro briefing** full of lighthearted IRL tech/meme parody (`"GPU_GANG_NO_POORS"`, capped-profit RAM vacuum, 145% GPU tariffs, legless VR avatars, flying Teslas "shipping next quarter since 2017," zero bathroom breaks, 98°F Taipei leather jacket).
  - **Live Mid-Mission Radio Comms** from Director Dario every time you enter a new landmark zone + Zone Banner + objective distance tracker (`→ 48m`) + **Checkpoint Auto-Heal** (`+25 HP, +150T`) when each Blast Door opens.
  - **HQ Armory Tabs:** `Gunsmith & Loadout`, `C.L.A.U.D.E. & Sinister 6 Lore`, and `Damage Matchup Chart`.
- **Enemy Type Tags on Floating Nameplates:** Every goon displays `[ROBOT]`, `[CYBER]`, `[VEHICLE]`, `[BIO]`, or `[SWARM]` right below its name for instant soft-force readability.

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
| `SPACE` | Jump *(works in missions AND inside C.L.A.U.D.E. HQ!)* |
| `Left Shift` | Sneak / Crouch *(stealth profile & tighter aim)* |
| `Ctrl` | Sprint *(speed & FOV boost — click `⛶ Fullscreen` so `Ctrl+W` stays locked in-game!)* |
| `Left-Click` | Fire active weapon |
| `Right-Click` / `F` | 4× Sniper Scope *(when Long-Context Sniper is in your loadout)* |
| `1` | Tactical Knife *(zero ammo, silent 2× backstab!)* |
| `2` – `4` | Your 3 Guns (`Rifle`, `Shotgun`, `4× Sniper`) |
| `5` – `6` | Empty Pack Slots *(assign Medkit / Ammo / Battery / Shield in `[E]` Inventory)* |
| `R` | Reload active gun *(or flush Token cache when full)* |
| `E` | Talk to Dario (in-world speech bubble!), wake Joe Biden, hack nodes, or open **Inventory** |
| `M` | Toggle procedural Web Audio SFX & synthwave pulse |
| `P` | Pause / Return to HQ Armory |

---

## Moddable Arsenal (Pick 3 into Each Mission)
1. **Token Blaster** *(Default `STD`)* — Reliable sidearm; falls off vs armored bots/vehicles/bosses unless modded
2. **Context Cannon** *(Default `AP`)* — 8-pellet swarm shredder
3. **Prompt Rifle** *(Default `EMP`)* — High-RPM precision rifle
4. **Hallucination Orb** *(Default `CRYO`)* — Bouncing AoE plasma grenade
5. **Rate-Limit Breaker** *(Default `EMP`)* — Piercing mythic railbeam
6. **Long-Context Sniper** *(Default `AP`)* — 4× scope, 275 base DMG extreme-range bolt

---

## Contents
- `index.html` — Game UI, 10-slide Briefing Room, HQ Armory + Lore & Matchup Tabs, Radio Comms, Zone Banner, HUD, Floating Labels, Scope Overlay, Inventory, Radar
- `game.js` — Pure WebGL 1.0 3D FPS engine, Soft-Force Damage Matrix, 4-zone landmark strongholds, upgraded goons, Sky Transit, Web Audio synth
- `models_bundle.js` — 21 custom procedural 3D models (`dario_amodei`, `ram_altman`, `don_trump`, `zuck_cyborg`, `elon_dogefather`, `elon_dead_bird`, `lex_bezos`, `jensen_affairs`, `stormy_daniels`, `jd_vance`, `joe_biden_pj`, `zuck_android`, `lizard_zuck`, `zuck_mega_mech`, `vip_white_blazer`, `vip_navy_blouse`, `shadow_spy`, `palm_beach_pete`, `cfbi_agent`, `luxury_jet`, `ch53e_stallion`)
- `poster.jpg` — Cover poster art
- `launch_game.bat` — One-click Windows local server launcher
