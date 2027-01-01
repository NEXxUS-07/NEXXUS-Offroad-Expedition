import { loft, orb, plain, sheet } from './skins.js'
import * as THREE from 'three/webgpu'
import { bodies } from './bodies.js'
import { clamp } from '../utilities/maths.js'
import { getEscape } from './escape.js'
import { getPerches, getTop, getTrunk } from '../../data/perch.js'
import { getCorridor, getDay, getMoment, HERDS, isAlarmed } from '../../data/herds.js'

// Metres that a walk reaches to the side, for those that live close to the trail
const ROOM = { giraffe: 5, zebra: 4, buffalo: 4, oryx: 4, antelope: 4, lioness: 6, cheetah: 8, hyena: 5.5, rhino: 4.5, warthog: 3, ostrich: 5.5, elephant: 6, ram: 3, coyote: 5.5, lizard: 0.8, jaguar: 0, capybara: 0, fox: 5, tanuki: 4, boar: 5, bear: 8 }
const FAR = 85, NEAR = 24          // Metres: up to the first they are drawn, up to the second with all corners
const SLOW = 45                    // From here on they move in every third picture
// Who goes below a tree when it rains or blows, and below which
const SHELTERING = [ 'zebra', 'antelope', 'buffalo', 'oryx', 'warthog', 'ostrich', 'lioness', 'cheetah', 'hyena', 'capybara', 'jaguar', 'ram', 'coyote' ]
const SHELTERS = [ 'acacia', 'baobab', 'kapok', 'jungle', 'juniper', 'pinyon' ]
const STRETCH = 1.6                // How much longer the steps are when it runs
export const DARK = '#17130f', NONE = [ 0, 0, 0, 0 ]
export const pair = (make) => [ - 1, 1 ].flatMap(make)
export const eye = (x, y, z, r, colour = DARK, joint = NONE) => pair(s => [ lump(r, plain(colour), [ x, y, s * z ], [ 1, 1, 0.7 ], { joint }), lump(r * 0.55, plain(DARK), [ x + r * 0.55, y + r * 0.1, s * (z + r * 0.35) ], [ 1, 1, 1 ], { detail: 0, joint }) ])
// Models are built twice from the same shapes: with all corners for close up, and with a third of them for far away
let isLight = false
export const lighter = (make) => { isLight = true; try { return make() } finally { isLight = false } }
export const skin = (rings, paint, { sides = 8, steps = 3, ...options } = {}) => loft(rings, paint, { joint: NONE, sides: isLight ? Math.max(4, Math.round(sides * 0.55)) : sides, steps: isLight ? Math.max(1, Math.round(steps * 0.4)) : steps, ...options })
export const lump = (r, paint, at, scale, { detail = 1, ...options } = {}) => orb(r, paint, at, scale, { joint: NONE, detail: isLight ? Math.max(0, detail - 2) : detail, ...options })

