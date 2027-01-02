import * as THREE from 'three/webgpu'
import { attribute, normalWorldGeometry, positionLocal, positionView, texture, uv, varying, vec3, vertexColor } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { addTrees, buildTree } from '../World/WildTrees.js'
import { getBend, getTouch } from '../World/Bend.js'
import { sendPicture } from '../World/Wild.js'
import { getPlaces, isCleared } from '../World/Landmarks.js'
import { loadPicture } from '../utilities/picture.js'

/**
 * The plants of the Dead Zone, made by scripts/deadtrees.py: bough by bough on cards of one picture, so that all of them, wood and needles, are one material.
 * The trees at the road are those of data/deadzone.json, solid, and with the anchors for a winch. Behind them stands a whole forest, see Woods below
 */
const picture = Object.assign(new THREE.Texture(), { flipY: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, colorSpace: THREE.SRGBColorSpace })
let loading = null, material = null
export const loadWoods = () => loading ??= Promise.all([ addTrees('terrain/dead-trees.bin?cb=1', 'dead_'), (async () =>
{
    const { isMobile } = Game.getInstance().quality
    picture.anisotropy = isMobile ? 1 : 4
    picture.image = await loadPicture(`terrain/dead-trees${isMobile ? '-small' : ''}.webp?cb=1`)
    picture.needsUpdate = true
    await sendPicture(picture)
})() ]).catch((error) => { loading = null; throw error })

export const getPlantMaterial = () =>
{
    if(material)
        return material
    const game = Game.getInstance(), leaf = texture(picture, uv()), top = varying(normalWorldGeometry.y).smoothstep(- 0.2, 0.9), far = positionView.z.negate()
    // Small pictures lose the thin parts of a bough: the further away, the less it takes to be there
    const edge = far.smoothstep(8, 60).mul(- 0.24).add(0.44)
    material = new MeshDefaultMaterial({
        colorNode: vertexColor().rgb.mul(vec3(0.84, 0.92, 1.06)).mul(attribute('tint', 'vec3')).mul(leaf.rgb).mul(top.mul(0.4).add(1)),
        normalNode: varying(normalWorldGeometry).normalize(),
        alphaNode: leaf.a.sub(edge).mul(far.smoothstep(0.9, 2.6).mul(1.2).sub(0.1)),
        side: THREE.DoubleSide, shadowSide: THREE.DoubleSide, hasWater: false, hasLightBounce: false, isTurned: false
    })
    const sway = game.wind.offsetNode(positionLocal.xz.mul(0.6)).mul(attribute('sway', 'float')), bent = getBend(positionLocal.xz), push = bent.zw.mul(0.62).add(bent.xy.mul(0.2)).mul(getTouch(positionLocal.y)).mul(attribute('sway', 'float').smoothstep(0, 0.3))
    material.positionNode = positionLocal.add(vec3(sway.x.add(push.x), sway.length().mul(- 0.25).sub(push.length().mul(0.45)), sway.y.add(push.y)))
    material.maskShadowNode = texture(picture, uv()).a.greaterThan(0.42)
    return material
}

