import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, Fn, mix, normalWorldGeometry, positionWorld, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { Land, smooth } from './Land.js'
import { JapanAnimals } from './JapanAnimals.js'
import { NEIGHBOURS, PLACES, Relay } from './Relay.js'
import { Bores } from './Bores.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { getPlaces } from '../World/Landmarks.js'
import { part } from '../World/Props.js'
import { withTint, Worlds } from './Worlds.js'
import { props } from './japanProps.js'
import { buildLeaves, buildMist, getFallMaterial } from './japanFalls.js'
import { Flowers } from './japanFlowers.js'
import { buildShafts, car, cover, dim, getCulms, getGround, getLeaves, getMossStones, getSky, fitLook, getSize, loadLook, releaseLook } from './japanLook.js'
import { FADE, flash, haze, high, repaint, tone } from './japanPaint.js'
import { getTone } from '../../data/japanAir.js'
import { addCherries, buildNear, getCedar, getLamps, getShade, getThickets, turnBoughs } from '../../data/japanPlants.js'
import { sendPicture } from '../World/Wild.js'
import { addTrees } from '../World/WildTrees.js'
import { getScanMaterial, getWoodMaterial } from '../World/Scans.js'
import { addPool, finishWater } from '../World/River.js'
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
// Cherry trees, boughs over the road and bushes on the slopes, see data/japanPlants.js
data.plants = turnBoughs(addCherries(data.plants), data.points)
data.plants.thicket = getThickets(data.points, [ ...data.pools, ...data.river, data.fall, ...data.ways.flatMap(({ points }) => points) ])
// Broken rock stands around the falls, on both sides of the water and behind it. Out of reach of the road, so nobody runs into it
{
    const [ x, z, , , , ux, uz ] = data.fall
    data.plants.fallRock = [ [ - 1, - 11, 2.6 ], [ 1.5, - 8.6, 1.7 ], [ 0.5, 8.4, 2.3 ], [ - 1.5, 11.6, 2.9 ], [ 3.4, 11, 1.4 ], [ 6, - 12, 1.5 ], [ - 3.5, - 7.4, 3 ], [ - 3.5, 8.6, 3.1 ], [ - 7, - 6.6, 2 ], [ - 7.4, 6.6, 2.1 ], [ - 1.4, - 2.4, 1.6 ], [ - 1.2, 2.7, 1.5 ], [ - 3.2, 0.2, 2.6 ], [ 3, - 14, 2.1 ], [ 2, 15, 2.2 ] ].map(([ out, side, scale ], i) => [ x + ux * out - uz * side, z + uz * out + ux * side, i * 2.3, scale ])
}
const COLOURS = { grass: [ '#40582c', '#6b7a38', '#6a5230' ], earth: [ '#4b3828', '#86694c' ], mud: [ '#33241a', '#6b4d36' ], rock: [ '#4a4d4c', '#959892' ], sand: '#85786a', litter: [ '#3a1e12', '#b0602c' ] }
// Which cell of japan/signs.webp stands where: [ metres, side, cell ]. The names where the stages start, the warnings before what they warn of
const BOARDS = [ [ 34, 1, 0 ], [ 1524, 1, 1 ], [ 3524, - 1, 2 ], [ 5026, 1, 3 ], [ 7026, - 1, 4 ], [ 10026, 1, 5 ], [ 8276, - 1, 6 ], [ 2812, 1, 7 ], [ 3988, - 1, 7 ], [ 7878, 1, 7 ], [ 1068, - 1, 8 ], [ 10136, 1, 8 ], [ 4392, 1, 9 ], [ 5372, - 1, 9 ] ]
const MIST = '#a2d2f0', FAR = '#6aaede'

/**
 * The Japan Expedition: twelve kilometres from a mill village through bamboo, past the falls, along an old railway and through cedars up to a
 * relay station over the clouds. A made-up valley, a square of its own far outside of the other lands, see data/lands.js. Made by
 * scripts/japan.py. The rules are those of World/Trail.js
 */
