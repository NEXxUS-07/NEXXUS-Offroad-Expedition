import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, float, Fn, max, mix, positionWorld, smoothstep, texture, uniform, vec3, vec4 } from 'three/tsl'
import { Land, smooth } from './Land.js'
import { JapanAnimals } from './JapanAnimals.js'
import { NEIGHBOURS, PLACES, Relay } from './Relay.js'
import { Bores } from './Bores.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { getPlaces } from '../World/Landmarks.js'
import { part } from '../World/Props.js'
import { withTint, Worlds } from './Worlds.js'
import { props } from './japanProps.js'
import { buildShafts, cover, dim, getCulms, getLeaves, getMossStones, getSky, japanGround, loadLook } from './japanLook.js'
import { addTrees } from '../World/WildTrees.js'
import { addPool, finishWater, getRiverMaterial } from '../World/River.js'
import { BANK, getRipple } from '../../data/river.js'
import { JAPAN } from '../../data/lands.js'
import { clamp } from '../utilities/maths.js'
import data from '../../data/japan.json'

// How wet it is, and how much bare rock
const SOILS = {
    'Stone street': [ 0.1, 1 ], 'Old gravel': [ 0.05, 0.55 ], 'Old ballast': [ 0, 0.8 ], Tunnel: [ 0.35, 0.8 ], Clay: [ 0.8, 0 ], 'Clay hole': [ 1, 0 ], 'Clay ruts': [ 0.7, 0 ], Swamp: [ 1, 0 ], 'Leaf track': [ 0.3, 0 ], Creek: [ 0.8, 0.4 ],
    Spillway: [ 0.9, 1 ], 'Wet stone': [ 0.4, 0.9 ], 'Wet roots': [ 0.55, 0 ], Roots: [ 0.35, 0 ], 'Rock steps': [ 0.1, 1 ], 'Rock garden': [ 0.15, 0.9 ], 'Side slope': [ 0.2, 0.3 ], 'Steep climb': [ 0.25, 0.4 ], Washout: [ 0.55, 0.15 ], Ridge: [ 0, 0.75 ]
}
// Nothing grows or lies where people stand and work
for(const [ metres, side ] of [ ...Object.values({ ...PLACES, ...NEIGHBOURS }), ...[ - 8, - 4, 4, 8 ].map(ahead => [ NEIGHBOURS.street[0] + ahead, NEIGHBOURS.street[1] ]) ])
{
    const i = Math.round(metres / 3), [ x, z ] = data.points[i], [ nx, nz ] = data.points[i + 1], long = Math.hypot(nx - x, nz - z), px = x - (nz - z) / long * side * 6.6, pz = z + (nx - x) / long * side * 6.6
    for(const type in data.plants)
        if(![ 'ring', 'marker', 'bridge', 'fuelCache' ].includes(type))
            data.plants[type] = data.plants[type].filter(([ x, z ]) => Math.hypot(x - px, z - pz) > (type.startsWith('grove') ? 4.6 : 3.6))
}
const COLOURS = { grass: [ '#40582c', '#6b7a38', '#6a5230' ], earth: [ '#4b3828', '#86694c' ], mud: [ '#33241a', '#6b4d36' ], rock: [ '#4a4d4c', '#959892' ], sand: '#85786a', litter: [ '#3a1e12', '#b0602c' ] }
// Which cell of japan/signs.webp stands where: [ metres, side, cell ]. The names where the stages start, the warnings before what they warn of
const BOARDS = [ [ 34, 1, 0 ], [ 1524, 1, 1 ], [ 3524, - 1, 2 ], [ 5026, 1, 3 ], [ 7026, - 1, 4 ], [ 10026, 1, 5 ], [ 8276, - 1, 6 ], [ 2812, 1, 7 ], [ 3988, - 1, 7 ], [ 7878, 1, 7 ], [ 1068, - 1, 8 ], [ 10136, 1, 8 ], [ 4392, 1, 9 ], [ 5372, - 1, 9 ] ]
const MIST = '#dfe0cf', FAR = '#9cc4d2'
// Mountains one behind the other, the further the paler. All of it and the sky nearer than the 200 metres the camera sees, or their middle
// is cut out: [ metres, height, how rough, colour, share of the mist ]
const RIDGES = [ [ 186, 11.5, 5, '#3f6a3a', 0.22 ], [ 183, 20, 4, '#4a7a5c', 0.36 ], [ 180, 31.5, 3, '#5f9089', 0.5 ], [ 177, 45, 2, '#7fa9b8', 0.6 ] ]