const CELL = 32, STEP = 3.5, NEAR = [ 30, 17 ], MOST = { full: 150, far: 3200, low: 420 }
const hash = (x, z, n) => { const v = Math.sin(x * 127.1 + z * 311.7 + n * 74.7) * 43758.5453; return v - Math.floor(v) }
const noise = (x, z, n) =>
{
    const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b)
    return (hash(i, j, n) * (1 - u) + hash(i + 1, j, n) * u) * (1 - v) + (hash(i, j + 1, n) * (1 - u) + hash(i + 1, j + 1, n) * u) * v
}
// How thick the forest is, and how much of it is birch, at a metre of the road: gate, wood, railway, town, canyon, platform
const THICK = [ [ 0, 0.55, 0.3 ], [ 1900, 0.75, 0.3 ], [ 2400, 1, 0.22 ], [ 4900, 1, 0.3 ], [ 5600, 0.8, 0.4 ], [ 7900, 0.75, 0.35 ], [ 8500, 0.6, 0.45 ], [ 10800, 0.6, 0.4 ], [ 11500, 0.9, 0.12 ], [ 13900, 0.8, 0.12 ], [ 14600, 0.6, 0.35 ], [ 17000, 0.5, 0.35 ] ]
const getThick = (metre) =>
{
    const k = Math.max(1, THICK.findIndex(([ at ]) => at >= metre)), [ a, from, own ] = THICK[k - 1], [ b, to, next ] = THICK[k], t = Math.min(1, Math.max(0, (metre - a) / (b - a)))
    return [ from + (to - from) * t, own + (next - own) * t ]
}
const TREES = [ 'fir', 'fir2', 'pine', 'birch' ], LOW = [ 'sapling', 'fern', 'heath', 'shrub' ]
// What lies under the trees, and the tree itself: how steep the ground may be
const STEEP = 1.25, LEDGE = 2.4

/**
 * The forest behind the trees at the road: as far as one sees through the mist, and only there. It is laid in squares around the eye, each always the same.
 * Close ones are whole trees, all others two crossed pictures of them. None can be reached by a car on the road, so they are not in the physics, like
 * the trees of the other lands that stand as far from it
 */