// A wing of feathers: long ones side by side behind the arm, at the tip like fingers with "gap" between them, and short ones over their roots.
// "root", "middle" are [ front, height or side, how deep ], "tip" [ front, side ]
export const wing = (s, root, middle, tip, paint, gap = 0.25) =>
{
    const points = [], faces = [], joints = [], tint = [], count = isLight ? 5 : 10, long = tip[1]
    // Front edge and depth at a place along the wing, 0.05 to the tip
    const line = (z) =>
    {
        const isArm = z < middle[1], t = isArm ? (z - 0.05) / (middle[1] - 0.05) : (z - middle[1]) / (long - middle[1])
        return isArm ? [ root[0] + (middle[0] - root[0]) * t + Math.sin(t * Math.PI) * 0.03, root[2] + (middle[2] - root[2]) * t ] : [ middle[0] + (tip[0] - middle[0]) * t * t, middle[2] * (1 - t * 0.55) ]
    }
    const add = (x, y, z, shade) => { points.push([ x, y, s * z ]); joints.push([ 0, 0, 0, 1.05 * (z / long) ** 1.5 ]); tint.push(shade); return points.length - 1 }
    const feather = (z, wide, deep, y, lean, shade) =>
    {
        const [ x ] = line(z), [ far ] = line(Math.min(long, z + wide)), out = lean * deep
        const a = add(x, y, z, shade), b = add(far, y, Math.min(long, z + wide), shade), c = add(x - deep * 0.72, y - 0.006, z + out * 0.75 - wide * 0.1, shade), d = add(far - deep * 0.76, y - 0.006, z + wide * (1.1 - gap * lean) + out * 0.75, shade), e = add(x - deep, y - 0.01, z + wide * 0.55 + out, shade)
        faces.push([ a, c, b ], [ b, c, d ], [ c, e, d ])
    }
    for(let i = 0; i < count; i++)
    {
        const t = i / count, z = 0.05 + (long - 0.05) * t, wide = (long - 0.05) / count, lean = clamp((t - 0.45) * 1.7, 0, 0.9)
        feather(z, wide * 1.12, line(z)[1] * (1 + lean * 0.35), root[1] + Math.sin(t * Math.PI) * 0.03 - (i % 2) * 0.004, lean, i % 2 ? 0.8 : 1)
    }
    if(!isLight)
        for(let i = 0; i < 7; i++)
        {
            const t = i / 7 * 0.82, z = 0.05 + (long - 0.05) * t
            feather(z, (long - 0.05) * 0.135, line(z)[1] * 0.46, root[1] + 0.012 + Math.sin(t * Math.PI) * 0.03, t * 0.3, i % 2 ? 1.05 : 1.25)
        }
    return sheet(points, faces, (colour, p, n, along, corner) => { paint(colour, p, n, along, corner); colour.multiplyScalar(tint[corner]) }, joints)
}
// Colours across the wing: from the body to the tip
export const feathers = (...colours) =>
{
    const list = colours.map(colour => new THREE.Color(colour))
    return (colour, p) => { const k = clamp(Math.abs(p.z) / 0.72, 0, 0.999) * (list.length - 1), i = Math.floor(k); colour.copy(list[i]).lerp(list[i + 1], k - i) }
}

// From the shape: legs have a "joint" of two and more, two for the hip and the rest for how far the foot swings to each side
export const getFeet = ({ attributes: { position, joint } }) =>
{
    let swing = 0, front = 0, back = 0
    for(let i = 0; i < position.count; i++)
        swing = Math.max(swing, Math.abs(joint.getW(i)) - 2)
    if(swing < 0.02)
        return null
    for(let i = 0; i < position.count; i++)
        if(Math.abs(joint.getW(i)) - 2 > swing * 0.9)
        {
            front = Math.max(front, position.getX(i))
            back = Math.min(back, position.getX(i))
        }
    return { swing, front, back }
}
// While a foot stands, the body goes over it: from one end of the swing to the other in half a round
export const getStride = (swing, size) => Math.PI / (2 * swing * size)
// The shader swings with a sine. Turned so that a foot on the ground goes back as evenly as the body goes on
export const tread = (beat) =>
{
    const half = Math.round(beat / Math.PI), t = clamp((beat - half * Math.PI) / (Math.PI / 2), - 1, 1)
    return half * Math.PI + Math.asin(t)
}

const getNothing = () =>
{
    const g = new THREE.BufferGeometry()
    for(const [ name, size ] of [ [ 'position', 3 ], [ 'normal', 3 ], [ 'color', 3 ], [ 'joint', 4 ] ])
        g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(size * 3), size))
    return g.setIndex([ 0, 1, 2 ])
}

// Each image writes hundreds of these: no lists that are thrown away at once
const getLong = (x, z) => Math.sqrt(x * x + z * z)
const write = (array, at, x, y, z, w) => { array[at] = x; array[at + 1] = y; array[at + 2] = z; array[at + 3] = w }
const show = (item, count) =>
{
    if(!item)
        return
    item.mesh.visible = count > 0
    item.mesh.geometry.instanceCount = count
    if(count)
        item.place.needsUpdate = item.pose.needsUpdate = true
}

/**
 * Everything that lives in a land beyond the island. Each kind is one draw for those close by and one, much lighter, for the
 * others, only while there are any, and moves in the shader of the birds of the island. "models" give the shapes of those
 * that are not in bodies.js, "most" how
 * many there can be at once, "free" the names of those that are always around the rider
 */
