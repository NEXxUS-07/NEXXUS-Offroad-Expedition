import * as THREE from 'three/webgpu'
import { attribute, color, cross, dFdx, dFdy, Fn, mix, normalWorldGeometry, positionWorld, smoothstep, texture, uniform, uv, varying, vec3, vec4 } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { Warmup } from '../Warmup.js'
import { sandstone } from '../Worlds/redrocks.js'
import { loadPictures, pictures, sendPicture } from './Wild.js'
import { soaked } from './Wet.js'

const STEP = 3                                  // Metres between two points of a trail
const NEAR = 70, CLIFF = 130, BACK = 5          // Where the light version takes over, that of the heads in the cliff, and how much closer the full one comes back
const STAY = 6                                  // Seconds after which a map that was left is thrown away
const PEAK = { x: 213, z: - 128, radius: 135 }
const ORIGIN = { x: 120, y: - 3.3, z: 0 }       // The lands lie around the island turned by half a circle, see Worlds/Land.js

// Simple shapes of the data that the models take the place of
const REPLACED = { peak: [ 'trailGate', 'cabin', 'tent' ], amazon: [ 'trailGate', 'hut', 'canoe' ], safari: [ 'trailGate', 'tent', 'tower', 'mound' ], redrock: [ 'trailGate', 'tent' ] }
// Not in front of a large building, one should see it
const TREES = [ 'fir', 'sapling', 'pine', 'gum', 'birch', 'kapok', 'jungle', 'acai', 'banana', 'bamboo', 'acacia', 'juniper', 'pinyon' ]
// Moss, dust or snow on what looks up
const COVER = { peak: '#e9f0f8', amazon: '#5c7032', safari: '#bf9a6a', redrock: '#c98f68' }

// Half of the width, metres to the back and to the front. The ground there is kept free of plants, and the floor is laid on it
const SIZES = {
    peak: { hero: [ 6.2, 4.6, 6 ] },
    amazon: { hero: [ 6.2, 3.6, 6.4 ], hut: [ 2.9, 2.6, 4.9 ], dock: [ 1.4, 8.6, 1.7 ], canoe: [ 2.4, 0.6, 0.6 ] },
    safari: { hero: [ 6, 4.4, 6.6 ], tower: [ 1.9, 1.9, 2.4 ], camp: [ 2.7, 2, 2 ], stores: [ 1.5, 0.9, 0.9 ] },
    redrock: { hero: [ 5.3, 3.2, 5.6 ], windpump: [ 1.7, 1.7, 1.7 ], camp: [ 2.7, 2.4, 1.8 ], rockfall: [ 2.4, 1.9, 2.1 ], relief: [ 29.5, 17, 5 ] }
}

