import { jungle } from './jungle.js'
import { props as red } from './redrocks.js'

// What grows and lies in Japan. The shapes of the plants are in world/japan/plants.bin, made by scripts/trees.py japan
const trunk = (radius, half) => [ { shape: 'cylinder', size: [ half, radius ], position: [ 0, half, 0 ] } ]
const { fern, boulder, stone, bush } = jungle, { ring } = red

export const props = {
    fern, boulder, stone, bush, ring, fallRock: { ...boulder, colliders: null, isStone: true, near: 40 }, mossRock: { ...boulder, isStone: true, near: 26 },
    cedar: { leaves: true, near: 25, colliders: trunk(0.4, 2.4) }, cedar2: { leaves: true, near: 25, colliders: trunk(0.4, 2.4) }, maple: { leaves: true, near: 25, colliders: trunk(0.22, 0.9) }, maple2: { leaves: true, near: 25, colliders: trunk(0.22, 0.8) },
    cherry: { leaves: true, near: 25, colliders: trunk(0.22, 0.8) }, thicket: { leaves: true, follows: true, near: 15 },
    broadleaf: { leaves: true, near: 25, colliders: trunk(0.28, 1.4) }, lowpine: { leaves: true, near: 25, colliders: trunk(0.24, 0.7) },
    // A clump of stems: hard in the middle, the outer ones give way
    grove: { leaves: true, isCulm: true, near: 21, colliders: trunk(0.55, 1.6) }, grove2: { leaves: true, isCulm: true, near: 21, colliders: trunk(0.5, 1.4) },
    azalea: { leaves: true, follows: true, near: 20 }, bracken: { leaves: true, follows: true, near: 18 }, sasa: { leaves: true, follows: true, near: 18 }, sedge: { leaves: true, follows: true, near: 16 }, pampas: { leaves: true, near: 24 }
}
