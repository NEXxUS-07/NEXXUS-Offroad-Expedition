import { loft, orb, plain, sheet } from './skins.js'
import * as THREE from 'three/webgpu'
import { bodies } from './bodies.js'
import { clamp } from '../utilities/maths.js'
import { getEscape } from './escape.js'

// Metres that a walk reaches to the side, for those that live close to the trail
const ROOM = { giraffe: 5, zebra: 4, buffalo: 4, oryx: 4, antelope: 4, lioness: 6, cheetah: 8, hyena: 5.5, rhino: 4.5, warthog: 3, ostrich: 5.5, elephant: 6, ram: 3, coyote: 5.5, lizard: 0.8, jaguar: 0, capybara: 0 }
const FAR = 85, NEAR = 24          // Metres: up to the first they are drawn, up to the second with all corners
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
        this.kinds = Object.fromEntries(Object.keys(most).map(name => [ name, { high: animals.makeFlying(models[name]?.() ?? [ (bodies[name] ?? none).high ], most[name], patterns[name] ?? 'fur'), low: plain.includes(name) ? null : animals.makeFlying(models[name] ? lighter(models[name]) : [ (bodies[name] ?? none).low ], most[name], patterns[name] ?? 'fur'), spots: [], near: [] } ]))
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
        this.hide()
    }

    // Nobody stands in the way: those that live on the ground keep their whole walk beside the trail
    clearTrail()
    {
        const { points } = this.world
        for(const [ name, { spots } ] of Object.entries(this.kinds))
            for(const spot of spots)
            {
                if(this.free.includes(name) || spot.isRunner || spot.lift || spot.level !== undefined)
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
        for(const { spots } of Object.values(this.kinds))
            for(const spot of spots)
            {
                Object.assign(spot, spot.home, { fled: 0, isScared: false, way: undefined, home: undefined, lastX: undefined, lastZ: undefined })
            }
    }

    hide()
    {
        for(const mesh of this.meshes)
            mesh.visible = false
    }

    update(delta)
    {
        this.time += delta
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
                const state = spot.state ?? this[name](spot, this.time + spot.phase, delta, terrain, i)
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
                if(feet && isClose && !spot.lift && !spot.isRunner && spot.level === undefined && !isFree)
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

    // Walks a few steps and back, and goes away over free ground when somebody comes close. There it waits until nobody is near, and walks home
    walk(spot, time, delta, terrain, { pace, path, shy, run, step = 7 })
    {
        const { feet } = this.kinds[spot.kind] ?? {}, stride = feet ? getStride(feet.swing, spot.size) : step
        if(spot.near < shy && !spot.isScared)
        {
            const { x, z } = this.game.view.place, fromX = spot.lastX ?? spot.x, fromZ = spot.lastZ ?? spot.z
            spot.isScared = true
            // Already on the way: on in the same direction
            if(!(spot.fled > 0))
            {
                const wanted = Math.atan2(z - fromZ, fromX - x)
                const free = getEscape({ x: spot.x, z: spot.z, wanted: spot.away ?? wanted, points: this.world.points, getHeight: (x, z) => terrain.getHeight(x, z), isWet: (x, z) => this.isWet(x, z), long: 30, least: 8, room: 5, steep: 1 })
                spot.way = free?.way ?? wanted
                spot.long = free?.long ?? 0
            }
        }
        else if(spot.near > 60)
            spot.isScared = false
        const long = spot.long ?? 0, was = spot.fled
        spot.fled = clamp(spot.fled + (spot.isScared ? run : - Math.min(run, 1.6)) * delta, 0, long)
        const isRunning = spot.isScared && spot.fled > was, isBack = !spot.isScared && spot.fled > 0 && spot.fled < was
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