// At which metre of the trail, how many metres to its side, and how far turned away from looking at it. "floor" is the height: of the road, the
// highest or the lowest ground below, the ground in front of the stairs, the water, or that in the middle. scripts/landmarks.py makes the parts
const PLACES = {
    peak: [
        [ 'start', 22 ], [ 'hero', 303, 13, 0, 'top' ],
        ...[ [ 1179, 5.2 ], [ 1218, 5.2 ], [ 1251, 5.2 ], [ 1284, - 5.4 ], [ 1323, 5.2 ], [ 1383, - 5.4 ], [ 1416, - 5.4 ], [ 1461, 5.2 ], [ 1554, 5.2 ], [ 1581, 5.2 ], [ 1647, 5.2 ], [ 1674, 5.2 ], [ 1713, 5.2 ], [ 1944, 5.2 ], [ 1977, 5.2 ] ].map(place => [ 'pole', ...place ])
    ],
    amazon: [
        [ 'start', 39 ], [ 'hero', 897, - 17, 0, 'foot' ], [ 'hero', 2283, - 16, 0, 'foot' ], [ 'dock', 909, - 18.5, 0, 'water' ], [ 'canoe', 913, - 23, 1.4, 'water' ]
    ],
    safari: [ [ 'start', 63 ], [ 'hero', 1743, 14.5, 0, 'top' ], [ 'tower', 1760, 11 ], [ 'stores', 1752, 6.6, 0, 'low' ] ],
    redrock: [
        [ 'start', 63 ], [ 'hero', 5943, - 19.5, 0, 'top' ], [ 'windpump', 5924, 12, 0.6 ], [ 'relief', 3045, 0, 0, 'low' ],
        ...[ [ 282, 7.4 ], [ 741, - 7.4 ], [ 1227, - 7.4 ], [ 1668, 7.4 ], [ 2568, 7.4 ], [ 3513, 8.2 ], [ 4854, - 7.4 ], [ 5700, 7.4 ], [ 6582, 7.4 ], [ 7437, - 8.2 ], [ 8112, 7.4 ] ].map(([ metres, side ]) => [ 'rockfall', metres, side, metres, 'low' ])
    ]
}
// The cliff stands across the way out of a slot, where the trail bends: at x, z of the land, looking at who comes. Seen from metre 3009 to 3081
const RELIEF = { x: 312, z: - 480, angle: 135 / 180 * Math.PI, up: 5.4 }

// A gate stands a metre behind the line of its cache, or further where a winch needs the tree beside the way
const SHIFTED = { peak: { 339.3: 3, 1097.8: 4 } }
export const getGate = (name, metres) => metres + (SHIFTED[name]?.[metres] ?? 1)

// On NEXX Peak the caches stand on slopes: its camps have ledges of their own along the way, [ metre, metres to the side ]. See TrailGates.js
export const CAMPS = { peak: [ [ 360, 7 ], [ 480, 8 ], [ 964, 7 ] ] }
const ROOM = 4.4                                // Metres around the middle of such a camp without plants and stones

const kept = new Map()

/**
 * Where everything of a map stands, in the coordinates of its data: { part, x, y, z, angle, scale, metres }. "getHeight" is that of the ground
 * there. Who is on the way sees the front of a gate, everything else looks at the trail
 */