export class LandAnimals
{
    constructor(world, models, most, { free = [], plain = [], patterns = {} } = {})
    {
        Object.assign(this, { world, game: world.game, most, free, time: 0 })
        const { animals } = this.game.world, none = { high: getNothing(), low: getNothing() }
        // Their file did not come: a land without those animals, not one that stays shut
        this.missing = new Set(Object.keys(most).filter(name => !models[name] && !bodies[name]))
        this.kinds = Object.fromEntries(Object.keys(most).map(name => [ name, { high: animals.makeFlying(models[name]?.() ?? [ (bodies[name] ?? none).high ], most[name], patterns[name] ?? 'fur', HERDS[name]), low: plain.includes(name) ? null : animals.makeFlying(models[name] ? lighter(models[name]) : [ (bodies[name] ?? none).low ], most[name], patterns[name] ?? 'fur', HERDS[name]), spots: [], near: [] } ]))
        for(const { low } of Object.values(this.kinds))
            low && (low.mesh.castShadow = this.game.quality.level === 0)
        // How far a foot swings, and where the front and the back ones stand: for steps that don't slide, and feet on the slope
        for(const kind of Object.values(this.kinds))
            kind.feet = getFeet(kind.high.mesh.geometry)
        this.meshes = Object.values(this.kinds).flatMap(({ high, low }) => low ? [ high.mesh, low.mesh ] : [ high.mesh ])
        for(const name of plain)
            this.kinds[name].high.mesh.castShadow = false
        // The same animals live at the same places
        let seed = 5
        this.random = () => (seed = (seed * 9301 + 49297) % 233280) / 233280
        this.setSpots()
        this.clearTrail()
        this.setHerds()
        this.hide()
    }

    // Nobody stands in the way: those that live on the ground keep their whole walk beside the trail
    clearTrail()
    {
        const { points } = this.world
        for(const [ name, { spots } ] of Object.entries(this.kinds))
            for(const spot of spots)
            {
                if(this.free.includes(name) || spot.isRunner || spot.lift || spot.seat || spot.level !== undefined)
                    continue
                const room = (ROOM[name] ?? 0) + 4.4
                for(let k = 0; k < 3; k++)
                {
                    let best = Infinity, near = null
                    for(const point of points)
                    {
                        const away = (point[0] - spot.x) ** 2 + (point[1] - spot.z) ** 2
                        if(away < best)
                            best = away, near = point
                    }
                    best = Math.sqrt(best)
                    if(best >= room)
                        break
                    const x = best > 0.1 ? (spot.x - near[0]) / best : 1, z = best > 0.1 ? (spot.z - near[1]) / best : 0
                    spot.x = near[0] + x * (room + 0.3)
                    spot.z = near[1] + z * (room + 0.3)
                }
            }
    }

    // Those of a kind that stand together do everything together
    setHerds()
    {
        this.herds = []
        for(const [ name, { spots } ] of Object.entries(this.kinds))
        {
            let herd = null
            for(const spot of HERDS[name] ? spots : [])
            {
                if(spot.isRunner || spot.isStill)
                    continue
                if(!herd || Math.hypot(spot.x - herd.x, spot.z - herd.z) > 16)
                    this.herds.push(herd = { name, x: spot.x, z: spot.z, spots: [], long: 0, alarm: undefined })
                spot.herd = herd
                herd.spots.push(spot)
            }
        }
    }

