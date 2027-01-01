import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../Game.js'
import { CLEAR, getWayside } from '../../data/wayside.js'
import { clamp } from '../utilities/maths.js'
import { withTint } from '../Worlds/Worlds.js'
import { ball, box, part, tube } from './Props.js'

const CHUNK = 90, SEEN = 95             // Metres of the trail in one draw, and how far from it that is shown
const stone = (r, colour, at, turn, scale) => part(new THREE.DodecahedronGeometry(r, 0), colour, at, turn, scale)
const SMALL = [ 'gauge', 'cairn', 'fan', 'blocks', 'slabs' ]       // These may stand on a slope
const pick = (list, r) => list[Math.floor(r() * list.length)]
const COLOURS = {
    amazon: { wood: [ '#6f5b45', '#836c52', '#5a4836' ], stone: [ '#6f6a5f', '#8a8375', '#5d5a50' ] },
    peak: { wood: [ '#6b5644', '#7d6753' ], stone: [ '#75787f', '#8f9298', '#62656c' ] },
    safari: { wood: [ '#b3a184', '#9c8a6e', '#c7b697' ], stone: [ '#8a6a52', '#a5846a', '#75563f' ] },
    redrock: { wood: [ '#a8947a', '#8d7a64' ], stone: [ '#9a5438', '#b86f4c', '#cf9068', '#84432e' ] }
}