export class Woods
{
    constructor(land)
    {
        this.land = land
        this.game = Game.getInstance()
        this.cells = new Map()
        this.places = getPlaces(land.item.name, land.spec.data, (x, z) => land.sample(x, z))
        this.object = new THREE.Object3D()
        this.last = new THREE.Vector3(Infinity, 0, 0)
        this.look = new THREE.Vector3()
        const { isMobile } = this.game.quality, make = (name, most, isLow) =>
        {
            const geometry = buildTree(`dead_${name}`).wood, tint = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3).setUsage(THREE.DynamicDrawUsage)
            geometry.setAttribute('tint', tint)
            const mesh = new THREE.InstancedMesh(geometry, getPlantMaterial(), most)
            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
            mesh.frustumCulled = mesh.visible = false
            mesh.receiveShadow = !name.endsWith('_far')
            mesh.castShadow = !isMobile && !isLow && !name.endsWith('_far')
            mesh.name = `woods ${name}`
            land.game.scene.add(mesh)
            land.extras.push(mesh)
            return { mesh, tint, most, count: 0 }
        }
        this.full = TREES.map(name => make(name, MOST.full))
        this.far = TREES.map(name => make(`${name}_far`, MOST.far))
        this.low = LOW.map(name => make(name, MOST.low, true))
    }

    // One square of the forest: where a tree stands, as the matrices of its instances
    grow(ci, cj)
    {
        const { land, object } = this, { data, half, rows } = land.spec, { STEP: GRID } = land.steps, x0 = ci * CELL, z0 = cj * CELL
        const cell = { middle: land.at(x0 + CELL / 2, 0, z0 + CELL / 2), kinds: TREES.map(() => []), low: LOW.map(() => []) }
        if(Math.max(Math.abs(x0 + CELL / 2), Math.abs(z0 + CELL / 2)) > half - 40)
            return cell
        let best = Infinity, metre = 0
        for(let i = 0; i < data.points.length; i += 4)
        {
            const away = (data.points[i][0] - x0 - CELL / 2) ** 2 + (data.points[i][1] - z0 - CELL / 2) ** 2
            if(away < best)
                [ best, metre ] = [ away, i * 3 ]
        }
        const [ thick, pale ] = getThick(metre), reach = (CELL + 14) ** 2, mid = (x, z) => (x - x0 - CELL / 2) ** 2 + (z - z0 - CELL / 2) ** 2 < reach
        const wet = data.waters.flatMap(({ points = [], half: wide }) => points.filter(([ x, z ]) => mid(x, z)).map(([ x, z ]) => [ x, z, wide + 2.5 ])).concat(data.pools.filter(([ x, z ]) => mid(x, z)).map(([ x, z, , wide ]) => [ x, z, wide + 1 ]))
        const isFree = (x, z) =>
        {
            const u = Math.round((x + half) / GRID), v = Math.round((z + half) / GRID)
            return Math.min(land.trail.away[v * rows + u], land.trail.away[v * rows + u + 1], land.trail.away[v * rows + u - 1], land.trail.away[(v + 1) * rows + u], land.trail.away[(v - 1) * rows + u])
        }
        const put = (list, x, y, z, turn, size, high, lean) =>
        {
            object.position.copy(land.at(x, y, z))
            object.rotation.set(lean * Math.cos(turn), turn, lean * Math.sin(turn))
            object.scale.set(size, size * high, size)
            object.updateMatrix()
            const tone = 0.72 + hash(x, z, 21) * 0.5, dry = hash(x, z, 22)
            list.push({ matrix: object.matrix.toArray(), x: object.position.x, y: object.position.y, z: object.position.z, tint: [ tone * (0.94 + dry * 0.2), tone, tone * (1.06 - dry * 0.16) ] })
        }
        const n = Math.floor(CELL / STEP)
        for(let i = 0; i < n; i++)
            for(let j = 0; j < n; j++)
            {
                const gx = ci * n + i, gz = cj * n + j, x = x0 + (i + hash(gx, gz, 1)) * CELL / n, z = z0 + (j + hash(gx, gz, 2)) * CELL / n, free = isFree(x, z)
                if(free < 5 || wet.some(([ wx, wz, wide ]) => (wx - x) ** 2 + (wz - z) ** 2 < wide * wide))
                    continue
                const y = land.sample(x, z), steep = Math.hypot(land.sample(x + 1, z) - land.sample(x - 1, z), land.sample(x, z + 1) - land.sample(x, z - 1)) / 2, patch = noise(x / 34, z / 34, 5) * 0.65 + noise(x / 11, z / 11, 6) * 0.35
                // Clearings with bushes and grass between groups of trees
                const want = thick * Math.min(1, Math.max(0, (patch - 0.24) * 3.4))
                if(steep < 1.1 && !isCleared(land.item.name, this.places, 'fern', x, z))
                    for(let k = 0; k < 2; k++)
                    {
                        const lx = x + (hash(gx, gz, 31 + k) - 0.5) * 3, lz = z + (hash(gx, gz, 33 + k) - 0.5) * 3, pick = hash(gx, gz, 35 + k)
                        if(pick > 0.78 || isFree(lx, lz) < 4.6)
                            continue
                        const kind = pick < 0.07 ? 0 : pick < 0.34 ? 1 : pick < 0.66 ? 2 : 3
                        put(cell.low[kind], lx, land.sample(lx, lz) - 0.03, lz, hash(gx, gz, 37 + k) * 6.283, 0.6 + hash(gx, gz, 39 + k) * 0.7, 1, 0)
                    }
                if(free < 9 || hash(gx, gz, 3) > want || steep > (free > 24 ? LEDGE : STEEP) || steep > STEEP && hash(gx, gz, 13) < (steep - STEEP) * 0.55 || isCleared(land.item.name, this.places, 'fir', x, z))
                    continue
                const own = hash(gx, gz, 4), isPale = own < pale * (0.4 + 1.3 * noise(x / 21, z / 21, 7)), kind = isPale ? 3 : own > 0.84 ? 2 : hash(gx, gz, 8) < 0.45 ? 1 : 0, age = hash(gx, gz, 9)
                put(cell.kinds[kind], x, y - 0.1 - steep * 0.25, z, hash(gx, gz, 10) * 6.283, 0.62 + age ** 1.7 * 1.05, 0.9 + hash(gx, gz, 11) * 0.28, (hash(gx, gz, 12) - 0.5) * (age > 0.94 ? 0.3 : 0.07))
            }
        return cell
    }

    update()
    {
        const { game, land } = this, { camera: { position: eye, matrixWorld } } = game.view, far = Math.min(game.fog.far.value + 6, 200), local = land.origin.x - eye.x, along = land.origin.z - eye.z
        const ci = Math.floor(local / CELL), cj = Math.floor(along / CELL), most = Math.ceil(far / CELL)
        let budget = this.cells.size ? 3 : 24, isNew = false
        for(let ring = 0; ring <= most && budget > 0; ring++)
            for(let i = - ring; i <= ring && budget > 0; i++)
                for(let j = - ring; j <= ring && budget > 0; j += Math.abs(i) === ring ? 1 : ring * 2 || 1)
                {
                    const key = (ci + i + 512) * 2048 + cj + j + 512
                    if(this.cells.has(key) || Math.hypot(i, j) * CELL > far + CELL)
                        continue
                    this.cells.set(key, this.grow(ci + i, cj + j))
                    isNew = true
                    budget--
                }
        const look = this.look.set(- matrixWorld.elements[8], 0, - matrixWorld.elements[10]).normalize()
        this.turned ??= look.clone()
        if(!isNew && eye.distanceToSquared(this.last) < 4 && look.dot(this.turned) > 0.9965 && this.share === game.load.step.small)
            return
        this.last.copy(eye)
        this.turned.copy(look)
        this.share = game.load.step.small
        this.pack(eye, look, far)
    }

    pack(eye, look, far)
    {
        const { game: { quality: { isMobile }, view: { camera } } } = this, near = NEAR[isMobile ? 1 : 0], all = [ ...this.full, ...this.far, ...this.low ], back = far + CELL * 3
        for(const item of all)
            item.count = 0
        // Half of what the camera sees across, and some room for a turn
        const wide = Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) + 0.16, cos = Math.cos(Math.min(1.5, wide)), put = (item, place) =>
        {
            if(item.count >= item.most)
                return
            item.mesh.instanceMatrix.array.set(place.matrix, item.count * 16)
            item.tint.array.set(place.tint, item.count * 3)
            item.count++
        }
        const sorted = []
        for(const [ key, cell ] of this.cells)
        {
            const dx = cell.middle.x - eye.x, dz = cell.middle.z - eye.z, away = Math.hypot(dx, dz)
            if(away > back)
                this.cells.delete(key)
            else if(away < far + CELL * 0.7 && (away < CELL * 1.6 || (dx * look.x + dz * look.z) / away > Math.cos(Math.min(3, wide + 23 / away))))
                sorted.push([ away, cell ])
        }
        sorted.sort((a, b) => a[0] - b[0])
        for(const [ away, cell ] of sorted)
        {
            const isClose = away < near + CELL
            cell.kinds.forEach((list, kind) =>
            {
                for(const place of list)
                {
                    const dx = place.x - eye.x, dz = place.z - eye.z, d = Math.hypot(dx, dz)
                    if(d > far || d > 14 && (dx * look.x + dz * look.z) / d < cos)
                        continue
                    put((isClose && d < near ? this.full : this.far)[kind], place)
                }
            })
            if(away < near * 1.5 + CELL)
                cell.low.forEach((list, kind) =>
                {
                    for(const place of list)
                    {
                        const dx = place.x - eye.x, dz = place.z - eye.z, d = Math.hypot(dx, dz)
                        if(d < near * 1.5 && (d < 8 || (dx * look.x + dz * look.z) / d > cos))
                            put(this.low[kind], place)
                    }
                })
        }
        for(const { mesh, tint, count } of all)
        {
            mesh.count = count
            mesh.visible = count > 0
            if(!count)
                continue
            for(const own of [ mesh.instanceMatrix, tint ])
            {
                own.clearUpdateRanges()
                own.addUpdateRange(0, count * own.itemSize)
                own.needsUpdate = true
            }
        }
    }

    hide()
    {
        for(const { mesh } of [ ...this.full, ...this.far, ...this.low ])
            mesh.visible = false
        this.cells.clear()
        this.last.x = Infinity
    }
}