export const getPlaces = (name, data, getHeight) =>
{
    if(kept.has(name))
        return kept.get(name)
    const { points, checks, anchors, plants = {}, river } = data
    const getPlace = (metres, side = 0) =>
    {
        const t = Math.min(points.length - 1.001, metres / STEP), i = Math.floor(t), a = points[i], b = points[i + 1], k = t - i
        const x = b[0] - a[0], z = b[1] - a[1], length = Math.hypot(x, z) || 1
        return { x: a[0] + x * k - z / length * side, z: a[1] + z * k + x / length * side, y: a[2] + (b[2] - a[2]) * k, angle: Math.atan2(- z, x) }
    }
    const getNearest = (x, z) => points.reduce((best, point, i) => { const away = Math.hypot(point[0] - x, point[1] - z); return away < best.away ? { away, i } : best }, { away: Infinity }).i
    const list = []
    const add = (part, place, floor, scale = 1, metres = 0) =>
    {
        const { x, z, angle } = place, [ wide = 0, back = 0, front = 0 ] = SIZES[name][part] ?? [], cos = Math.cos(angle), sin = Math.sin(angle)
        const at = (across, along) => getHeight(x + cos * across + sin * along, z - sin * across + cos * along)
        const all = [ - 1, - 0.5, 0, 0.5, 1 ].flatMap(i => [ - back, - back / 2, 0, front / 2, front ].map(along => at(i * wide, along)))
        const y = floor === 'road' ? place.y : floor === 'top' ? Math.max(...all) - 0.12 : floor === 'low' ? Math.min(...all) - 0.08 : floor === 'slope' ? (Math.min(...all) * 2 + at(0, 0)) / 3 - 0.13 : floor === 'foot' ? at(0, front)
            : floor === 'water' ? Math.max(at(0, 0) - 0.05, river.reduce((best, point) => { const away = Math.hypot(point[0] - x, point[1] - z); return away < best.away ? { away, y: point[2] } : best }, { away: Infinity }).y) : at(0, 0) - 0.12
        list.push({ part, x, y: y + (place.up ?? 0), z, angle, scale, metres })
    }
    for(const [ part, metres, side = 0, turn = 0, floor = side ? 'middle' : 'road' ] of PLACES[name])
    {
        const place = part === 'relief' ? { ...RELIEF } : getPlace(metres, side)
        // As the board with the name of the map, which looks two points ahead
        if(part === 'start' && name !== 'peak')
            place.angle = Math.atan2(points[metres / STEP][1] - points[metres / STEP + 2][1], points[metres / STEP + 2][0] - points[metres / STEP][0])
        if(part !== 'relief')
            place.angle += side ? (side > 0 ? Math.PI : 0) + turn : - Math.PI / 2
        add(part, place, floor, 1, metres)
    }
    // A gate at every cache, just behind the line. The boards of World/TrailGates.js hang in some of them
    for(const metres of checks)
    {
        const at = getGate(name, metres), place = getPlace(at)
        add('checkpoint', { ...place, angle: place.angle - Math.PI / 2 }, 'road', 1, at)
    }
    // The huts, tents, towers and mounds of the data get a better shape: a little further from the way, and huts and tents in front of the gate
    const inside = (x, z) => list.some(place => isInside(name, place, x, z, 1.6)) || (data.pools ?? []).some(([ poolX, poolZ, , radius ]) => Math.hypot(poolX - x, poolZ - z) < radius + 1)
    for(const [ type, part, away, back ] of [ [ 'hut', 'hut', 11, 10 ], [ 'canoe', 'canoe', 7.5, 0 ], [ 'tent', 'camp', 7.6, 7 ], [ 'tower', 'tower', 8.8, 0 ] ])
        for(const [ x, z, , scale ] of REPLACED[name].includes(type) ? plants[type] ?? [] : [])
        {
            // Of two tents that stand side by side the smaller one is what the car brought
            const i = getNearest(x, z), road = getPlace(i * STEP), side = Math.sign((x - road.x) * Math.sin(road.angle) + (z - road.z) * Math.cos(road.angle)), isStores = type === 'tent' && scale < 1
            const getSpot = (metres) => { const place = getPlace(metres, side * (isStores ? 8.5 : away)); place.angle += side > 0 ? Math.PI : 0; return place }
            // Nor where a winch needs a tree
            const metres = [ 0, 2, 4, 8 ].map(more => i * STEP - (isStores ? 0 : back + more)).find((metres) => { const place = { part, ...getSpot(metres) }; return !anchors.some(([ , anchorX, anchorZ ]) => isInside(name, place, anchorX, anchorZ, 0.7)) }) ?? i * STEP - back
            const place = getSpot(metres)
            // The door of a tent is to the right
            if(type === 'tent' && !isStores)
                place.angle -= Math.PI / 2
            if(!isStores || name === 'safari')
                add(isStores ? 'stores' : part, place, { hut: 'foot', canoe: 'water', tower: 'middle' }[type] ?? (isStores ? 'low' : 'slope'), 1, metres)
        }
    if(name === 'safari')
        for(const [ x, z, turn, size ] of plants.mound)
        {
            const i = getNearest(x, z), [ roadX, roadZ ] = points[i], length = Math.hypot(x - roadX, z - roadZ), far = Math.max(1, 5.9 / length), scale = Math.min(size, (length * far - 4.65) / 1.5)
            const place = { x: roadX + (x - roadX) * far, z: roadZ + (z - roadZ) * far, angle: turn }
            if(inside(place.x, place.z))
                continue
            const around = [ 0, 1, 2, 3, 4, 5, 6, 7 ].map(k => getHeight(place.x + Math.cos(k * Math.PI / 4) * scale, place.z + Math.sin(k * Math.PI / 4) * scale))
            list.push({ part: 'mound', ...place, y: Math.min(...around) - 0.1, scale, metres: i * STEP })
        }
    list.anchors = anchors
    list.camps = (CAMPS[name] ?? []).map(([ metres, side ]) => getPlace(metres, side))
    kept.set(name, list)
    return list
}