    // Places at the edge of the water around a place, a little apart for each of a group
    getShores(x, z, index)
    {
        const { origin } = this.world, { pools, river } = this.world.spec.data, list = [], turn = (index % 2 ? 1 : - 1) * Math.ceil(index / 2) * 2.4
        for(const [ px, pz, , radius ] of pools ?? [])
        {
            const u = origin.x - px, w = origin.z - pz, far = radius + 2.4, side = Math.atan2(z - w, x - u)
            if(Math.hypot(u - x, w - z) < 75 + far)
                for(const more of [ 0, 0.5, - 0.5, 1.1, - 1.1 ])
                    list.push([ u + Math.cos(side + more + turn / far) * far, w + Math.sin(side + more + turn / far) * far ])
        }
        for(let i = 3; i < (river?.length ?? 0) - 3; i += 2)
        {
            const u = origin.x - river[i][0], w = origin.z - river[i][1]
            if(Math.hypot(u - x, w - z) > 75)
                continue
            const dx = river[i - 3][0] - river[i + 3][0], dz = river[i - 3][1] - river[i + 3][1], long = Math.hypot(dx, dz) || 1, side = Math.sign((x - u) * - dz + (z - w) * dx) || 1
            list.push([ u - dz / long * side * 7.4 + dx / long * turn * 0.6, w + dx / long * side * 7.4 + dz / long * turn * 0.6 ])
        }
        return list
    }

    // Asked once for each group, when a rider is near for the first time: the way to the water, if there is one over free ground
    setCorridors(herd, terrain, { path, pace })
    {
        const { drinks } = HERDS[herd.name], points = drinks ? this.world.points.filter(([ px, pz ]) => Math.abs(px - herd.x) < 90 && Math.abs(pz - herd.z) < 90) : []
        for(const [ index, spot ] of herd.spots.entries())
        {
            // It leaves from the end of its walk, where it also rests
            const x = spot.x - Math.cos(spot.yaw) * path / 2, z = spot.z + Math.sin(spot.yaw) * path / 2
            spot.water = drinks ? getCorridor({ x, z, points, shores: this.getShores(x, z, index), getHeight: (x, z) => terrain.getHeight(x, z), isWet: (x, z) => this.isWet(x, z) }) : null
            if(spot.water)
                spot.water.way = Math.atan2(z - spot.water.z, spot.water.x - x)
            herd.long = Math.max(herd.long, spot.water?.long ?? 0)
        }
        // All of them have the same day, also those with a shorter way
        herd.day = getDay({ path, pace, long: herd.long })
    }

    isWet(x, z)
    {
        const { origin } = this.world, { pools, river } = this.world.spec.data, u = origin.x - x, w = origin.z - z
        return !!pools?.some(([ px, pz, , radius ]) => (px - u) ** 2 + (pz - w) ** 2 < (radius + 1.5) ** 2) || !!river?.some(([ px, pz ]) => (px - u) ** 2 + (pz - w) ** 2 < 49)
    }

    add(name, x, z, more = {})
    {
        const { random } = this, spot = { x, z, yaw: random() * 6.28, phase: random() * 20, size: 0.9 + random() * 0.25, fled: 0, ...more, kind: name }
        // No two have the same size: the coat is drawn from it
        spot.size *= 1 + this.kinds[name].spots.length * 0.618 % 1 * 0.012
        this.missing.has(name) || this.kinds[name].spots.push(spot)
        return spot
    }

    /**
     * A place on the wood of a tree near a place: { x, y, z, yaw, pitch, trunk }. "types" are the kinds of trees, "way" what to look for:
     * getPerches() or getTrunk() at a height. Each one is given away once
     */
    getSeat(types, x, z, { within = 26, room = 4.2, isTrunk = false, height = 2.7 } = {})
    {
        const matrix = new THREE.Matrix4(), place = new THREE.Vector3(), { points } = this.world, taken = this.seats ??= new Set()
        let best = null
        for(const type of types)
        {
            const tree = this.world.trees?.[type]
            if(!tree)
                continue
            const { position } = tree.wood.attributes, list = isTrunk ? [ getTrunk(position.array, height) ].filter(Boolean) : tree.perches ??= getPerches(position.array, tree.wood.index.array, { least: 2.2, most: 11, out: 0.25, steep: 2 })
            for(let i = 0; i < tree.count; i++)
            {
                const at = i * 16, away = Math.hypot(tree.matrices[at + 12] - x, tree.matrices[at + 14] - z)
                if(away > within || best && away > best.away + 3)
                    continue
                matrix.fromArray(tree.matrices, at)
                const scale = Math.hypot(tree.matrices[at], tree.matrices[at + 2]), turn = Math.atan2(- tree.matrices[at + 2], tree.matrices[at])
                for(const [ n, one ] of list.entries())
                {
                    const id = `${type}${i}-${n}`
                    if(taken.has(id))
                        continue
                    isTrunk ? place.set(one[0], height, one[1]) : place.set(one[0], one[1], one[2])
                    place.applyMatrix4(matrix)
                    // Seen from the trail, and not over it
                    const far = Math.hypot(place.x - x, place.z - z) + Math.max(0, place.y - tree.matrices[at + 13] - 5) * 1.5
                    if(best && far >= best.away || points.some(point => (point[0] - place.x) ** 2 + (point[1] - place.z) ** 2 < room * room))
                        continue
                    best = { id, away: far, x: place.x, y: place.y, z: place.z, yaw: isTrunk ? 0 : one[3] + turn, pitch: isTrunk ? 0 : one[4], radius: isTrunk ? one[2] * scale : 0 }
                }
            }
        }
        best && taken.add(best.id)
        return best
    }

