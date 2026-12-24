# /lab/dogs/ — Bark & Order, Sololaki

Turn-based tactics in TypeScript + three.js. The kit's brief (rules, coordinates, acceptance list) is in
[kit/README.md](kit/README.md); its generators are in kit/source/.

- `src/rules.ts`: the rules with no rendering (sight, paths, dog actions, patrol phase). Every change returns events.
- `src/stage.ts`: the yard in three.js (scene from JSON, one mixer per actor, cell overlays, camera, picking).
- `src/hud.ts`, `src/audio.ts`, `src/main.ts`: interface, sound, glue.

```sh
npm install
npm test          # rules + a greedy bot that must still win the mission
npm run typecheck
npm run build     # → public/lab/dogs/game.js (three comes from the CDN importmap in index.html)
```

Served assets live in public/lab/dogs/ (models/, ui/, design/, both manifests, audio/ with yard.wav plus MP3s for
the short sounds). The kit's preview/ folder and the WAV copies of the short sounds are not shipped.