// On the ground of a building, or less than "more" metres from it. "ahead": where one looks at it from
const isInside = (name, { part, x: placeX, z: placeZ, angle }, x, z, more, ahead = 0) =>
{
    const size = SIZES[name][part], dx = x - placeX, dz = z - placeZ, cos = Math.cos(angle), sin = Math.sin(angle), across = dx * cos - dz * sin, along = dx * sin + dz * cos
    return !!size && Math.abs(across) < size[0] + more && along > - size[1] - more && along < size[2] + more + ahead
}

// For Worlds/Land.js and World/Biomes.js: is something of the data not needed any more? Because a model takes its place, or stands there
export const isCleared = (name, places, type, x, z) =>
{
    // The tents elsewhere on the island stay
    if(name === 'peak' && Math.hypot(x - PEAK.x, z - PEAK.z) > PEAK.radius)
        return false
    if(REPLACED[name].includes(type))
        return true
    // What belongs to the way stays, and so do the trees that a winch holds on to
    if([ 'fuelCache', 'bridge', 'ring', 'coin', 'boost', 'marker', 'liana' ].includes(type) || places.anchors.some(([ , anchorX, anchorZ ]) => Math.hypot(anchorX - x, anchorZ - z) < 1))
        return false
    if(places.camps.some(camp => Math.hypot(camp.x - x, camp.z - z) < ROOM))
        return true
    const isTree = TREES.includes(type)
    return places.some(place => place.part === 'hero' && isTree ? isInside(name, place, x, z, 4, 6) : isInside(name, place, x, z, 0.7))
}

/**
 * Buildings, gates at the start and at every cache, camps, and the heads in the cliff of Red Rock. One file for each map, world/landmarks,
 * that is loaded for the map the rider is on and thrown away some seconds after leaving it. Far away stands a light version of each part
 */
export class Landmarks
{
    constructor()
    {
        this.game = Game.getInstance()
        this.name = null
        this.wanted = null
        this.away = 0
        this.wait = 0
        this.known = 0
        this.items = []
        this.colliders = []
        this.night = uniform(0)
        this.object = new THREE.Object3D()
    }

    // The map around the camera
    getName()
    {
        const { worlds, view, world } = this.game, { trail } = world, eye = view.camera.position
        if(!trail || worlds?.isAway)
            return null
        const name = trail.run?.map ?? (Math.hypot(eye.x - PEAK.x, eye.z - PEAK.z) < PEAK.radius ? 'peak' : worlds?.getRing(eye.x, eye.z))
        return name && trail.maps[name] && (name === 'peak' || worlds?.getLand(name)?.isShown) ? name : null
    }