/**
 * The Japan Expedition: twelve kilometres from a mill village through bamboo, past the falls, along an old railway and through cedars up to a
 * relay station over the clouds. A made-up valley, a square of its own far outside of the other lands, see data/lands.js. Made by
 * scripts/japan.py. The rules are those of World/Trail.js
 */
export default class Japan extends Land
{
    constructor(worlds, item)
    {
        const small = [ 'fern', 'azalea', 'bracken', 'sasa', 'sedge', 'pampas', 'pebbles', 'stone', 'marker', 'ring' ], trees = [ 'cedar', 'cedar2', 'broadleaf', 'maple', 'maple2', 'lowpine' ], solid = [ ...trees, 'boulder', 'mossRock' ]
        super(worlds, item, {
            origin: [ JAPAN.x, JAPAN.y, JAPAN.z ], rows: 1291, half: JAPAN.half, chunks: 43, files: { heights: 'japan/heights.bin?cb=2', trail: 'japan/trail.png?cb=2', soils: 'japan/soils.png?cb=2' },
            data, soils: SOILS, props, small, solid, sunk: [ ...solid, 'grove', 'grove2' ], colours: COLOURS, paint: japanGround, materials: { leaves: getLeaves, culm: getCulms, stone: getMossStones }, dry: 0.2,
            grass: { colours: [ '#2c5222', '#5f8a36' ], size: 0.62, dense: [ 0.34, 0.6 ], shore: [ 0.8, 2.6 ], tint: 1.05 }
        }, {
            fog: { a: MIST, b: FAR, near: 48, far: 205 },
            light: { strength: 1, lightColor: new THREE.Color('#ffd99e'), lightIntensity: 1.92, shadowColor: new THREE.Color('#5f7480') }
        })
        const turn = ([ x, z, y ]) => [ JAPAN.x - x, JAPAN.z - z, y + JAPAN.y ]
        this.ways = data.ways.map(({ name, from, to, points }) => ({ name, from, to, points: points.map(turn), part: [ 'Old gravel', from, to ] }))
    }

    loadMore()
    {
        return Promise.all([ addTrees('japan/plants.bin?cb=2'), loadLook() ])
    }

    setAnimals()
    {
        this.animals = new JapanAnimals(this)
        this.extras.push(this.sky)
    }

    // No sea here
    getBeach() { return 0 }

