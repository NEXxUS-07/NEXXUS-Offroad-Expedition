import * as THREE from 'three/webgpu'
import { float, attribute, cameraPosition, color, Fn, If, max, mix, normalWorldGeometry, positionWorld, sin, texture, time, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { World } from './World.js'
import { buildProp, props } from '../World/Props.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { getExtras, withExtras } from '../World/Obstacles.js'
import { getVariety, ROOM } from '../../data/variety.js'
import { loadBodies } from './bodies.js'
import { buildTree } from '../World/WildTrees.js'
import { GRASS, getLeafMaterial, getRockMaterial, loadPictures, pictures, wildGround } from '../World/Wild.js'
import { buildScan, getScanMaterial, getWoodMaterial, isScanned } from '../World/Scans.js'
import { loadCars } from '../World/Cars.js'
import { JungleGrass } from './JungleGrass.js'
import { getPlaces, isCleared } from '../World/Landmarks.js'
import { clamp } from '../utilities/maths.js'
import { makeGround } from '../../data/ground.js'

// Metres between two heights, and how many of them make one square of the ground
const getSteps = ({ rows, half, chunks }) => ({ STEP: half * 2 / (rows - 1), CELLS: (rows - 1) / chunks })
export const SEA = 3      // Its sea is 3 metres up from the origin
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }

/**
 * A piece of land on the same map as the island: ground, grass, plants and a trail. Worlds.js loads it when the rider comes near.
 * "spec" is { origin, rows, half, chunks, files, data, soils, props, small (no shadow), solid (hard away from the trail too), sunk, colours, grass, end }.
 * Amazon.js and Safari.js say what is special about theirs. The rules are those of World/Trail.js, which takes the trail from here.
 */
export class Land extends World
{
    constructor(worlds, item, spec, settings)
    {
        const { data } = spec, [ x, z ] = data.points[4], [ nextX, nextZ ] = data.points[8]
        super(worlds, item, spec.origin, { spawn: [ x, z, Math.atan2(z - nextZ, nextX - x) ], height: data.points[4][2] + 0.4, depth: 14, isLand: true, progress: 0.07, ...settings })
        this.spec = spec
        this.steps = getSteps(spec)
        this.fires = []
    }

    async build()
    {
        const { STEP } = this.steps
        const { rows: R, half: HALF, origin: ORIGIN, data, files } = this.spec, { name } = this.item
        // Everything that comes over the network is asked for before anything is built: what fails here can simply be done again
        const load = async () =>
        {
            const stop = this.item.stop = new AbortController(), timer = setTimeout(() => { stop.abort(new Error(`The ground of ${name} did not come in a minute`)) }, 60000)
            const response = await fetch(files.heights, { signal: stop.signal }), data = response.ok ? new Uint16Array(await response.arrayBuffer()) : []
            if(data.length < R * R)
                throw new Error(`The ground of ${name} did not load: ${response.status}`)
            clearTimeout(timer)
            return data
        }
        const packed = await load()
        await Promise.all([ this.loadMore(), loadPictures(), loadBodies(name).catch(() => loadBodies(name)).catch((error) => { this.game.core.errors.add('animals', error) }), loadCars(this.game.world.trail?.records.choice.car ?? 'ridge') ])
        const { trailTexture } = await this.game.resourcesLoader.load([ [ 'trailTexture', files.trail, 'texture', (resource) => { resource.flipY = false; resource.generateMipmaps = false; resource.minFilter = THREE.LinearFilter } ] ])
        this.trailTexture = trailTexture
        this.heights = Float32Array.from(packed, value => value / (this.spec.unit ?? 500) - 10)
        this.base = files.soils ? await this.readPicture(files.soils) : null
        // It is built during the ride: a few milliseconds of each picture
        let last = performance.now()
        const rest = async (budget = 4) =>
        {
            const { isMoving, isCovered, isAwaited } = this.worlds, isFree = isMoving || isCovered || isAwaited
            budget &&= isFree ? 14 : budget
            if(performance.now() - last < budget)
                return
            await new Promise(resolve => setTimeout(resolve, isFree ? 0 : 8))
            last = performance.now()
        }
        await this.setShape(rest)
        await this.setGround(rest)
        this.grass = new JungleGrass(this, { land: this.land, trail: this.trailTexture, rows: R, half: HALF, step: STEP, ...this.spec.grass })
        this.extras.push(this.grass.mesh)
        await rest(0)
        await this.setFloor(rest)
        await rest(0)
        this.setWater()
        await rest(0)
        await this.setPlants(rest)
        await rest(0)
        this.setEnd()
        await rest(0)

        // The trail in metres of the whole game
        const turn = ([ x, z, ...rest ]) => [ ORIGIN[0] - x, ORIGIN[2] - z, ...rest ]
        this.points = data.points.map(([ x, z, y ]) => [ ...turn([ x, z ]), y + ORIGIN[1] ])
        data.parts = withExtras(name, data.parts)
        this.game.world.trail.addMap(name, { data, points: this.points, checks: data.checks, anchors: data.anchors.map(([ metres, x, z ]) => [ metres, ...turn([ x, z ]) ]), isRound: false, zones: this.zones ?? null, ways: this.ways ?? null })
        this.setAnimals()
        this.extras.push(...this.animals.meshes)
        for(const child of this.group.children)
        {
            child.updateMatrix()
            child.matrixAutoUpdate = false
        }
    }