    // The strip that every surface is taken from: slopes of the small shapes in red and green, brightness in blue
    getMaterial(name, picture)
    {
        const { lighting, fog, quality: { isMobile } } = this.game, base = attribute('color', 'vec4').rgb, more = attribute('color_1', 'vec4')
        const strip = texture(picture, uv()), side = varying(normalWorldGeometry).normalize()
        const normalNode = isMobile ? side : Fn(() =>
        {
            const n = side.toVar(), across = dFdx(positionWorld).toVar(), down = dFdy(positionWorld).toVar(), a = dFdx(uv()).toVar(), b = dFdy(uv()).toVar()
            const first = cross(down, n).toVar(), second = cross(n, across).toVar()
            const u = first.mul(a.x).add(second.mul(b.x)).toVar(), v = first.mul(a.y).add(second.mul(b.y)).toVar(), size = u.dot(u).max(v.dot(v)).max(1e-9).inverseSqrt()
            const slope = strip.xy.sub(0.5).mul(1.5).toVar()
            return n.sub(u.mul(size).mul(slope.x)).sub(v.mul(size).mul(slope.y)).normalize()
        })()
        const material = new MeshDefaultMaterial({ hasWater: false, hasLightBounce: false, normalNode, colorNode: Fn(() =>
        {
            const result = base.mul(strip.z.mul(1.35).add(0.28)).toVar()
            // A phone has no normals from the picture, but the light on the small shapes
            if(isMobile)
                result.mulAssign(strip.y.sub(0.5).mul(- 0.7).add(1))
            result.assign(mix(result, color(COVER[name]).mul(more.a.mul(0.6).add(0.4)), smoothstep(0.55, 0.8, side.y).mul(more.g)))
            // Rain makes it darker, smooth things less. A window is a dark pane by day
            result.mulAssign(soaked.mul(more.r).mul(0.38).oneMinus())
            return mix(result, result.mul(vec3(0.42, 0.44, 0.5)), more.b.mul(this.night.oneMinus()))
        })() })
        // Lamps and windows are lit from inside
        const seen = material.outputNode
        material.outputNode = Fn(() =>
        {
            const result = vec4(seen).toVar()
            return vec4(result.rgb.add(base.mul(more.b).mul(this.night.mul(1.5).add(0.12)).mul(fog.strength.oneMinus())), result.a)
        })()
        return material
    }

    // The carved cliff is of the same beds as the land around it. Their shade, and that of the sun on its way, is baked. Close by one sees the
    // stone itself: "stone" is the picture of scripts/cliff.py, twelve metres wide, laid on from the front and from the sides
    getCliffMaterial(stone)
    {
        const own = varying(normalWorldGeometry).normalize(), p = positionWorld, size = 1 / 12
        const wall = Fn(() =>
        {
            const isSide = own.x.abs().greaterThan(own.z.abs())
            return texture(stone, isSide.select(p.zy, p.xy).mul(size)).rgb
        })().toVar()
        const normalNode = Fn(() =>
        {
            const n = own.toVar(), lean = wall.xy.sub(0.5).mul(1.7).mul(n.y.abs().smoothstep(0.92, 0.55)).toVar(), isSide = n.x.abs().greaterThan(n.z.abs())
            return n.sub(isSide.select(vec3(0, lean.y, lean.x), vec3(lean.x, lean.y, 0))).normalize()
        })()
        return new MeshDefaultMaterial({ hasWater: false, hasLightBounce: false, normalNode, colorNode: Fn(() =>
        {
            const n = own.toVar(), side = n.x.abs().greaterThan(n.z.abs()).select(p.zy, p.xy)
            const near = texture(pictures.detail, n.y.lessThan(0.7).select(side, p.xz).mul(0.19)).rgb.toVar(), far = texture(pictures.detail, p.xz.mul(0.031).add(0.37)).rgb.toVar()
            const rock = sandstone({ p: p.xz, side: n, near, far }).div(vec3(0.46, 0.235, 0.145))
            return attribute('color', 'vec4').rgb.mul(mix(vec3(1), rock, 0.5)).mul(wall.z.mul(1.5).add(0.12)).mul(1.5)
        })() })
    }