export default class Japan extends Land
{
    constructor(worlds, item)
    {
        const small = [ 'fern', 'thicket', 'azalea', 'bracken', 'sasa', 'sedge', 'pampas', 'pebbles', 'stone', 'marker', 'ring' ], trees = [ 'cedar', 'cedar2', 'broadleaf', 'maple', 'maple2', 'cherry', 'lowpine' ], solid = [ ...trees, 'boulder', 'mossRock' ]
        super(worlds, item, {
            origin: [ JAPAN.x, JAPAN.y, JAPAN.z ], rows: 1291, half: JAPAN.half, chunks: 43, files: { heights: 'japan/heights.bin?cb=3', trail: 'japan/trail.png?cb=2', soils: 'japan/soils.png?cb=2' },
            data, soils: SOILS, props, small, solid, sunk: [ ...solid, 'fallRock', 'grove', 'grove2' ], colours: COLOURS, materials: { leaves: getLeaves, culm: getCulms, stone: getMossStones }, dry: 0.2,
            grass: { colours: [ '#2c8440', '#7cc03c' ], size: 0.8, dense: [ 0.16, 0.42 ], shore: [ 0.8, 2.6 ], tint: 1.05 }
        }, {
            fog: { a: MIST, b: FAR, near: 62, far: 212 },
            light: { strength: 1, lightColor: new THREE.Color('#fff0cc'), lightIntensity: 1.5, shadowColor: new THREE.Color('#6f90ad') }
        })
        const turn = ([ x, z, y ]) => [ JAPAN.x - x, JAPAN.z - z, y + JAPAN.y ]
        this.ways = data.ways.map(({ name, from, to, points }) => ({ name, from, to, points: points.map(turn), part: [ 'Old gravel', from, to ] }))
    }

    loadMore()
    {
        return Promise.all([ addTrees('japan/plants.bin?cb=6'), loadLook() ])
    }

    // Out of sight for a while: what it looks like leaves the memory of the card, everything else stays. Until it is back nobody sees it, and
    // for everybody else it is a land that is not there yet
    rest()
    {
        this.isResting = true
        releaseLook()
        // These two keep their file, and are sent again with the first picture that shows them
        this.trailTexture.dispose()
    }

    get size()
    {
        return getSize()
    }

    async wake()
    {
        await loadLook()
        await sendPicture(this.trailTexture)
        this.isResting = false
    }

    setAnimals()
    {
        this.animals = new JapanAnimals(this)
        this.extras.push(this.dome, this.flowers.mesh)
    }

    // The painted ground instead of the one of the other lands
    async setGround(rest)
    {
        await super.setGround(rest)
        const { half, origin } = this.spec, p = positionWorld.xz, at = vec2(origin[0], origin[2]).sub(p).add(half).div(half * 2), away = texture(this.trailTexture, at).r.mul(8)
        const { rows } = this.spec, step = half * 2 / (rows - 1), shade = this.shade = new THREE.DataTexture(new Uint8Array(rows * rows * 2), rows, rows, THREE.RGFormat)
        // Red: the shade of crowns, bushes and stones. Green: the light of lanterns and windows
        const dark = getShade(data.plants, { rows, half }), lamps = getLamps(getPlaces('japan', data, (x, z) => this.sample(x, z)), { rows, half })
        // In a tunnel it is dark, and full shade is where no flower grows
        for(const { from, to } of data.tunnels)
            for(const [ x, z ] of data.points.slice(Math.ceil(from / 3), Math.floor(to / 3) + 1))
                for(let j = - 3; j <= 3; j++)
                    for(let i = - 3; i <= 3; i++)
                        dark[(Math.round((z + half) / step) + j) * rows + Math.round((x + half) / step) + i] = 255
        for(let i = 0; i < dark.length; i++)
        {
            shade.image.data[i * 2] = dark[i]
            shade.image.data[i * 2 + 1] = lamps[i]
        }
        shade.minFilter = shade.magFilter = THREE.LinearFilter
        shade.unpackAlignment = 1
        shade.needsUpdate = true
        const material = getGround({ p, away, shade: texture(shade, at.mul((rows - 1) / rows).add(0.5 / rows)).rg, fall: this.at(data.fall[0], 0, data.fall[1]), soil: attribute('soil', 'vec4'), side: normalWorldGeometry })
        for(const { mesh } of this.squares)
            mesh.material = material
        this.flowers = new Flowers(this, { height: this.land, trail: this.trailTexture, shade, rows, half, step })
    }

    // The other plants in the same light: trunks, stones and stumps
    async setPlants(rest)
    {
        await super.setPlants(rest)
        const wood = getWoodMaterial(), scan = getScanMaterial(), painted = new Map([ [ wood, repaint(wood, { warm: [ 1.25, 1.12, 0.95 ], cool: [ 0.9, 1, 1.15 ], hasLevels: true }) ], [ scan, repaint(scan, { warm: [ 1.3, 1.24, 1.15 ], cool: [ 0.95, 1.08, 1.25 ] }) ] ])
        for(const mesh of this.extras)
            painted.has(mesh.material) && (mesh.material = painted.get(mesh.material))
        this.varyCedars()
        this.setLevels()
    }