    // Models of its own, and one of them: { geometry, material, prop }
    async loadMore() {}

    getModel() { return null }

    // The colours of a small picture as numbers
    async readPicture(url)
    {
        const image = await new THREE.ImageLoader().loadAsync(url), canvas = document.createElement('canvas')
        canvas.width = image.width
        canvas.height = image.height
        const context = canvas.getContext('2d', { willReadFrequently: true })
        context.drawImage(image, 0, 0)
        return context.getImageData(0, 0, image.width, image.height).data
    }

    // Local height
    sample(x, z)
    {
        const { STEP } = this.steps
        const { half: HALF, rows: R } = this.spec
        const u = clamp((x + HALF) / STEP, 0, R - 1.001), v = clamp((z + HALF) / STEP, 0, R - 1.001)
        const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, at = j * R + i, h = this.heights
        return (h[at] * (1 - a) + h[at + 1] * a) * (1 - b) + (h[at + R] * (1 - a) + h[at + R + 1] * a) * b
    }

    getHeight(x, z)
    {
        return this.origin.y + this.sample(this.origin.x - x, this.origin.z - z)
    }

    // For each corner of the ground: metres to the trail and to the river, its slope and its soil. In a worker, else here in small steps
    async setShape(rest)
    {
        const { STEP } = this.steps
        const { rows, half, data, soils, dry = 0.12, isBare = false } = this.spec
        const work = {
            size: { rows, half, step: STEP }, h: this.heights, points: data.points, river: data.river ?? null, streams: data.waters?.filter(({ points }) => points) ?? null, pools: data.pools ?? [], dry, isBare, base: this.base,
            parts: (this.spec.grounds ?? data.parts).map(([ name, from, to ]) => ({ soil: soils[name] ?? (isBare ? null : [ dry, 0 ]), from, to })).filter(({ soil }) => soil)
        }
        let shape = await this.game.core.workers.getGround(work)
        if(!shape)
        {
            const steps = makeGround(work)
            let step = steps.next()
            while(!step.done)
            {
                await rest()
                step = steps.next()
            }
            shape = step.value
        }
        this.trail = shape.trail
        this.river = shape.river
        this.shape = shape
    }