// Around 0, 0, 0 with the trail towards - z. "r" gives the next number of chance
const MAKERS = {
    // White and red, a line for each quarter of a metre. The blue one is where it gets too deep for a car
    gauge: () => [ box(0.13, 2, 0.05, '#f2f0ea', [ 0, 0.85, 0 ]), ...[ 0.25, 0.5, 0.75, 1, 1.25, 1.5 ].map((y, i) => box(i % 2 ? 0.135 : 0.08, 0.055, 0.056, i > 2 ? '#d8432e' : '#26272c', [ i % 2 ? 0 : 0.028, y, 0 ])), box(0.17, 0.09, 0.07, '#ff8a2c', [ 0, 1.88, 0 ]), tube(0.035, 0.045, 1.6, 6, '#5d4a38', [ 0, 0.6, 0.06 ]) ],
    // What the water carried: trunks across each other, twigs between them
    drift: (r, { wood }) => Array.from({ length: 9 }, (_, i) =>
    {
        const isLarge = i < 3, long = isLarge ? 1.7 + r() * 1.3 : 0.6 + r() * 0.8, thick = isLarge ? 0.09 + r() * 0.07 : 0.025 + r() * 0.02
        return tube(thick * 0.7, thick, long, isLarge ? 7 : 5, pick(wood, r), [ (r() - 0.5) * 1.1, 0.08 + i * 0.035, (r() - 0.5) * 0.9 ], [ 0, (r() - 0.5) * 1.5, Math.PI / 2 + (r() - 0.5) * 0.28 ])
    }),
    // Stones that came down, large ones first
    fan: (r, { stone: tones }) => Array.from({ length: 13 }, (_, i) => { const size = 0.27 * (1 - i / 17) * (0.7 + r() * 0.5); return stone(size, pick(tones, r), [ (r() - 0.5) * 2.3, size * 0.25, (r() - 0.5) * 1.6 ], [ r() * 3, r() * 6, r() * 3 ], [ 1.2, 0.62, 1 ]) }),
    // Out of the earth and back into it
    roots: (r, { wood }) => Array.from({ length: 5 }, (_, i) =>
    {
        const a = - 0.9 + i * 0.45 + r() * 0.2, long = 0.8 + r() * 0.8, high = 0.14 + r() * 0.13, at = (t) => new THREE.Vector3(Math.sin(a) * long * (t - 0.4), Math.sin(t * Math.PI) * high + Math.sin(t * 9 + i) * 0.03 - 0.06, Math.cos(a) * long * (t - 0.4))
        return part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([ 0, 0.25, 0.5, 0.75, 1 ].map(at)), 7, 0.045 + r() * 0.03, 5), pick(wood, r))
    }),
    // Boards with gaps, a bit out of line, and the snow that they caught
    fence: (r, { wood }) => [ ...[ - 1.3, 0, 1.3 ].map(x => box(0.09, 1.25, 0.09, wood[0], [ x, 0.5, 0 ], [ (r() - 0.5) * 0.12, 0, (r() - 0.5) * 0.1 ])), ...[ 0.35, 0.62, 0.89 ].map(y => box(2.9, 0.15, 0.03, pick(wood, r), [ 0, y, - 0.06 ], [ 0, 0, (r() - 0.5) * 0.05 ])), ball(0.7, '#eef4fb', [ 0.2, - 0.12, 0.55 ], [ 0, 0, 0 ], [ 2.1, 0.62, 0.9 ]) ],
    blocks: (r) => Array.from({ length: 6 }, (_, i) => { const size = 0.36 * (1 - i / 9); return stone(size, [ '#a9d3e8', '#c6e4f2', '#8fc0dc' ][i % 3], [ (r() - 0.5) * 1.7, size * 0.35, (r() - 0.5) * 1.1 ], [ r() * 3, r() * 6, r() * 3 ], [ 1, 0.9, 1.2 ]) }),
    // A dead tree, white from the sun
    bough: (r, { wood }) => [ tube(0.07, 0.15, 2.4, 7, wood[0], [ 0, 0.14, 0 ], [ 0.05, 0, 1.45 ]), ...Array.from({ length: 4 }, (_, i) => { const lean = 0.5 + r() * 0.5, long = 0.6 + r() * 0.6; return tube(0.018, 0.05, long, 5, pick(wood, r), [ - 0.5 + i * 0.42, 0.16 + Math.cos(lean) * long / 2, (i % 2 ? 1 : - 1) * Math.sin(lean) * long / 2 ], [ (i % 2 ? 1 : - 1) * lean, 0, 0.25 ]) }) ],
    cairn: (r, { stone: tones }) => { let y = 0; return [ 0.3, 0.25, 0.2, 0.15, 0.1 ].map((size) => { y += size * 0.44; const one = stone(size, pick(tones, r), [ (r() - 0.5) * 0.06, y, (r() - 0.5) * 0.06 ], [ 0, r() * 6, 0 ], [ 1.15, 0.55, 1 ]); y += size * 0.4; return one }) },
    // Beds that broke off: flat, one leaning on the other
    slabs: (r, { stone: tones }) => Array.from({ length: 6 }, (_, i) => { const w = 0.55 + r() * 0.85, d = 0.5 + r() * 0.6, h = 0.13 + r() * 0.14; return part(new THREE.CylinderGeometry(w * 0.62, w * 0.68, h, 5 + i % 3), pick(tones, r), [ (r() - 0.5) * 2.4, h * 0.4 + (i > 3 ? 0.2 : 0), (r() - 0.5) * 1.5 ], [ (r() - 0.5) * 0.35, r() * 6, (r() - 0.5) * 0.4 ], [ 1, 1, d ]) }),
    // Of a column of the temple, with moss on it
    drum: (r) => [ tube(0.52, 0.52, 0.85, 12, '#8f897b', [ 0, 0.42, 0 ], [ Math.PI / 2, 0, r() ]), tube(0.55, 0.55, 0.12, 12, '#a8a192', [ 0, 0.42, 0.36 ], [ Math.PI / 2, 0, 0 ]), tube(0.48, 0.5, 0.5, 12, '#7c7768', [ 1.25, 0.12, 0.3 ], [ 0.12, 0, 0.16 ]), ball(0.42, '#5c7032', [ 0, 0.78, - 0.05 ], [ 0, 0, 0 ], [ 1, 0.3, 0.95 ]), ball(0.3, '#4f6330', [ 1.2, 0.36, 0.3 ], [ 0, 0, 0 ], [ 1.2, 0.25, 1 ]) ],
    // Left where it was: a box with its lid off, two cans, a wheel
    gear: (r) => [ box(0.8, 0.42, 0.55, '#6f5a3c', [ 0, 0.2, 0 ], [ 0, 0.2, 0 ]), box(0.84, 0.05, 0.58, '#8a7350', [ 0.12, 0.3, 0.42 ], [ 1.05, 0.2, 0 ]), ...[ 0, 1 ].map(i => box(0.3, 0.42, 0.15, i ? '#7c2f24' : '#4c5a36', [ - 0.75 - i * 0.12, i ? 0.07 : 0.2, 0.1 + i * 0.42 ], i ? [ Math.PI / 2, 0, 0.5 ] : [ 0, 0.3 + r() * 0.3, 0 ])), part(new THREE.TorusGeometry(0.29, 0.12, 7, 16), '#222327', [ 0.78, 0.13, - 0.12 ], [ Math.PI / 2 + 0.12, 0, 0 ]), tube(0.17, 0.17, 0.1, 10, '#84766a', [ 0.78, 0.13, - 0.12 ], [ 0.12, 0, 0 ]) ],
    // Somebody slept here once: cold ashes in a ring, a log to sit on, a tent that the wind took down
    camp: (r, { wood, stone: tones }) => [ ...Array.from({ length: 8 }, (_, i) => stone(0.13 + r() * 0.05, pick(tones, r), [ Math.cos(i * 0.785) * 0.42, 0.04, Math.sin(i * 0.785) * 0.42 ], [ r() * 3, r() * 6, 0 ])), tube(0.33, 0.36, 0.05, 9, '#2b2826', [ 0, 0.01, 0 ]), ...[ 0, 1 ].map(i => tube(0.035, 0.04, 0.6, 5, '#1f1c1a', [ 0, 0.07, 0 ], [ 0, i * 1.3, Math.PI / 2 ])), tube(0.15, 0.17, 1.5, 8, wood[0], [ - 0.1, 0.12, 0.95 ], [ 0, 0.1, Math.PI / 2 ]), part(new THREE.ConeGeometry(0.95, 0.62, 4), '#b5793c', [ 1.6, 0.17, 0.3 ], [ 0.16, 0.6, 0.2 ], [ 1.15, 1, 0.8 ]), tube(0.022, 0.022, 1.2, 5, '#8f8f8a', [ 1.45, 0.42, 0.25 ], [ 0.5, 0, 0.7 ]) ],
    // One wheel is gone
    trailer: (r, { wood }) => [ ...[ - 0.42, 0, 0.42 ].map(z => box(1.7, 0.05, 0.38, pick(wood, r), [ 0, 0.42 + z * 0.24, z ], [ - 0.24, 0, 0.03 ])), box(1.75, 0.1, 0.07, '#7a4630', [ 0, 0.52, 0.62 ], [ - 0.24, 0, 0 ]), box(1.75, 0.1, 0.07, '#7a4630', [ 0, 0.23, - 0.6 ], [ - 0.24, 0, 0 ]), box(0.95, 0.07, 0.07, '#7a4630', [ - 1.25, 0.24, 0 ], [ 0, 0, 0.34 ]), part(new THREE.TorusGeometry(0.29, 0.11, 7, 16), '#26272a', [ 0.15, 0.3, 0.74 ]), tube(0.18, 0.18, 0.09, 10, '#8a5a40', [ 0.15, 0.3, 0.74 ], [ Math.PI / 2, 0, 0 ]) ],
    // A bench that looks away from the trail, over the land, and a telescope
    view: (r, { wood }) => [ box(1.5, 0.07, 0.36, wood[1], [ 0, 0.45, 0 ]), ...[ - 0.58, 0.58 ].map(x => box(0.1, 0.5, 0.32, wood[0], [ x, 0.2, 0 ])), tube(0.045, 0.06, 1.15, 7, '#3a3c42', [ 1.15, 0.5, 0.35 ]), tube(0.06, 0.085, 0.5, 9, '#ff8a2c', [ 1.15, 1.13, 0.42 ], [ Math.PI / 2 - 0.08, 0, 0 ]) ],
    // A carved stone that looks at the trail
    face: () => [ box(0.85, 1.25, 0.55, '#8f897b', [ 0, 0.5, 0 ], [ 0.08, 0, 0.05 ]), box(0.95, 0.2, 0.63, '#7c7768', [ 0.02, 1.16, 0.04 ], [ 0.08, 0, 0.05 ]), ...[ - 1, 1 ].map(s => box(0.2, 0.12, 0.05, '#4b483f', [ s * 0.21, 0.78, - 0.27 ], [ 0.08, 0, 0 ])), box(0.14, 0.3, 0.1, '#a8a192', [ 0, 0.62, - 0.3 ], [ 0.08, 0, 0 ]), box(0.46, 0.09, 0.05, '#4b483f', [ 0, 0.34, - 0.3 ], [ 0.08, 0, 0 ]), ball(0.4, '#5c7032', [ 0.05, 1.25, 0.05 ], [ 0, 0, 0 ], [ 1.1, 0.22, 0.75 ]) ]
}

