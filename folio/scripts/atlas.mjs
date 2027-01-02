// What scripts/atlas.py draws from: the ground, the trail and the animals of a land, out of the running game (the test build).
//     node scripts/atlas.mjs <folder> <peak | amazon | safari | redrock | japan | deadzone>
import fs from 'node:fs'
import path from 'node:path'
import { open } from '../tests/e2e/kit.mjs'

const [ , , folder, map ] = process.argv, kit = await open({ width: 320, height: 200 }), { run } = kit
await kit.trail(map); await run(() => test.go(1))
const out = await run((map) => {
  const { trail } = game.world, p = trail.map.points, box = [ Math.min(...p.map(a => a[0])), Math.max(...p.map(a => a[0])), Math.min(...p.map(a => a[1])), Math.max(...p.map(a => a[1])) ]
  const cx = (box[0] + box[1]) / 2, cz = (box[2] + box[3]) / 2, half = Math.max(box[1] - box[0], box[3] - box[2]) / 2 * 1.14, N = 420, h = []
  for(let j = 0; j < N; j++) for(let i = 0; i < N; i++) h.push(Math.round(game.terrain.getHeight(cx + (i / (N - 1) * 2 - 1) * half, cz + (j / (N - 1) * 2 - 1) * half) * 100) / 100)
  const kinds = game.worlds.items?.[map]?.world?.animals?.kinds ?? {}, animals = {}
  for(const name in kinds) { const { position, color } = kinds[name].high.mesh.geometry.attributes, { index } = kinds[name].high.mesh.geometry; animals[name] = { p: [ ...position.array ].map(v => Math.round(v * 1e3) / 1e3), c: [ ...color.array ].map(v => Math.round(v * 1e3) / 1e3), i: index ? [ ...index.array ] : null } }
  return { points: p, checks: trail.map.checks, camps: trail.data.camps, parts: trail.data.parts, stages: trail.map.stages, cx, cz, half, N, h, animals, water: game.water.surfaceElevation, size: game.terrain.whole.size }
}, map)
fs.writeFileSync(path.join(folder, `world-${map}.json`), JSON.stringify(out))
await kit.browser.close()
process.exit(0)
