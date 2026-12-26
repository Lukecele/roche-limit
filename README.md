# ROCHE LIMIT — Galactic Asteroid Arena

Fast-paced HTML5 galactic asteroid survival arcade game built with **PixiJS 8**, **Rapier2D (WASM)**, **GSAP**, and **TypeScript + Vite**.

Absorb smaller asteroids, ride Roche Limit gravity slingshots around magma planets, evolve rogue-lite mutations, and shatter 100 levels across desktop and mobile.

- **Play in browser (Vercel):** https://roche-limit-sage.vercel.app/
- **Play / support on itch.io:** https://luca-celebrano.itch.io/roche-limit

![ROCHE LIMIT Cover](public/og-preview.jpg)

## Gameplay Features

- **Real 2D physics (60 Hz fixed-step Rapier2D):** Roche Limit tidal slingshots, orbital moonlets, asteroid collisions, and shockwaves.
- **100 planetary levels** with **3 difficulty modes**:
  - `CLASSIC` — full mutation cards and checkpoints
  - `OVERCLOCK` — lasers + 45s timed mutation cards (`1.5×` score)
  - `BRUTAL` — hangar-only upgrades, lasers & planetary pulses (`2×` score)
- **Permanent Hangar upgrades** + rogue-lite mid-run mutation cards (`src/cards.ts`).
- **Procedural WebAudio SFX + dynamic soundtrack** with mobile-safe voice limiting (`src/engine/audio.ts`).
- **PWA-ready & responsive** on desktop (mouse/keyboard) and mobile (multi-touch).

## Tech Stack

- **Renderer & Shaders:** `pixi.js` v8 + custom WebGL shaders (`src/engine/shaders.ts`)
- **Physics Engine:** `@dimforge/rapier2d-compat` (WASM)
- **Animations:** `gsap`
- **Build & Types:** `vite` + `typescript`

## Run Locally

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

## Audio Credits

Background music tracks in `public/music/` are licensed under **CC-BY 3.0** via the Newgrounds Audio Portal:
- *Drift in Space* (`public/music/drift_in_space.mp3`) — Newgrounds Audio Portal (CC-BY 3.0)
- *Velocity* by **bary** (`public/music/velocity.mp3`) — Newgrounds Audio Portal (CC-BY 3.0)

## License

Source code is licensed under the [MIT License](LICENSE). Background audio tracks retain their respective CC-BY 3.0 licenses.