/**
 * The things of data/wayside.js, built when somebody comes near, with the heights the ground has then. One draw for each ninety metres,
 * in the material the island already has. Nothing of it is in the physics
 */
export class Wayside
{
    constructor(trail)
    {
        this.game = Game.getInstance()
        this.trail = trail
        this.map = null
        this.chunks = []
    }

    open(name)
    {
        this.clear()
        this.map = name
        const { trail } = this
        for(const item of getWayside(name, { parts: trail.data?.parts, checks: trail.map.checks, length: trail.length }))
            (this.chunks[Math.floor(item.metres / CHUNK)] ??= { items: [], placed: [], mesh: null }).items.push(item)
    }

    clear()
    {
        for(const { mesh } of Object.values(this.chunks))
        {
            mesh?.removeFromParent()
            mesh?.geometry.dispose()
        }
        this.chunks = []
    }

    build(chunk)
    {
        const { trail, game: { terrain, scene, quality, world: { biomes } } } = this, landmarks = this.game.world.landmarks?.places ?? [], anchors = trail.data?.anchors ?? [], pieces = [], matrix = new THREE.Matrix4(), turn = new THREE.Euler()
        for(const { kind, metres, side, off, seed } of chunk.items)
        {
            const spot = this.find(kind, metres, side, off, anchors, landmarks)
            if(!spot)
                continue
            const { x, y, z, angle, way } = spot
            let state = seed * 7919 % 2147483647
            const r = () => (state = state * 16807 % 2147483647) / 2147483647
            for(let i = 0; i < 4; i++)
                r()
            matrix.makeRotationFromEuler(turn.set(0, angle + (way > 0 ? 0 : Math.PI) + (kind === 'gauge' ? Math.PI / 2 : kind === 'fence' || kind === 'face' || kind === 'view' ? 0 : r() * 0.8), 0)).setPosition(x, y - 0.03, z)
            chunk.placed.push({ kind, metres, x, y, z })
            for(const piece of MAKERS[kind](r, COLOURS[this.map]))
            {
                // Darker close to the ground, as light does not get there: no shadow has to be drawn for it
                const { position, color } = piece.attributes
                for(let i = 0; i < position.count; i++)
                {
                    const lit = 0.55 + 0.45 * clamp(position.getY(i) / 0.32, 0, 1)
                    color.setXYZ(i, color.getX(i) * lit, color.getY(i) * lit, color.getZ(i) * lit)
                }
                pieces.push(piece.applyMatrix4(matrix))
            }
        }
        chunk.items = []
        if(!pieces.length)
            return
        chunk.mesh = new THREE.Mesh(withTint(mergeGeometries(pieces)), biomes.material)
        chunk.mesh.castShadow = !quality.isMobile
        chunk.mesh.receiveShadow = true
        scene.add(chunk.mesh)
    }

