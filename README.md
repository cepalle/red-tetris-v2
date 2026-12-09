# Red Tetris V2 — Retro Space-Arcade Edition

Modernized, bug-free V2 evolution of [`cepalle/red-tetris`](https://github.com/cepalle/red-tetris), honoring its retro space-arcade look & feel while upgrading the gameplay engine, multiplayer combat, AI bots, audio, and tech stack.

## What's New in V2

- **Modern Stack**: React 19, TypeScript 5.7 (strict), Vite 6, Socket.IO 4, Express 4, Zustand 5, Vitest 3.
- **Official Guideline Tetris Engine (`src/common/`)**:
  - **7-Bag Randomizer** (Mulberry32 deterministic PRNG, synchronized per room).
  - **Super Rotation System (SRS)** with full CW / CCW / 180° wall kicks & floor kicks.
  - **Hold Piece** (`C`, `S`, or `Shift`), **5-Piece Next Queue**, **Ghost Piece**, **500ms Lock Delay** (up to 15 resets).
  - **T-Spin (Mini & Full)**, **Combo**, **Back-to-Back**, **Perfect Clear**, and progressive **Level Gravity**.
- **Multiplayer Battle & Modes**:
  - **Modes**: Battle Royale, Sprint 40L, Marathon.
  - **Incoming Garbage Queue & Telegraph Meter** with attack cancellation, clearable hole-punched garbage (`holes`), classic steel (`indestructible`), or `off`.
  - **Target Modes**: `all`, `random`, `leader`, plus **Ground Resizer** (`+2` rows per extra player).
  - **AI Bots**: `easy`, `medium`, `hard`, `master` difficulty levels you can spawn in any room.
  - **Classic Red Spectrum** & **Color Mini-Boards** opponent views, **Lobby Browser**, **Room Chat** with quick reactions, **Spectator Mode**, **Direct Invite URLs** (`/#room[player]`), and **Host Permissions / Kick / Auto Host Transfer**.
- **Web Audio & Arcade FX**:
  - Zero-dependency synthesized **Korobeiniki** chiptune soundtrack (with high-stack speed-up) + synthesized SFX.
  - Animated pixel starfield, line-clear particle bursts, floating callouts, micro-shake, optional CRT scanlines, and configurable **DAS / ARR / SDF** & keybindings.

## Commands

```bash
npm install
npm run dev        # Vite client (:5173) + Server (:4433)
npm run build      # Production client + bundled ESM server
npm start          # Serve built app on http://localhost:4433
npm run typecheck  # Strict TypeScript check
npm test           # Vitest unit & multiplayer integration suite
```

## Default Controls

| Key | Action |
| --- | --- |
| `ArrowLeft` / `ArrowRight` | Move Left / Right (with configurable DAS/ARR) |
| `ArrowDown` | Soft Drop |
| `Space` | Hard Drop |
| `ArrowUp` / `X` | Rotate CW |
| `Z` | Rotate CCW |
| `A` | Rotate 180° |
| `C` / `S` / `Shift` | Hold / Swap Piece |