    async load(name)
    {
        if(this.loading === name || this.name === name)
            return
        this.loading = name
        const { resourcesLoader, world: { trail }, worlds, terrain, scene } = this.game, files = [ `landmarks/${name}.glb?cb=1`, 'landmarks/surface.webp?cb=1' ]
        // Only this map has the carved cliff
        if(name === 'redrock')
            files.push(`landmarks/cliff${this.game.quality.isMobile ? '-small' : ''}.webp?cb=1`)
        try
        {
            const [ { model, picture, stone } ] = await Promise.all([
                resourcesLoader.load([
                    [ 'model', files[0], 'gltf' ],
                    [ 'picture', files[1], 'texture', (resource) => { resource.flipY = false; resource.wrapS = THREE.RepeatWrapping; resource.anisotropy = 4 } ],
                    ...files[2] ? [ [ 'stone', files[2], 'texture', (resource) => { resource.wrapS = resource.wrapT = THREE.RepeatWrapping; resource.anisotropy = 4 } ] ] : []
                ]),
                loadPictures()
            ])
            await Promise.all([ picture, stone ].filter(Boolean).map(sendPicture))
            // Gone somewhere else in the meantime
            if(this.loading !== name || this.wanted !== name)
                return files.forEach(file => resourcesLoader.cache.delete(file))
            this.clear()
            Object.assign(this, { name, files, picture, stone, loading: null })
            const { data } = trail.maps[name], land = name === 'peak' ? null : worlds.getLand(name)
            const places = getPlaces(name, data, land ? (x, z) => land.sample(x, z) : (x, z) => terrain.getHeight(x, z))
            this.places = land ? places.map(({ x, y, z, angle, ...rest }) => ({ ...rest, x: ORIGIN.x - x, y: ORIGIN.y + y, z: ORIGIN.z - z, angle: angle + Math.PI })) : [ ...places ]
            this.parts = {}
            model.scene.traverse((child) =>
            {
                if(child.isMesh)
                    this.parts[child.name] = { geometry: child.geometry, matrix: child.matrixWorld, solid: child.userData.solid ?? [] }
            })
            model.scene.updateMatrixWorld(true)
            this.material = this.getMaterial(name, picture)
            this.cliff = this.parts.relief ? this.getCliffMaterial(stone) : null
            this.known = - 1
            this.follow()
            for(const part in this.parts)
            {
                const isFar = part.endsWith('-far'), kind = part.replace('-far', ''), count = Math.max(1, this.places.filter(place => place.part === kind).length, kind === 'camp' ? trail.maps[name].checks.length + 3 : 0)
                const { geometry, matrix } = this.parts[part], mesh = new THREE.InstancedMesh(geometry, kind === 'relief' ? this.cliff : this.material, count)
                // The file keeps small numbers, the place of a part says how large they are
                geometry.applyMatrix4(matrix)
                mesh.castShadow = ! isFar || kind === 'relief'
                mesh.receiveShadow = true
                mesh.name = `landmark ${part}`
                this.set(mesh, this.places.filter(place => place.part === kind))
                scene.add(mesh)
                this.items.push({ mesh, kind, isFar })
            }
            this.setColliders()
            new Warmup().draw(this.items.map(({ mesh }) => mesh))
            this.wait = 0
        }
        catch(error)
        {
            this.clear()
            this.game.core.errors.add('asset', error)
            this.pause = performance.now() + 20000
        }
        finally
        {
            if(this.loading === name)
                this.loading = null
        }
    }

    set(mesh, places)
    {
        const { object } = this
        places.forEach(({ x, y, z, angle, scale }, i) =>
        {
            object.position.set(x, y, z)
            object.rotation.y = angle
            object.scale.setScalar(scale)
            object.updateMatrix()
            mesh.setMatrixAt(i, object.matrix)
        })
        mesh.count = places.length
        mesh.visible = places.length > 0
        if(!places.length)
            return
        mesh.instanceMatrix.needsUpdate = true
        mesh.computeBoundingSphere()
    }