    // The flat place on top of the i-th of them
    getTop(type, i)
    {
        const tree = this.world.trees?.[type], top = tree && (tree.top ??= getTop(tree.wood.attributes.position.array, tree.wood.index?.array))
        if(!top)
            return null
        const { x, y, z } = new THREE.Vector3(...top).applyMatrix4(new THREE.Matrix4().fromArray(tree.matrices, i * 16))
        return { x, y, z }
    }

    // The nearest of some plants, as [ x, z, scale ]
    getPlant(types, x, z, within = 14)
    {
        const { origin } = this.world, { plants } = this.world.spec.data
        let best = null, away = within
        for(const type of types)
            for(const [ px, pz, , scale ] of plants[type] ?? [])
            {
                const far = Math.hypot(origin.x - px - x, origin.z - pz - z)
                if(far < away)
                    away = far, best = [ origin.x - px, origin.z - pz, scale ]
            }
        return best
    }

    // "side" is away from the trail
    beside(metres, side)
    {
        const { points } = this.world, i = Math.min(points.length - 2, Math.floor(metres / 3)), a = points[i], b = points[i + 1], length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
        return [ a[0] - (b[1] - a[1]) / length * side, a[1] + (b[0] - a[0]) / length * side, Math.atan2(a[1] - b[1], b[0] - a[0]) ]
    }

    reset()
    {
        this.isMoved = true
        for(const flock of this.flocks)
            flock.x = Infinity
        for(const herd of this.herds)
            herd.alarm = undefined
        for(const { spots } of Object.values(this.kinds))
            for(const spot of spots)
            {
                Object.assign(spot, spot.home, { bow: 0, low: 0, fled: 0, isScared: false, way: undefined, home: undefined, lastX: undefined, lastZ: undefined, last: undefined, shelter: undefined })
            }
    }

    hide()
    {
        for(const mesh of this.meshes)
            mesh.visible = false
    }

    // How much they would rather be below a tree: rain or dust of World/Fronts.js, or a cloudburst
    getStorm()
    {
        const { world: { biomes, trail } } = this.game, { sky, map, amount } = biomes.fronts
        return map === this.world.item.name ? Math.max(sky.rain, sky.dust, trail?.hazards.rain ?? 0) * amount : 0
    }

    // They walk to the nearest tree on their side of the trail and stand below it until it is over. "state" is changed: the way there comes on top
    takeShelter(spot, state, delta, isCalm)
    {
        if(spot.seat || spot.lift || spot.level !== undefined || spot.isDrinking || spot.isStill)
            return
        const shelter = spot.shelter ??= { k: 0, x: 0, z: 0, ...this.getShelter(spot) }, { long } = shelter
        if(!long)
            return
        const wanted = this.storm > 0.28 && isCalm ? 1 : this.storm < 0.15 && isCalm ? 0 : shelter.k, was = shelter.k, passed = Math.min(0.2, delta)
        shelter.k = clamp(was + clamp(wanted - was, - passed * 0.8 / long, passed * 1.3 / long), 0, 1)
        state.x += shelter.x * shelter.k
        state.z += shelter.z * shelter.k
        state.y = this.game.terrain.getHeight(state.x, state.z)
        if(spot.lastX !== undefined)
        {
            spot.lastX += shelter.x * shelter.k
            spot.lastZ += shelter.z * shelter.k
        }
        const step = shelter.k - was
        if(step)
        {
            state.yaw = Math.atan2(- shelter.z * step, shelter.x * step)
            state.beat = tread(shelter.k * long * getStride(this.kinds[spot.kind].feet.swing, spot.size))
            state.open = 1
        }
    }