    // In squares, so that those behind the camera or in the mist cost nothing
    async setGround(rest)
    {
        const { STEP, CELLS } = this.steps
        const { rows: R, half: HALF, chunks: CHUNKS, origin: ORIGIN } = this.spec
        const { colours, paint = null } = this.spec
        const h = this.heights, { trail } = this, { soils, normals, land } = this.shape
        this.shape = null
        this.land = new THREE.DataTexture(land, R, R, THREE.RGBAFormat, THREE.HalfFloatType)
        this.land.minFilter = this.land.magFilter = THREE.LinearFilter
        this.land.needsUpdate = true

        const soil = attribute('soil', 'vec4'), p = positionWorld.xz, away = texture(this.trailTexture, vec2(ORIGIN[0], ORIGIN[2]).sub(p).add(HALF).div(HALF * 2)).r.mul(8)
        const colour = paint ? paint({ p, away, soil, side: normalWorldGeometry }) : wildGround({ p, away, wet: soil.x, stone: soil.y, sand: soil.z, colours, side: normalWorldGeometry })
        // The sand of the island where they meet, and the colours of its sea below the water
        const { gradientTexture } = this.game.terrain, y = positionWorld.y
        const { strength } = this.game.fog, share = this.spec.glow ? float(0) : max(soil.w, y.smoothstep(- 0.1, - 0.4))
        const shore = Fn(() =>
        {
            const deep = y.remap(- 0.25, - 1.5, 0, 1).clamp(0, 1)
            const grain = texture(pictures.detail, p.mul(0.23)).rgb
            const beach = texture(gradientTexture, vec2(0, deep.oneMinus())).rgb.mul(mix(vec3(0.62, 0.68, 0.86).mul(grain.g.mul(0.7).add(grain.b.mul(0.35)).add(0.5)), vec3(1), deep)).toVar()
            // A river has no beach: silt and clay, one flood over the other, dark where it is wet
            if(colours?.bands)
            {
                const bed = y.mul(8.5).add(grain.r.mul(1.7)).add(grain.b).sin().mul(0.5).add(0.5), plates = texture(pictures.surface, p.mul(0.27)).b
                const silt = mix(color(colours.bands[0]), color(colours.bands[1]), bed.mul(0.6).add(grain.g.mul(0.5)).clamp(0, 1)).mul(grain.g.mul(0.5).add(plates.mul(0.55)).add(0.3))
                beach.assign(mix(silt, beach.mul(vec3(0.6, 0.55, 0.42)), deep))
            }
            return beach
        })
        // Only what can be seen is worked out: no beach on dry land, and nothing behind the mist
        const ground = Fn(() =>
        {
            const result = vec3(0).toVar()
            If(strength.lessThan(0.996), () =>
            {
                result.assign(colour)
                If(share.greaterThan(0.002), () => { result.assign(mix(result, shore(), share)) })
            })
            return result
        })()
        const material = new MeshDefaultMaterial({ colorNode: ground, hasWater: false, hasLightBounce: false, shadowNode: this.game.wind.cloudNode(p), ...this.spec.fades ? { alphaNode: this.spec.fades() } : {}, ...this.spec.glow?.(soil) })
        const getGlow = this.getGlow?.()

        const side = CELLS + 1, index = []
        for(let j = 0; j < CELLS; j++)
            for(let i = 0; i < CELLS; i++)
            {
                const a = j * side + i, b = a + 1, d = a + side, e = d + 1
                index.push(a, d, b, b, d, e)            // The same diagonal as in the physics
            }
        const indices = new THREE.BufferAttribute(new Uint16Array(index), 1)
        const make = () =>
        {
            const geometry = new THREE.BufferGeometry(), count = side * side
            geometry.setIndex(indices)
            geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
            geometry.setAttribute('normal', new THREE.BufferAttribute(new Int16Array(count * 4), 4, true))
            geometry.setAttribute('soil', new THREE.BufferAttribute(new Uint8Array(count * 4), 4, true))
            const mesh = new THREE.Mesh(geometry, this.groundMaterial ?? material)
            mesh.isGround = true
            mesh.receiveShadow = true
            mesh.matrixAutoUpdate = !this.spec.isLaid
            this.group.add(mesh)
            return mesh
        }
        // Each around its own middle: so the closest is drawn first, and hides the others before they cost anything
        const fill = (mesh, u, v) =>
        {
            const middle = [ (u + 0.5) * CELLS * STEP - HALF, (v + 0.5) * CELLS * STEP - HALF ], { geometry } = mesh, { position: { array: position }, normal: { array: normal }, soil: { array: soil } } = geometry.attributes
            for(let j = 0; j < side; j++)
                for(let i = 0; i < side; i++)
                {
                    const at = (v * CELLS + j) * R + u * CELLS + i, to = (j * side + i) * 3
                    position[to] = (u * CELLS + i) * STEP - HALF - middle[0]
                    position[to + 1] = h[at]
                    position[to + 2] = (v * CELLS + j) * STEP - HALF - middle[1]
                    const item = to / 3 * 4
                    soil[item + 3] = getGlow ? getGlow(position[to] + middle[0], h[at], position[to + 2] + middle[1]) * 255 : trail.away[at] < 8 ? 0 : this.getBeach(position[to] + middle[0], position[to + 2] + middle[1]) * 255
                    for(let k = 0; k < 3; k++)
                    {
                        normal[item + k] = normals[at * 3 + k]
                        soil[item + k] = soils[at * 3 + k]
                    }
                }
            mesh.position.set(middle[0], 0, middle[1])
        }
        this.squares = []
        this.laying = this.spec.isLaid ? { make, fill, free: [], count: 0 } : null
        for(let v = 0; v < CHUNKS; v++)
            for(let u = 0; u < CHUNKS; u++)
            {
                await rest()
                // Nothing to see below the island, nor out at sea
                let most = 0
                for(let j = 0; j < side; j++)
                    for(let i = 0; i < side; i++)
                        most = Math.max(most, h[(v * CELLS + j) * R + u * CELLS + i])
                if(most < 2)
                    continue
                const x = ORIGIN[0] - ((u + 0.5) * CELLS * STEP - HALF), z = ORIGIN[2] - ((v + 0.5) * CELLS * STEP - HALF)
                // A very large land only has the squares around the eye, see lay(). The others are filled once
                if(this.spec.isLaid)
                    this.squares.push({ mesh: null, x, z, u, v })
                else
                {
                    const mesh = make()
                    fill(mesh, u, v)
                    this.squares.push({ mesh, x, z })
                }
            }
        // One of them is there from the start: with it the shader of the ground is made before anybody sees it
        if(this.laying)
        {
            const [ first ] = this.squares
            fill(first.mesh = make(), first.u, first.v)
            this.laying.count++
        }
    }

