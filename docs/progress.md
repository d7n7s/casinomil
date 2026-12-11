# Casino Milionário — progress notes

Game: single-player 3D casino (Three.js + Rapier), European Portuguese, target $1,000,000 from $1,000.
Blueprint approved: Fast 3D models, rigging/animation yes, no online features. Project: /home/ubuntu/casinomil
Models (registered, CDN paths in src/game/models.ts):
- casino_guest_anim.glb (rigged+idle/walk, job_m_981275848f1830674de3)
- slot_machine.glb, roulette_table.glb, blackjack_table.glb, poker_table.glb, baccarat_table.glb
Generated models are normalised to unit max dimension; character faces +X (MODEL_YAW = PI/2).

## Done
- src/engine/save.ts (v2 settings/appearance/progress), audio.ts (casino SFX, lounge BGM, custom music bus), config.ts, rules.ts (chips, money, ranking, settle).
- src/game/games/: cards.ts, blackjack.ts, baccarat.ts, roulette.ts, craps.ts, crash.ts, slots.ts, show.ts, poker.ts (pure logic).
- src/game/match.ts (match, bots simulation, history, save).
- src/game/canvasTextures.ts, world.ts (hall, tables, slots, bar, stage, crash lounge, signs, seats, waypoints).
- src/game/character.ts (GLB clone + idle/walk mixer, procedural fallback, hats/bow), player.ts (walk controller).
- Removed i18n usage plan: UI text is direct pt-PT (delete src/engine/i18n.ts + src/i18n/*, update main.ts).
- Old game files to delete/replace: collectibles.ts, drones.ts, rules.ts (old run rules replaced), tuning.ts (simplify), camera.ts (keep FollowCamera with new config), old ui.ts/touch.ts/main.ts/smoke/tests.

## Layout (world.ts)
Hall 46x50, entrance south z=23, spawn (0,0.2,18). Slots x=-20.8, z=-12..11.1 (8). Roulette (-9,0,2.5), blackjack (9,0,2.5), baccarat (-9,0,-7.5), poker (9,0,-7.5), craps (0,0,-14, yaw PI/2), show stage (0,0,-22.5) with wheel, crash lounge east wall (screen 22.8,-16), bar east x=21.2 z=12.

## Remaining
1. src/game/bots.ts (avatars walking waypoints, sit at seats, name tags, bubbles).
2. src/game/chips.ts (3D chip stacks per table), src/game/props.ts (cards/dice/holo wheel animations per TableView).
3. src/game/casino.ts (orchestrator: world/player/camera/bots/chips/props, interact, camera focus, attract orbit, emote).
4. src/ui/ui.ts (screens: boot/title/lobby/room/hud/pause/settings/ranking/history/help/game/celebration; chat; live ranking; room bots joining; settings incl custom music file; appearance).
5. src/ui/panels.ts (8 game panels using pure logic + Match + table props).
6. src/ui/touch.ts adapt (stick + interact + emote).
7. src/main.ts wiring; delete i18n; index.html lang pt-PT; CSS rewrite.
8. Tests (rules, games, save) + smoke rewrite; build; screenshots; model orientation/scale check; rigged anim check.
9. Favicon + sharing prepare; checkpoint/publish per workflow.

## Key decisions
- UI text direct Portuguese (single language pt-PT).
- Poker: 3 seats, equal hand stacks (min balance, cap 500), no side pots; blinds from config 5/10.
- Bots: ~92% RTP sim, chat lines; ranking live.
- Custom music: File -> AudioBuffer -> custom bus; saved name only.
- Game panels overlay while camera focuses the table; chips/cards/dice animate in 3D.