    // Each cedar a little different, see data/japanPlants.js. The trunk of one beside the road stays as thick as the part a car runs into
    varyCedars()
    {
        const road = buildNear(data.points), turn = new THREE.Matrix4(), stretch = new THREE.Matrix4(), own = new THREE.Matrix4(), axis = new THREE.Vector3()
        for(const type of [ 'cedar', 'cedar2' ])
        {
            const { matrices } = this.trees[type], items = [ ...this.game.culling.items ].filter(item => item.matrices === matrices)
            data.plants[type].forEach(([ x, z ], i) =>
            {
                const [ high, wide, lean, way, ...tone ] = getCedar(x, z, road(x, z)[0] > 9.5), at = i * 16, place = matrices.slice(at + 12, at + 15)
                own.fromArray(matrices, at).setPosition(0, 0, 0).multiply(stretch.makeScale(wide, high, wide)).premultiply(turn.makeRotationAxis(axis.set(Math.cos(way), 0, Math.sin(way)), lean)).setPosition(...place).toArray(matrices, at)
                for(const { attributes: [ { source } ], radii } of items)
                    for(let k = 0; k < 3; k++)
                        source[i * 3 + k] *= tone[k]
                items[0].radii[i] *= Math.max(high, wide)
            })
        }
    }

    // Close by and far away overlap by the metres in which they change over, see japanPaint.js
    setLevels()
    {
        for(const item of this.game.culling.items)
        {
            if(item.zone !== this.item.name)
                continue
            const { meshes, matrices, count, to = 0, from = 0 } = item, metres = to || - from, home = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3)
            for(let i = 0; i < count; i++)
                home.array.set([ matrices[i * 16 + 12], matrices[i * 16 + 14], metres ], i * 3)
            for(const { mesh } of meshes)
                mesh.geometry.setAttribute('home', home)
            item.attributes.push({ attribute: home, source: home.array.slice() })
            to && (item.to = to + FADE)
            from && (item.from = from - FADE)
        }
    }

    // Houses, bridges and lanterns are loaded by themselves, see World/Landmarks.js. They get the light of the land as soon as they are there
    paintLandmarks()
    {
        const { landmarks } = this.game.world, { fog } = this.game
        if(landmarks?.name !== 'japan' || !landmarks.material || landmarks.material === this.painted)
            return
        const plain = landmarks.material, lamp = attribute('color_1', 'vec4').b, base = attribute('color', 'vec4').rgb
        this.painted = landmarks.material = repaint(plain, {
            warm: [ 1.42, 1.28, 1.05 ], cool: [ 1.12, 1.16, 1.3 ],
            glowNode: base.mul(vec3(1.25, 0.95, 0.6)).mul(lamp).mul(landmarks.night.max(cover.mul(0.5)).mul(2.4).add(0.35)).mul(fog.strength.oneMinus())
        })
        for(const { mesh } of [ ...landmarks.items, ...landmarks.kit ?? [] ])
            mesh.material === plain && (mesh.material = this.painted)
        // The stone of the portals is dark. The lamps in their mouths shine on it
        for(const { mesh: { geometry }, kind } of landmarks.items)
            if([ 'portal', 'portal2' ].includes(kind) && !geometry.userData.isLit)
            {
                const { position, color, color_1: light } = geometry.attributes, k = kind === 'portal' ? 1.8 : 1.1
                geometry.userData.isLit = true
                for(let i = 0; i < position.count; i++)
                {
                    const away = Math.hypot(Math.abs(position.getX(i)) - 4.3, position.getY(i) - 3.3)
                    for(let c = 0; c < 3; c++)
                        color.setComponent(i, c, Math.min(1, color.getComponent(i, c) * k))
                    light.setZ(i, Math.max(light.getZ(i), Math.max(0, 1 - away / 5) ** 1.6 * 0.42))
                }
                color.needsUpdate = light.needsUpdate = true
            }
        plain.dispose()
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
        const lines = [ [ 0.2, 3.4, 0 ], [ - 4.9, 1.7, 0.8 ], [ 4.7, 1.3, 1.5 ], [ - 7.4, 0.7, 2.1 ] ]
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
        const mesh = new THREE.Mesh(geometry, getFallMaterial())
        mesh.frustumCulled = false
        this.group.add(mesh)
        const [ mx, mz ] = [ - uz, ux ]
        this.mist = buildMist([ [ 3, 0, 1.6, 13 ], [ 5, - 6, 1.9, 11 ], [ 5, 6, 1.4, 11 ], [ 9, - 2, 1, 14 ], [ 2, 1, 6, 12 ], [ 12, 7, 0.9, 12 ] ].map(([ out, side, up, size ]) => { const at = this.at(fx + ux * out + mx * side, fy + up, fz + uz * out + mz * side); return [ at.x, at.y, at.z, size ] }))
        this.game.scene.add(this.mist)
        this.leaves = buildLeaves(this.game.quality.isMobile ? 40 : 110)
        this.game.scene.add(this.leaves.mesh)
        this.setSky()
    }

    // The painted sky with its mountains, see japanPaint.js. It goes with the eye
    setSky()
    {
        const { fog } = this.game
        this.shown = uniform(0)
        // The sky: a dome that is drawn before everything
        const dome = this.dome = new THREE.Mesh(new THREE.SphereGeometry(197, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.56), new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false }))
        dome.material.outputNode = Fn(() =>
        {
            const way = positionWorld.sub(cameraPosition).normalize().toVar()
            return vec4(mix(fog.color, getSky(way), smoothstep(- 0.16, - 0.06, way.y)), this.shown)
        })()
        dome.renderOrder = - 2
        dome.frustumCulled = dome.visible = false
        this.game.scene.add(dome)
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
        this.flowers.mesh.visible = this.mist.visible = this.leaves.mesh.visible = isShown
        if(!isShown)
        {
            this.dome.visible = false
            this.shafts && (this.shafts.visible = false)
            this.game.lighting.low = this.game.view.chase.scenic = 0
        }
    }

    update(delta)
    {
        super.update(delta)
        this.isShown && !this.game.worlds.isMoving && fitLook()
        this.tunnels.update(delta)
        this.paintLandmarks()
        this.errands.update(delta)
        const { view: { camera: { position: { x, y, z } }, place: eye }, plane, world: { effects, trail } } = this.game
        this.dome.visible = this.mood > 0.05 && !plane.isShown && this.tunnels.cover < 0.98
        if(this.dome.visible)
            this.setShafts(eye)
        this.shafts && (this.shafts.visible = this.dome.visible && dim.value < 0.9 && cover.value < 0.95)
        this.dome.position.set(x, y, z)
        this.flowers.update(eye)
        // Where the car stands, and how close to the ground
        const { physicalVehicle: { position, forward } } = this.game
        car.place.value.set(position.x, position.z)
        car.way.value.set(forward.x, forward.z).normalize()
        car.much.value = clamp(1.9 - (position.y - this.getHeight(position.x, position.z)), 0, 1)
        // Under a roof nothing falls
        const { eye: around, gone } = this.leaves, blow = trail?.hazards.wind ?? 0.1
        around.value.set(x, y, z)
        gone.value.x = (gone.value.x + delta * (0.35 + blow * 4.2)) % 26
        gone.value.y -= delta * (0.65 + blow * 0.5)
        gone.value.z = (gone.value.z + delta * (0.2 + blow * 1.6)) % 26
        this.leaves.mesh.visible = this.dome.visible && this.tunnels.cover < 0.5
        this.shown.value = this.mood * (1 - this.tunnels.cover)
        dim.value = trail?.dark ?? 0
        // A light shower leaves the sky open
        cover.value = clamp(Math.max((trail?.hazards.rain ?? 0) * 0.9, (this.game.climate?.amounts.rain ?? 0) * 0.85), 0, 1) ** 1.5
        // What night, rain and a lightning make of the painted colours. High up the clouds lie below
        tone.value.setRGB(...getTone(dim.value, cover.value, this.toned ??= [ 1, 1, 1 ]))
        flash.value = (this.game.climate?.flash ?? 0) * 0.5
        haze.value = clamp((trail?.hazards.mist ?? 0) * 1.1, 0, 1) * (1 - dim.value * 0.4)
        high.value = smooth(62, 84, y - JAPAN.y)
        this.game.lighting.low = this.mood
        this.game.view.chase.scenic = this.mood * (1 - this.tunnels.cover) * 1.8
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