    // Beside the trunk, as [ x, z ] from its own place. Nothing if the way there would come near the trail
    getShelter({ x, z, phase })
    {
        const tree = this.getPlant(SHELTERS, x, z, 17)
        if(!tree)
            return null
        const [ tx, tz ] = tree, far = Math.hypot(tx - x, tz - z) || 1, off = 1.9 + phase % 1.3, a = Math.atan2(z - tz, x - tx) + (phase % 2 - 1) * 0.8, ax = tx + Math.cos(a) * off, az = tz + Math.sin(a) * off
        const isClear = [ 0.35, 0.7, 1 ].every(k => { const u = x + (ax - x) * k, w = z + (az - z) * k; return !this.isWet(u, w) && !this.world.points.some(([ px, pz ]) => (px - u) ** 2 + (pz - w) ** 2 < 49) })
        return far > off && isClear ? { x: ax - x, z: az - z, long: Math.hypot(ax - x, az - z) } : null
    }

    update(delta)
    {
        this.time += delta
        this.beat = (this.beat ?? 0) + 1
        this.storm = this.getStorm()
        const { terrain, view } = this.game
        // Around whoever is looked at, also in the ghost view
        const { x: px, z: pz } = view.place
        this.look = (this.look ?? 0) - delta
        if(this.look < 0 || this.isMoved)
        {
            this.look = 0.5
            this.isMoved = false
            for(const name in this.kinds)
            {
                const kind = this.kinds[name]
                const isFree = this.free.includes(name)
                const runners = kind.spots.filter(spot => spot.isRunner)
                kind.near = isFree ? kind.spots : [ ...runners, ...kind.spots.filter(spot => !spot.isRunner).map(spot => ({ spot, away: (spot.x - px) ** 2 + (spot.z - pz) ** 2 })).filter(({ away }) => away < FAR * FAR).sort((a, b) => a.away - b.away).slice(0, this.most[name] - runners.length).map(({ spot }) => spot) ]
            }
        }
        for(const name in this.kinds)
        {
            const kind = this.kinds[name], { near, high, low } = kind
            const isFree = this.free.includes(name)
            let close = 0, far = 0
            for(let i = 0; i < near.length; i++)
            {
                const spot = near[i]
                if(spot.isRunner && !spot.state)
                    continue
                // From where it is now, also when it went away from its place
                spot.near = getLong((spot.lastX ?? spot.x) - px, (spot.lastZ ?? spot.z) - pz)
                // Further away one step in three pictures is enough, for each kind and animal in another one
                spot.owed = (spot.owed ?? 0) + delta
                const isCalm = !spot.isRunner && !isFree && !(spot.fled > 0) && !spot.isScared, isDue = !isCalm || !spot.last || spot.near < SLOW || (this.beat + i) % 3 === 0
                const state = spot.state ?? (isDue ? this[name](spot, this.time + spot.phase, spot.owed, terrain, i) : spot.last)
                if(isDue)
                {
                    kind.feet && SHELTERING.includes(name) && this.takeShelter(spot, state, spot.owed, isCalm)
                    spot.owed = 0
                    spot.last = state
                }
                const isClose = !low || getLong(state.x - px, state.z - pz) < NEAR, { place, pose } = isClose ? high : low
                const at = (isClose ? close++ : far++) * 4
                write(place.array, at, state.x, state.y, state.z, state.size ?? spot.size)
                // Turns around on its feet
                let yaw = state.yaw ?? spot.yaw
                if(!spot.isRunner && !isFree)
                {
                    const turn = Math.atan2(Math.sin(yaw - (spot.turned ?? yaw)), Math.cos(yaw - (spot.turned ?? yaw)))
                    yaw = spot.turned = (spot.turned ?? yaw) + turn * Math.min(1, delta * 3.2)
                }
                // Those with legs stand along the slope
                let lean = 0
                const { feet } = kind, size = state.size ?? spot.size
                if(feet && isClose && !spot.lift && !spot.seat && !spot.isRunner && spot.level === undefined && !isFree)
                {
                    const c = Math.cos(yaw) * size, d = - Math.sin(yaw) * size, front = terrain.getHeight(state.x + c * feet.front, state.z + d * feet.front), back = terrain.getHeight(state.x + c * feet.back, state.z + d * feet.back)
                    lean = clamp(Math.atan2(front - back, (feet.front - feet.back) * size), - 0.45, 0.45)
                    const lift = state.y - terrain.getHeight(state.x, state.z)
                    place.array[at + 1] = back - Math.sin(lean) * feet.back * size + Math.max(0, lift)
                }
                write(pose.array, at, yaw, lean + (state.pitch ?? 0), state.beat ?? 0, state.open ?? 1)
            }
            show(high, close)
            show(low, far)
        }
    }