    // A graphics chip that cannot build the ground gets one without any detail, instead of a hole
    setPlain()
    {
        if(this.isPlain || !this.squares)
            return
        this.isPlain = true
        const { grass: [ first ], earth: [ , second ] } = this.spec.colours ?? { grass: [ this.spec.paint ? '#8f4a30' : GRASS[0] ], earth: [ null, this.spec.paint ? '#c27a52' : '#a37d57' ] }, soil = attribute('soil', 'vec4')
        const material = new MeshDefaultMaterial({ colorNode: mix(color(first), color(second), soil.y.mul(0.5).add(soil.z.mul(0.5)).add(0.35).clamp(0, 1)), hasWater: false, hasLightBounce: false })
        this.groundMaterial = material
        for(const mesh of [ ...this.squares.map(({ mesh }) => mesh), ...this.laying?.free ?? [] ])
            mesh && (mesh.material = material)
    }

    async setFloor(rest)
    {
        const { rows: R, half: HALF } = this.spec
        // Rapier wants columns first
        const heights = new Float32Array(R * R)
        for(let i = 0; i < R; i++)
            for(let j = 0; j < R; j++)
                heights[j + i * R] = this.heights[j * R + i]
        await rest(0)
        this.game.objects.add(null, {
            type: 'fixed', friction: 0.2, restitution: 0.1, position: this.origin.clone(), rotation: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI),
            colliders: [ { shape: 'heightfield', parameters: [ R - 1, R - 1, heights, { x: HALF * 2, y: 1, z: HALF * 2 } ], category: 'floor' } ]
        })
    }

    // Instances of each kind, only those that can be seen are drawn. All that is solid is one body
    async setPlants(rest)
    {
        const { STEP } = this.steps
        const { rows: R, half: HALF, data } = this.spec
        const { props: own, small, solid, sunk = [] } = this.spec, kinds = { ...props, ...own }
        const up = new THREE.Vector3(0, 1, 0), object = new THREE.Object3D(), normal = new THREE.Vector3(), tilt = new THREE.Quaternion(), point = new THREE.Vector3()
        const colliders = []
        const { trail } = this
        for(const [ type, ...place ] of getExtras(this.item.name, data.points))
            (data.plants[type] ??= []).push(place)
        const waterAt = (x, z) => (data.river ?? data.waters?.flatMap(({ points = [] }) => points).concat(data.pools) ?? data.pools).reduce((best, place) => { const away = (place[0] - x) ** 2 + (place[1] - z) ** 2; return away < best.away ? { away, y: place[2] } : best }, { away: Infinity }).y
        const places = getPlaces(this.item.name, data, (x, z) => this.sample(x, z))
        for(const type in data.plants)
        {
            data.plants[type] = data.plants[type].filter(([ x, z ]) => !isCleared(this.item.name, places, type, x, z))
            // Nothing lies on a wall. "steepest": metres up for a metre along
            if(this.spec.steepest?.[type])
                data.plants[type] = data.plants[type].filter(([ x, z ]) => Math.hypot(this.sample(x + 1, z) - this.sample(x - 1, z), this.sample(x, z + 1) - this.sample(x, z - 1)) / 2 < this.spec.steepest[type])
            if(type === 'puddle' || !data.plants[type].length)
                continue            // The ground draws its own water
            const list = data.plants[type], model = this.getModel(type), prop = { ...kinds[type], ...model?.prop, isWild: true }, count = list.length, isScan = !model && isScanned(type), own_ = this.spec.materials ?? {}, shape = this.spec.shapes?.[type] ?? type, tree = buildTree(shape), distant = tree && buildTree(`${shape}_far`), isOne = shape !== type
            const made = model ? model.geometry : isScan ? buildScan(type, { safari: 'savanna', redrock: 'redrock', japan: 'japan', deadzone: 'deadzone' }[this.item.name] ?? 'jungle') : tree?.wood ?? buildProp(type, prop)
            const geometry = this.spec.finish?.[type]?.(made) ?? made
            const tint = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3)
            geometry.setAttribute('tint', tint)
            geometry.computeBoundingSphere()
            let reach = geometry.boundingSphere.center.length() + geometry.boundingSphere.radius
            const mesh = new THREE.InstancedMesh(geometry, own_[type] ? own_[type]() : model ? model.material : isScan ? getScanMaterial() : prop.isStone ? (own_.stone ?? getRockMaterial)() : prop.isCulm ? own_.culm() : isOne ? own_.plants() : getWoodMaterial(), count)
            mesh.castShadow = !prop.flat && !small.includes(type)
            mesh.receiveShadow = true
            mesh.frustumCulled = false
            const matrices = new Float32Array(count * 16)
            for(const [ i, [ x, z, turn, scale ] ] of list.entries())
            {
                await rest()
                const y = type === 'bridge' ? this.getLevel(x, z) : prop.isFloating ? waterAt(x, z) : this.sample(x, z)
                object.quaternion.setFromAxisAngle(up, turn + Math.PI)
                if(prop.flat || prop.follows)
                {
                    normal.set(this.sample(x - 1, z) - this.sample(x + 1, z), 2, this.sample(x, z - 1) - this.sample(x, z + 1)).normalize()
                    normal.x *= - 1
                    normal.z *= - 1
                    object.quaternion.premultiply(tilt.setFromUnitVectors(up, normal))
                }
                object.position.copy(this.at(x, y - (sunk.includes(type) ? 0.15 : 0), z))
                object.scale.setScalar(scale)
                object.updateMatrix()
                // What it looks like. The solid part below has the plain shape, see data/variety.js
                const own = getVariety(type, x, z, { hasLeaves: !!prop.leaves, isSolid: !!prop.colliders }), solidMatrix = object.matrix.clone()
                object.scale.set(scale * own.wide, scale * own.high, scale * own.deep)
                object.updateMatrix()
                object.matrix.toArray(matrices, i * 16)
                // Not all the same green
                const light = 0.94 + (i * 0.618 % 1) * 0.2
                const [ r, g, b ] = (prop.tone ?? [ 1, 1, 1 ]).map((value, k) => value * own.tint[k])
                tint.array.set([ light * (0.94 + (i * 0.31 % 1) * 0.12) * r, light * g, light * 0.95 * b ], i * 3)

                const u = Math.round((x + HALF) / STEP), v = Math.round((z + HALF) / STEP)
                if(!prop.colliders || trail.away[v * R + u] >= 9 && !solid.includes(type))
                    continue
                for(const { shape, size, points, position = [ 0, 0, 0 ] } of prop.colliders)
                    colliders.push({
                        shape, category: 'object', parameters: points ? [ new Float32Array(points.map(value => value * scale)) ] : size.map(value => value * scale),
                        position: point.set(...position).applyMatrix4(solidMatrix).sub(this.origin).clone(), quaternion: object.quaternion.clone()
                    })
            }
            // For whoever sits in them
            if(tree || type === 'kopje')
                (this.trees ??= {})[type] = { wood: tree?.wood ?? geometry, matrices, count }
            // The leaves are of another material, on the same places
            const meshes = [ mesh ]
            if(prop.leaves && !isOne)
            {
                const leaves = tree?.leaves ?? prop.leaves()
                leaves.setAttribute('tint', tint)
                leaves.computeBoundingSphere()
                reach = Math.max(reach, leaves.boundingSphere.center.length() + leaves.boundingSphere.radius)
                const crown = new THREE.InstancedMesh(leaves, (own_.leaves ?? getLeafMaterial)(), count)
                crown.castShadow = !small.includes(type)
                crown.receiveShadow = true
                crown.frustumCulled = false
                meshes.push(crown)
            }
            const item = this.game.culling.add(meshes.map(mesh => ({ mesh, attribute: mesh.instanceMatrix })), matrices, list.map(([ , , , scale ]) => reach * scale * ROOM), [ tint ])
            item.zone = this.item.name
            if(distant)
            {
                // Far away with a tenth of the triangles, and without shadows: nobody sees those there
                const tone = new THREE.InstancedBufferAttribute(tint.array.slice(), 3), parts = [ [ distant.wood, mesh.material ], [ distant.leaves, meshes[1]?.material ] ].filter(([ shape, material ]) => shape && material).map(([ shape, material ]) =>
                {
                    shape.setAttribute('tint', tone)
                    const part = new THREE.InstancedMesh(shape, material, count)
                    part.frustumCulled = false
                    return part
                })
                const back = this.game.culling.add(parts.map(mesh => ({ mesh, attribute: mesh.instanceMatrix })), matrices, item.radii, [ tone ])
                back.zone = item.zone
                item.to = back.from = (isOne ? 30 : prop.near ?? 34) * (this.game.quality.isMobile ? 0.62 : 1)
                meshes.push(...parts)
            }
            this.game.scene.add(...meshes)
            this.extras.push(...meshes)
            await rest()
        }
        while(colliders.length)
        {
            await rest()
            this.game.objects.add(null, { type: 'fixed', position: this.origin.clone(), friction: 0.6, restitution: 0.1, contactThreshold: 5, colliders: colliders.splice(0, 60), onCollision: (force, position) => { this.game.audio.groups.get('hitDefault').playRandomNext(force, position) } })
        }
        this.fires.push(...(data.plants.campfire ?? []).map(([ x, z ]) => this.at(x, this.sample(x, z) + 0.3, z)))
    }

    // Of the trail, also over a gorge
    getLevel(x, z)
    {
        const { data } = this.spec
        let best = Infinity, level = 0
        for(const [ px, pz, y ] of data.ways ? [ data.points, ...data.ways.map(({ points }) => points) ].flat() : data.points)
        {
            const away = (px - x) ** 2 + (pz - z) ** 2
            if(away < best)
            {
                best = away
                level = y
            }
        }
        // The points dip into the gorge no more than the trail itself
        return level + 0.1
    }

    reset()
    {
        this.animals.reset()
    }

    // From far away, from the plane, or in the middle of it
    show(isShown)
    {
        this.group.visible = this.isShown = isShown
        if(!isShown)
            this.animals.hide()
        this.grass.show(isShown)
    }

    // Closest place on the trail, for whoever wants back on the wheels
    getRespawn()
    {
        const { trail } = this.game.world, { name } = this.item
        trail.map.name !== name && trail.setMap(name)
        const { x, y, z, angle } = trail.getPlace(clamp(trail.metres, 11, this.spec.data.length - 19))
        return { name: 'world', isWorld: true, position: new THREE.Vector3(x, y + 1.6, z), rotation: angle }
    }

    // The sea far outside
    getSea()
    {
        this.dark ??= uniform(0)
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), { fog, noises } = this.game
        material.outputNode = Fn(() =>
        {
            const p = positionWorld.xz, cloud = texture(noises.perlin, p.mul(0.05).add(time.mul(0.012))).r, wave = sin(p.x.mul(2.1).add(p.y.mul(1.3)).add(cloud.mul(14)).add(time.mul(1.4))).mul(0.5).add(0.5)
            const colour = mix(color('#123f5c'), color('#3f8ea3'), cloud.mul(0.25)).toVar()
            colour.addAssign(wave.smoothstep(0.9, 1).mul(this.dark.mul(- 0.13).add(0.16)))
            colour.mulAssign(this.dark.mul(- 0.62).add(1))
            const flat = cameraPosition.sub(positionWorld).normalize().y.clamp(0, 1).oneMinus().pow(3)
            colour.assign(mix(colour, fog.color.mul(1.05), flat.mul(0.7).add(0.06)))
            // All mist where it ends, and then nothing: no line between the water and the sky
            const out = p.sub(cameraPosition.xz).length()
            return vec4(mix(colour, fog.color, max(fog.strength, out.smoothstep(90, 185))), out.smoothstep(225, 175).mul(0.93))
        })()
        return material
    }

    // Goes with the eye, as far as the mist: the ground ends before that
    setSea()
    {
        this.sea = new THREE.Mesh(new THREE.PlaneGeometry(470, 470).rotateX(- Math.PI / 2), this.getSea())
        this.sea.position.y = this.game.water.surfaceElevation
        this.sea.visible = false
    }

    // The renderer sorts nothing, see Rendering.js: the painted mountains come first, then the sun, then the sea, and all else one sees through is in front of them
    addFar(...meshes)
    {
        for(const [ i, mesh ] of meshes.entries())
            mesh.renderOrder = i - meshes.length
        this.game.scene.add(...meshes)
        const { children } = this.game.scene
        children.unshift(...children.splice(- meshes.length))
    }

    stop()
    {
        const { trail } = this.game.world
        if(trail.run?.map === this.item.name)
            trail.stop()
    }

    update(delta)
    {
        const { view, fog } = this.game, { place: eye } = view
        const far = fog.far.value + 80
        this.laying && this.lay(eye, far)
        for(const { mesh, x, z } of this.squares)
            if(mesh)
                mesh.visible = Math.hypot(x - eye.x, z - eye.z) < far
        this.animals.update(delta)
        this.tick = (this.tick ?? 0) + delta
        if(this.game.plane.isActive || this.tick < 0.05)
            return
        this.tick = 0
        this.updateFires(eye)
    }

    /**
     * The ground around the eye, for a land with thousands of squares: who is left far behind is filled again for what comes. So the memory for it,
     * here and on the card, is as large as one sees and no larger, however long the drive is. Two in each picture, and at once what is close
     */
    lay(eye, far)
    {
        const { laying: { make, fill, free } } = this
        let budget = 2
        for(const square of this.squares)
            if(square.mesh && Math.hypot(square.x - eye.x, square.z - eye.z) > far + 50)
            {
                square.mesh.visible = false
                free.push(square.mesh)
                square.mesh = null
            }
        for(const square of this.squares)
        {
            if(square.mesh)
                continue
            const away = Math.hypot(square.x - eye.x, square.z - eye.z)
            // Nobody sees it come: it is filled in the mist behind what is shown
            if(away > far + 30 || away > far - 50 && budget <= 0)
                continue
            budget--
            const isUsed = free.length > 0, mesh = square.mesh = free.pop() ?? (this.laying.count++, make())
            fill(mesh, square.u, square.v)
            mesh.updateMatrix()
            mesh.updateMatrixWorld(true)
            const { geometry } = mesh
            geometry.computeBoundingSphere()
            if(isUsed)
                for(const name in geometry.attributes)
                    geometry.attributes[name].needsUpdate = true
        }
    }

    updateFires(eye)
    {
        for(const place of this.fires)
            if(place.distanceToSquared(eye) < 2500)
                this.game.world.effects.emit('flame', place.x + (Math.random() - 0.5) * 0.4, place.y, place.z + (Math.random() - 0.5) * 0.4, 0, 1.8 + Math.random(), 0, 1.5)
    }
}