    // The river from the pool below the falls down to the village, the brooks, and the falls
    setWater()
    {
        const { river, pools, fall: [ fx, fz, fy, , high ] } = data, position = [], flow = [], index = [], ways = [], ACROSS = 8
        let along = 0
        river.forEach(([ x, z, y ], i) =>
        {
            const [ ax, az, ay ] = river[Math.max(0, i - 1)], [ bx, bz, by ] = river[Math.min(river.length - 1, i + 1)]
            const long = Math.hypot(bx - ax, bz - az) || 1, falls = smooth(0.12, 0.6, Math.abs(by - ay) / long) * 0.7
            along += i ? Math.hypot(x - ax, z - az) : 0
            for(let k = 0; k <= ACROSS; k++)
            {
                const side = k / ACROSS * 2 - 1
                position.push(x - (bz - az) / long * side * 6.4, y, z + (bx - ax) / long * side * 6.4)
                flow.push(side, along, falls)
                ways.push([ (bx - ax) / long, (bz - az) / long, getRipple(side * BANK, falls) ])
                if(k && i < river.length - 1)
                {
                    const a = i * (ACROSS + 1) + k - 1, b = a + ACROSS + 1
                    index.push(a, b, a + 1, a + 1, b, b + 1)
                }
            }
        })
        const add = (pool) => { addPool(pool, { position, flow, index }); while(ways.length < position.length / 3) ways.push([ 0.7, 0.7, 0.12 ]) }
        for(const [ x, z, y, radius ] of pools)
            add([ x, z, y, radius ])
        // Three veils side by side. They leave the rock at the top, fall free and break in the pool
        const [ ux, uz ] = this.out = [ data.fall[5], data.fall[6] ]
        const lines = [ [ 0, 2.6, 0 ], [ - 4.6, 1.1, 0.8 ], [ 4.1, 0.8, 1.5 ] ]
        for(const [ aside, half, later ] of lines)
        {
            const rows = [ [ 9, high + 0.35, 0.3 ], [ 6.6, high + 0.2, 0.75 ], [ 5, high - 0.7, 1 ], [ 4.1, high * 0.72, 1 ], [ 3.5, high * 0.4, 1 ], [ 3.1, high * 0.12, 1 ], [ 2.4, - 0.1, 1 ], [ - 1.2, 0.04, 0.55 ], [ - 4.5, 0.03, 0 ] ]
            let down = later * 5
            const start = position.length / 3
            rows.forEach(([ a, up, f ], i) =>
            {
                down += i ? Math.hypot(a - rows[i - 1][0], up - rows[i - 1][1]) : 0
                for(let k = 0; k <= 4; k++)
                {
                    const side = k / 2 - 1, b = aside * (i < 7 ? 1 : 1.1) + side * half * (i > 6 ? 1.9 : 0.85 + i * 0.05), back = a + (1 - side * side) * - 0.35
                    position.push(fx + ux * back - uz * b, fy + up, fz + uz * back + ux * b)
                    flow.push(side * 0.8, down, f)
                    ways.push([ - ux, - uz, 1 ])
                    if(i && k)
                    {
                        const q = start + (i - 1) * 5 + k - 1, r = q + 5
                        index.push(q, r, q + 1, q + 1, r, r + 1)
                    }
                }
            })
        }
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
        geometry.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 3))
        geometry.setIndex(index)
        const stones = data.plants.mossRock.concat(data.plants.stone).filter(([ x, z ]) => river.some(([ rx, rz ]) => Math.hypot(x - rx, z - rz) < 5)).map(([ x, z, , scale ]) => [ x, z, scale * 0.9 ])
        finishWater(this, geometry, { stones, getWay: (i) => ways[i] })
        // What falls has nothing below it that it could be shallow over
        const { deep } = geometry.attributes, first = river.length * (ACROSS + 1)
        for(let i = first; i < deep.count; i++)
            flow[i * 3 + 2] > 0.2 && deep.setX(i, Math.max(1.2, deep.getX(i)))
        const mesh = new THREE.Mesh(geometry, getRiverMaterial({ tones: [ [ 0.03, 0.12, 0.115 ], [ 0.2, 0.36, 0.3 ], [ 0.92, 0.97, 0.98 ] ], clear: 1.7 }))
        mesh.frustumCulled = false
        this.group.add(mesh)
        this.setSky()
    }

    // The mountains around the valley, and the sky over them. They go with the eye, and the mist lies between them
    setSky()
    {
        const { fog, lighting, noises, quality: { isMobile } } = this.game, count = 200, position = [], tone = [], index = [], colour = new THREE.Color()
        for(const [ row, [ far, high, rough, paint, mist ] ] of RIDGES.entries())
        {
            const from = position.length / 3
            for(let i = 0; i <= count; i++)
            {
                const a = i / count * Math.PI * 2, n = row * 7.3
                const top = 7 + high * (0.42 + 0.26 * Math.sin(a * 3 + n) + 0.17 * Math.sin(a * 7 + n * 2) + 0.15 * Math.abs(Math.sin(a * rough * 2.5 + n))) + Math.abs(Math.sin(a * 41 + n)) * 0.7 * (row < 2 ? 1 : 0.3)
                for(const [ y, share ] of [ [ - 45, 1 ], [ 2, 0.96 ], [ top, mist ] ])
                {
                    position.push(Math.cos(a) * far, y, Math.sin(a) * far)
                    colour.set(paint)
                    tone.push(colour.r, colour.g, colour.b, share)
                }
                if(i < count)
                    for(const k of [ 0, 1 ])
                        index.push(...[ 0, 1, 3, 3, 1, 4 ].map(v => from + i * 3 + k + v))
            }
        }
        const geometry = new THREE.BufferGeometry(), material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false })
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
        geometry.setAttribute('tone', new THREE.Float32BufferAttribute(tone, 4))
        // The furthest first
        const each = index.length / RIDGES.length
        geometry.setIndex(RIDGES.map((_, i) => index.slice((RIDGES.length - 1 - i) * each, (RIDGES.length - i) * each)).flat())
        this.shown = uniform(0)
        material.outputNode = Fn(() =>
        {
            const look = attribute('tone', 'vec4'), way = positionWorld.sub(cameraPosition).normalize().toVar(), at = vec3(way.x, way.z, way.y).mul(3.1)
            // Forest on them: tops in the sun, folds in the shade
            const wood = texture(noises.perlin, at.xz.add(at.y).mul(0.9)).r.toVar(), fine = isMobile ? float(0.5) : texture(noises.perlin, at.yz.mul(5.3).add(at.x.mul(3.1))).r
            const base = look.rgb.mul(wood.mul(0.9).add(fine.mul(0.5)).add(0.42)).mul(lighting.colorUniform).mul(1.15).mul(dim.mul(0.82).oneMinus()).toVar()
            const haze = mix(fog.color, vec3(1, 0.86, 0.62), way.dot(lighting.directionUniform).clamp(0, 1).pow(3).mul(0.4).mul(dim.oneMinus()).mul(cover.oneMinus()))
            return vec4(mix(base, haze, max(look.w, cover.mul(0.85), dim.mul(0.4))), this.shown)
        })()
        // The sky: a dome that is drawn before everything
        const dome = this.dome = new THREE.Mesh(new THREE.SphereGeometry(197, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.56), new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false }))
        dome.material.outputNode = Fn(() =>
        {
            const way = positionWorld.sub(cameraPosition).normalize().toVar()
            return vec4(mix(fog.color, getSky(way, isMobile), smoothstep(- 0.01, 0.13, way.y)), this.shown)
        })()
        dome.renderOrder = - 2
        dome.frustumCulled = dome.visible = false
        this.game.scene.add(dome)
        this.sky = new THREE.Mesh(geometry, material)
        this.sky.renderOrder = - 1
        this.sky.frustumCulled = this.sky.visible = false
        this.game.scene.add(this.sky)
    }

    // Four lines from pole to pole, from the village up to the bamboo. They hang through as far as such lines do
    setWires()
    {
        const poles = getPlaces('japan', data, (x, z) => this.sample(x, z)).filter(({ part }) => part === 'pole').sort((a, b) => a.metres - b.metres), pieces = []
        const hold = ({ x, y, z, angle }, across, high) => new THREE.Vector3(x + Math.cos(angle) * across, y + high, z - Math.sin(angle) * across)
        for(const [ i, from ] of poles.slice(0, - 1).entries())
        {
            const to = poles[i + 1], isTurned = Math.cos(from.angle - to.angle) < 0
            for(const [ across, high ] of [ [ - 0.95, 7.6 ], [ 0.95, 7.6 ], [ - 0.65, 7 ], [ 0.65, 7 ] ])
            {
                const a = hold(from, across, high), b = hold(to, isTurned ? - across : across, high), long = a.distanceTo(b), sag = long * long * 0.00042
                const line = Array.from({ length: 9 }, (_, k) => new THREE.Vector3().lerpVectors(a, b, k / 8).add(new THREE.Vector3(0, - 4 * sag * (k / 8) * (1 - k / 8), 0)))
                pieces.push(part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), 8, 0.016, 3), '#1d1f21'))
            }
        }
        const mesh = new THREE.Mesh(withTint(mergeGeometries(pieces)), this.material)
        mesh.name = 'wires'
        this.group.add(mesh)
    }

    // Wooden boards with the names in Japanese and in English, white ones that warn. All of them are two meshes
    async setBoards()
    {
        const { japanSigns } = await this.game.resourcesLoader.load([ [ 'japanSigns', 'japan/signs.webp?cb=1', 'texture', (resource) => { resource.colorSpace = THREE.SRGBColorSpace; resource.anisotropy = 4 } ] ])
        const faces = [], woods = [], { points } = data
        for(const [ metres, side, cell ] of BOARDS)
        {
            const i = Math.floor(metres / 3), [ ax, az, ay ] = points[i], [ bx, bz ] = points[i + 1], long = Math.hypot(bx - ax, bz - az), x = ax - (bz - az) / long * side * 5.2, z = az + (bx - ax) / long * side * 5.2
            // Towards those who come, and a little towards the road
            const y = Math.min(this.sample(x, z), ay + 1.2), turn = Math.atan2(ax - bx, az - bz) - side * 0.3, group = new THREE.Matrix4().makeRotationY(turn).scale(new THREE.Vector3(1.25, 1.25, 1.25)).setPosition(x, y, z)
            const face = new THREE.PlaneGeometry(1, 2).translate(0, 1.95, 0.05), at = face.attributes.uv
            for(let k = 0; k < at.count; k++)
                at.setXY(k, (cell % 5 + at.getX(k)) / 5, (1 - Math.floor(cell / 5) + at.getY(k)) / 2)
            faces.push(face.applyMatrix4(group))
            for(const [ w, h, d, px, py ] of [ [ 0.1, 3.3, 0.1, - 0.56, 1.35 ], [ 0.1, 3.3, 0.1, 0.56, 1.35 ], [ 1.04, 2.04, 0.06, 0, 1.95 ], [ 1.42, 0.07, 0.34, 0, 3.05 ] ])
                woods.push(part(new THREE.BoxGeometry(w, h, d), '#4a3222', [ px, py, 0 ]).applyMatrix4(group))
            this.collide([ [ x, y - 0.3, z, 1.5, 4, 0.14, turn ] ])
        }
        const face = new THREE.Mesh(mergeGeometries(faces), Worlds.boardMaterial(japanSigns, 0.9)), wood = new THREE.Mesh(withTint(mergeGeometries(woods)), this.material)
        face.name = wood.name = 'boards'
        this.group.add(face, wood)
    }

    setEnd()
    {
        this.setWires()
        this.setBoards().catch((error) => { this.game.core.errors.add('boards', error) })
        this.tunnels = new Bores(this)
        this.errands = new Relay(this)
        const [ x, z, y ] = data.points[7], next = data.points[9], angle = Math.atan2(z - next[1], next[0] - x)
        this.addBoard(7.4, 1.4, 1024, (c, w, h) =>
        {
            c.fillStyle = '#2a211c'
            c.fillRect(0, 0, w, h)
            c.textAlign = 'center'
            c.textBaseline = 'middle'
            c.fillStyle = '#ffffff'
            c.font = '700 124px "Amatic SC", sans-serif'
            c.fillText('Japan Expedition', w * 0.32, h / 2 + 4)
            c.fillStyle = '#ff8a3c'
            c.font = '700 74px "Amatic SC", sans-serif'
            c.fillText('12 km to the clouds', w * 0.8, h / 2 + 4)
        }, { position: [ x - Math.cos(angle) * 0.2, y + 7.2, z + Math.sin(angle) * 0.2 ], rotation: [ 0, angle - Math.PI / 2, 0 ] })
    }

    // Between the stems and trunks beside the road, the closest ones to the eye. The list is made anew every few metres
    setShafts(eye)
    {
        const spots = this.spots ??= [ 'grove', 'grove2', 'cedar', 'maple' ].flatMap(kind => (data.plants[kind] ?? []).filter((_, i) => i % (kind === 'cedar' ? 5 : 3) === 0)).map(([ x, z ]) => { const at = this.at(x, this.sample(x, z), z); return [ at.x + 1.6, at.y, at.z + 1.6, 9 + Math.abs(x * 7.3 + z) % 5 ] })
        const most = this.game.quality.isMobile ? 7 : 18
        if(!this.shafts)
        {
            this.shafts = buildShafts(Array.from({ length: most }, () => [ 0, - 90, 0, 1 ]))
            this.game.scene.add(this.shafts)
        }
        if(this.shaftEye && Math.hypot(this.shaftEye.x - eye.x, this.shaftEye.z - eye.z) < 7)
            return
        this.shaftEye = { x: eye.x, z: eye.z }
        const near = [], place = this.shafts.geometry.attributes.place
        for(const spot of spots)
        {
            const away = Math.hypot(spot[0] - eye.x, spot[2] - eye.z)
            away < 52 && near.push([ away, spot ])
        }
        near.sort((a, b) => a[0] - b[0])
        const step = Math.max(1, Math.floor(near.length / most))
        for(let i = 0; i < most; i++)
            place.array.set(near[i * step]?.[1] ?? [ 0, - 90, 0, 1 ], i * 4)
        place.needsUpdate = true
    }

    arrive() { this.errands.arrive() }

    show(isShown)
    {
        super.show(isShown)
        if(!isShown)
        {
            this.sky.visible = this.dome.visible = false
            this.shafts && (this.shafts.visible = false)
            this.game.lighting.low = this.game.view.chase.scenic = 0
        }
    }

    update(delta)
    {
        super.update(delta)
        this.tunnels.update(delta)
        this.errands.update(delta)
        const { view: { camera: { position: { x, y, z } }, place: eye }, plane, world: { effects, trail } } = this.game
        this.sky.visible = this.mood > 0.05 && !plane.isShown && this.tunnels.cover < 0.98
        this.sky.position.set(x, clamp(y - 26, - 4, 70) * 0.94, z)
        this.dome.visible = this.sky.visible
        if(this.sky.visible)
            this.setShafts(eye)
        this.shafts && (this.shafts.visible = this.sky.visible && dim.value < 0.9 && cover.value < 0.95)
        this.dome.position.set(x, y, z)
        this.shown.value = this.mood * (1 - this.tunnels.cover)
        dim.value = trail?.dark ?? 0
        cover.value = clamp(Math.max((trail?.hazards.rain ?? 0) * 0.9, (this.game.climate?.amounts.rain ?? 0) * 0.85), 0, 1)
        this.game.lighting.low = this.mood
        this.game.view.chase.scenic = this.mood * (1 - this.tunnels.cover)
        // Spray where the water breaks
        const [ fx, fz, fy ] = data.fall, fall = this.fall ??= this.at(fx + this.out[0] * 2, fy + 0.4, fz + this.out[1] * 2)
        this.spray = (this.spray ?? 0) - delta
        if(this.spray < 0 && fall.distanceToSquared(eye) < 5200)
        {
            this.spray = 0.07
            effects.emit('splash', fall.x + (Math.random() - 0.5) * 8, fall.y, fall.z + (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 2, 2 + Math.random() * 3, (Math.random() - 0.5) * 2, 2.4)
        }
    }
}