    // What one of a herd does now, and where on its own ground: the head and the body follow softly
    live(spot, time, delta, terrain, settings, stride)
    {
        const { herd } = spot, kind = HERDS[spot.kind], { path } = settings
        herd.day ?? this.setCorridors(herd, terrain, settings)
        const isAway = spot.fled > 0 || spot.isScared
        // One after the other
        spot.walked = (spot.walked ?? time) + (isAway ? 0 : delta)
        const now = getMoment(spot.walked, herd.day, kind, spot.now ??= {}), { round } = now, { water } = spot
        spot.bow = clamp((spot.bow ?? 0) + clamp((isAway ? 0 : now.down) - (spot.bow ?? 0), - delta * 1.6, delta * 0.7), 0, 1)
        spot.low = clamp((spot.low ?? 0) + clamp((isAway ? 0 : now.lie) - (spot.low ?? 0), - delta * 1.8, delta * 0.6), 0, 1)
        const isOut = now.gone > 0 && water, part = now.mode === 'graze' ? clamp((round < 1 ? round : 2 - round) * 1.5 - 0.25, 0, 1) : 0, metres = isOut ? now.gone * water.long : part * path
        spot.mode = isAway ? 'retreat' : (now.mode === 'move' || now.mode === 'drink') && !water ? 'graze' : now.mode
        // The one without a way to the water stays, and eats
        const x = spot.x + Math.cos(spot.yaw) * (part - 0.5) * path, z = spot.z - Math.sin(spot.yaw) * (part - 0.5) * path
        return {
            x: isOut ? x + (water.x - x) * now.gone : x, z: isOut ? z + (water.z - z) * now.gone : z, beat: tread(metres * stride),
            yaw: now.mode === 'graze' ? spot.yaw + (round < 1 ? 0 : Math.PI) : !water ? spot.yaw + Math.PI : now.mode === 'rest' || now.isBack ? water.way + Math.PI : water.way
        }
    }