    // The camps of World/TrailGates.js choose a flat place of their own: a tent and a log stand around each of their fires
    follow()
    {
        const { gates } = this.game.world.trail, camps = gates.camps.filter(camp => camp.map === this.name)
        if(camps.length === this.known)
            return
        this.known = camps.length
        // No crates in the middle of a camp
        const isFree = ({ x, z }) => !camps.some(({ mesh: { position } }) => Math.hypot(position.x - x, position.z - z) < 4.5)
        this.places = this.places.filter(place => !place.isCamp && (place.part !== 'stores' || isFree(place))).concat(camps.map(({ mesh: { position: { x, y, z }, rotation } }) => ({ part: 'camp', isCamp: true, x, y, z, angle: rotation.y, scale: 1 })))
    }

    // Boxes for walls, posts and the larger things: [ { position, halfExtents, rotation } ], rotation around y
    getBoxes()
    {
        return this.places.flatMap(({ part, x, y, z, angle, scale }) => (this.parts[part]?.solid ?? []).map(([ width, height, depth, dx, dy, dz, turn = 0 ]) =>
        {
            const cos = Math.cos(angle), sin = Math.sin(angle)
            return { part, position: { x: x + (dx * cos + dz * sin) * scale, y: y + dy * scale, z: z + (dz * cos - dx * sin) * scale }, halfExtents: { x: width * scale, y: height * scale, z: depth * scale }, rotation: angle + turn }
        }))
    }

    setColliders()
    {
        const boxes = this.getBoxes(), up = new THREE.Vector3(0, 1, 0)
        if(boxes.length)
            this.solid = this.game.objects.add(null, { type: 'fixed', friction: 0.4, position: { x: 0, y: 0, z: 0 }, colliders: boxes.map(({ position, halfExtents, rotation }) => ({ shape: 'cuboid', parameters: [ halfExtents.x, halfExtents.y, halfExtents.z ], position, quaternion: new THREE.Quaternion().setFromAxisAngle(up, rotation) })) })
    }

    // Nothing of a map stays in the memory of the graphics card
    clear()
    {
        const { scene, objects, physics, resourcesLoader } = this.game
        for(const { mesh } of this.items)
        {
            scene.remove(mesh)
            mesh.geometry.dispose()
            mesh.dispose()
        }
        this.items = []
        this.material?.dispose()
        this.cliff?.dispose()
        this.picture?.dispose()
        this.stone?.dispose()
        this.files?.forEach(file => resourcesLoader.cache.delete(file))
        if(this.solid)
        {
            physics.remove(this.solid.physical)
            for(const [ key, object ] of objects.list)
                if(object === this.solid)
                    objects.list.delete(key)
        }
        Object.assign(this, { name: null, material: null, cliff: null, picture: null, stone: null, files: null, solid: null, parts: null, places: null })
    }

    update(delta)
    {
        const { view, fog, world: { trail } } = this.game, wanted = this.wanted = this.getName()
        if(wanted && wanted !== this.name && performance.now() > (this.pause ?? 0))
            this.load(wanted)
        this.away = this.name && wanted !== this.name ? this.away + delta : 0
        if(this.away > STAY)
            this.clear()
        this.night.value = trail?.dark ?? 0
        this.wait -= delta
        if(!this.name || this.wait > 0)
            return
        this.wait = 0.2
        this.follow()
        // The full version close by, the light one up to where the mist is thick, nothing behind it
        const eye = view.camera.position, end = fog.far.value + 8
        for(const place of this.places)
        {
            const away = Math.hypot(place.x - eye.x, place.z - eye.z), edge = place.part === 'relief' ? CLIFF : NEAR
            place.level = wanted !== this.name || away > end + (SIZES[this.name][place.part]?.[0] ?? 6) ? 0 : away < edge - (place.level === 1 ? BACK : 0) ? 2 : 1
        }
        for(const { mesh, kind, isFar } of this.items)
        {
            const shown = this.places.filter(place => place.part === kind && place.level === (isFar ? 1 : 2)), key = shown.map(({ x, z }) => `${x.toFixed(1)} ${z.toFixed(1)}`).join()
            if(mesh.userData.key === key)
                continue
            mesh.userData.key = key
            this.set(mesh, shown)
        }
    }
}