    // The nearest place that will do: not on a cliff, not where a cable is hooked on, not on a turn that comes by. On a narrow
    // shelf of a mountain that may be on the other side, or a few metres on
    find(kind, metres, side, off, anchors, landmarks)
    {
        const { trail, game: { terrain } } = this, steep = SMALL.includes(kind) ? 0.85 : 0.6
        for(const on of [ 0, 3, - 3, 6 ])
            for(const way of [ side, - side ])
                for(const more of [ 0, 1.2, - 0.5 ])
                {
                    const { x, z, y: road, angle } = trail.getPlace(metres + on, way * Math.max(CLEAR, off + more)), y = terrain.getHeight(x, z)
                    if(Math.abs(y - road) < 2.6 && [ [ 0.8, 0 ], [ - 0.8, 0 ], [ 0, 0.8 ], [ 0, - 0.8 ] ].every(([ a, b ]) => Math.abs(terrain.getHeight(x + a, z + b) - y) < steep) && !anchors.some(([ at, ax, az ]) => Math.abs(at - metres) < 30 && Math.hypot(ax - x, az - z) < 1.6) && !landmarks.some(place => Math.hypot(place.x - x, place.z - z) < 4.5) && !this.isOnTrail(x, z))
                        return { x, y, z, angle, way }
                }
        return null
    }

    // Of any part of the trail, also of a turn that comes back here
    isOnTrail(x, z)
    {
        return this.trail.points.some(([ px, pz ]) => (px - x) ** 2 + (pz - z) ** 2 < (CLEAR - 0.2) ** 2)
    }

    hide()
    {
        for(const { mesh } of Object.values(this.chunks))
            mesh && (mesh.visible = false)
    }

    // Asked each three metres of the way. One chunk at a time
    update(metres, level)
    {
        const { name } = this.trail.map
        this.map === name || this.open(name)
        let isBuilt = false
        for(const [ i, chunk ] of Object.entries(this.chunks))
        {
            const from = i * CHUNK, away = Math.max(from - metres, metres - from - CHUNK), seen = SEEN * (level > 2 ? 0.4 : 1)
            if(away < seen + 20 && chunk.items.length && !isBuilt)
            {
                this.build(chunk)
                isBuilt = true
            }
            chunk.mesh && (chunk.mesh.visible = away < seen)
        }
    }
}