    // Walks a few steps and back, and goes away over free ground when somebody comes close. There it waits until nobody is near, and walks home
    walk(spot, time, delta, terrain, { pace, path, shy, run, step = 7 })
    {
        const { feet } = this.kinds[spot.kind] ?? {}, stride = feet ? getStride(feet.swing, spot.size) : step
        const { herd } = spot
        // One sees the car, and all of them go
        if((spot.near < shy || herd && spot.near < shy * 2.2 && isAlarmed(herd.alarm, this.time, spot.near)) && !spot.isScared)
        {
            if(herd && spot.near < shy)
                herd.alarm = this.time
            const { x, z } = this.game.view.place, fromX = spot.lastX ?? spot.x, fromZ = spot.lastZ ?? spot.z
            spot.isScared = true
            // Already on the way: on in the same direction
            if(!(spot.fled > 0))
            {
                const wanted = Math.atan2(z - fromZ, fromX - x)
                const free = getEscape({ x: herd ? fromX : spot.x, z: herd ? fromZ : spot.z, wanted: spot.away ?? wanted, points: this.world.points, getHeight: (x, z) => terrain.getHeight(x, z), isWet: (x, z) => this.isWet(x, z), long: 30, least: 8, room: 5, steep: 1 })
                spot.way = free?.way ?? wanted
                spot.long = free?.long ?? 0
            }
        }
        else if(spot.near > 60)
            spot.isScared = false
        const long = spot.long ?? 0, was = spot.fled
        // Who lies gets up first
        spot.fled = clamp(spot.fled + (spot.isScared ? run * (1 - (spot.low ?? 0)) ** 2 : - Math.min(run, 1.6)) * delta, 0, long)
        const isRunning = spot.isScared && spot.fled > was, isBack = !spot.isScared && spot.fled > 0 && spot.fled < was
        if(herd)
        {
            const own = this.live(spot, time, delta, terrain, { pace, path }, stride), way = spot.way ?? 0
            spot.beat = isRunning ? (spot.beat ?? 0) + clamp(run * stride / STRETCH * 0.66, 7, 26) * delta : 0
            const x = spot.lastX = own.x + Math.cos(way) * spot.fled, z = spot.lastZ = own.z - Math.sin(way) * spot.fled
            return { x, y: terrain.getHeight(x, z), z, yaw: isRunning ? way : isBack ? way + Math.PI : spot.fled > 0 ? way + 2.6 : own.yaw, beat: isRunning ? spot.beat : isBack ? tread(spot.fled * stride) : own.beat, open: spot.low > 0.01 ? - 2 - spot.low : spot.bow > 0.01 ? - spot.bow : isRunning && feet ? STRETCH : 1, size: spot.size }
        }
        // They stand for a while at both ends, and stop their walk while they are away
        spot.walked = (spot.walked ?? time) + (spot.fled > 0 || spot.isScared ? 0 : delta)
        const round = (spot.walked * pace / path + spot.phase) % 2, gone = clamp((round < 1 ? round : 2 - round) * 1.5 - 0.25, 0, 1), at = gone - 0.5
        const way = spot.way ?? 0
        // In a gallop all feet are off the ground for a third of the time
        spot.beat = isRunning ? (spot.beat ?? 0) + clamp(run * stride / STRETCH * 0.66, 7, 26) * delta : 0
        const x = spot.x + Math.cos(spot.yaw) * at * path + Math.cos(way) * spot.fled, z = spot.z - Math.sin(spot.yaw) * at * path - Math.sin(way) * spot.fled
        spot.lastX = x
        spot.lastZ = z
        return { x, y: terrain.getHeight(x, z), z, yaw: isRunning ? way : isBack ? way + Math.PI : spot.fled > 0 ? way + 2.6 : spot.yaw + (round < 1 ? 0 : Math.PI), beat: isRunning ? spot.beat : tread((isBack ? spot.fled : gone * path) * stride), open: isRunning && feet ? STRETCH : 1, size: spot.size }
    }

    // Circles in a flock, ahead of the rider
    fly(spot, time, delta, terrain, index, { high = 10, beat = 10 } = {})
    {
        const flock = this.flocks[spot.flock], position = this.game.view.place
        if(index % 5 === 0 && !(Math.hypot(flock.x - position.x, flock.z - position.z) < 62))
        {
            // Further ahead, on one side or the other
            const { forward } = this.game.view.chase.vehicle, side = (Math.random() - 0.5) * 44
            flock.x = position.x + forward.x * 40 - forward.z * side
            flock.z = position.z + forward.z * 40 + forward.x * side
            flock.y = terrain.getHeight(flock.x, flock.z) + high + spot.flock * 2.4
        }
        const a = this.time * (5.4 / flock.radius) * flock.turn - (index % 5) * 0.16 * flock.turn, r = flock.radius + (index % 2) * 1.5
        return { x: flock.x + Math.cos(a) * r, y: flock.y + Math.sin(time * 0.9) * 0.8, z: flock.z + Math.sin(a) * r, yaw: - a - Math.PI / 2 * flock.turn, beat: time * beat, pitch: Math.sin(time * 0.9) * 0.1 }
    }
}
