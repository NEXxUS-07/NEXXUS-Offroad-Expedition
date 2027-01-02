import * as THREE from 'three/webgpu'
import { getFallen, getRise, getRush, isGroaning } from '../../../data/events.js'
import { box, tube } from '../Props.js'
import { getRiverMaterial } from '../River.js'
import { getFlow } from '../../../data/river.js'
import { crack } from './sounds.js'
import { Scene } from './Scene.js'

const ACROSS = 14, WIDE = 11    // Corners across the river, metres to each side of its middle
const FULL = 30, NONE = 48      // Metres from the ford: up to the first it rises as told, from the second on not at all
const WOODS = [ '#7a5a3c', '#6a4c32', '#846445' ]
const smooth = (a, b, value) => { const t = Math.min(1, Math.max(0, (value - a) / (b - a))); return t * t * (3 - 2 * t) }
let water = null

/**
 * The river rises, and the old bridge beside the ford gives way one part after the other. What is seen of a part is where its collider is, in the same step.
 * The first part never falls, and the way through the ford on the left opens again when the water is down
 */
export class Flood extends Scene
{
    constructor(...parameters)
    {
        super(...parameters)
        const { spec, trail } = this, { deck } = spec, { data, map } = trail, { origin } = this.game.worlds.getLand(map.name)
        this.middle = this.getSpot(spec.river, 0)
        this.rush = 1
        this.rise = 0
        // Where a land has several waters, this one itself rises: World/Waters.js
        this.isOwn = !!data.waters
        // The part of the river around the ford, in the world
        this.way = this.isOwn ? [] : data.river.map(([ x, z, y ]) => [ origin.x - x, origin.z - z, y + origin.y ]).filter(([ x, z ]) => Math.hypot(x - this.middle.x, z - this.middle.z) < NONE + 6)
        // Not every ford has an old bridge beside it
        this.parts = []
        deck && this.setDeck(deck)
        this.isOwn || this.setRiver()
        const roots = this.lines.find(({ look }) => look === 'roots')
        roots && this.setRoots(roots)
        this.bank = this.lines.find(({ isThrottle }) => isThrottle)
        this.slip = { time: 0, sum: 0, far: 0 }
        this.creak = 0
        this.place(true)
        trail.bed.forget()
    }

    setDeck({ from, to, side, half, count, thick })
    {
        const { RAPIER, physics } = this.game, near = this.getSpot(from, side), far = this.getSpot(to, side), long = (to - from) / count
        const getTop = (metres) => { const { y } = this.getSpot(metres, side); return Math.max(near.y + (far.y - near.y) * (metres - from) / (to - from) + 0.07, y + 0.03) }
        this.parts = Array.from({ length: count }, (_, i) =>
        {
            const start = from + long * i, a = this.trail.getPlace(start, side), b = this.trail.getPlace(start + long, side), flat = Math.hypot(b.x - a.x, b.z - a.z), angle = Math.atan2(- (b.z - a.z), b.x - a.x)
            const boards = Array.from({ length: Math.round(flat / 0.42) }, (_, k, list) => { const step = flat / Math.round(flat / 0.42); return box(step * 0.9, 0.08, half * 2 + (k % 3) * 0.07, WOODS[(k + i) % 3], [ - flat / 2 + step * (k + 0.5), - 0.04, 0 ], [ 0, (k % 4 - 1.5) * 0.02, 0 ]) })
            const mesh = this.addParts([ ...boards, ...[ - 1, 1 ].flatMap(s => [ box(flat, 0.16, 0.18, '#4f3825', [ 0, - 0.16, s * half * 0.62 ]), box(flat * 0.97, 0.15, 0.12, '#5d4630', [ 0, 0.075, s * (half - 0.04) ]), tube(0.09, 0.11, 1.5, 6, '#4a3524', [ - flat / 2 + 0.2, - 0.9, s * half * 0.62 ]) ]) ], a)
            const body = this.addBody(RAPIER.RigidBodyDesc.fixed(), [
                RAPIER.ColliderDesc.cuboid(flat / 2, thick / 2, half).setTranslation(0, - thick / 2, 0), ...[ - 1, 1 ].map(s => RAPIER.ColliderDesc.cuboid(flat / 2, 0.08, 0.06).setTranslation(0, 0.08, s * (half - 0.04)))
            ].map(desc => desc.setFriction(0.6).setCollisionGroups(physics.categories.object)))
            const line = { kind: 'wood', from: start, to: start + long, side, half, look: 'own', isOff: false }
            this.lines.push(line)
            return { i, line, item: mesh, body, a, b, flat, angle, tops: [ getTop(start), getTop(start + long) ], lows: [ a, b ].map(({ x, z }) => this.getHeight(x, z) + thick + 0.02), low: [ - 1, - 1 ], turn: new THREE.Quaternion(), position: new THREE.Vector3(), euler: new THREE.Euler(0, 0, 0, 'YXZ') }
        })
    }

    // The own sheet of water over the usual one. Its ends stay where the river is, so there is no step
    setRiver()
    {
        const { way } = this, position = [], flow = [], stream = [], index = []
        let along = 0
        this.shares = way.map(([ x, z ]) => 1 - smooth(FULL, NONE, Math.hypot(x - this.middle.x, z - this.middle.z)))
        way.forEach(([ x, z, y ], i) =>
        {
            const a = way[Math.max(0, i - 1)], b = way[Math.min(way.length - 1, i + 1)], long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = (b[0] - a[0]) / long, w = (b[1] - a[1]) / long
            along += i ? Math.hypot(x - a[0], z - a[1]) : 0
            for(let k = 0; k <= ACROSS; k++)
            {
                const side = (k / ACROSS * 2 - 1) * WIDE
                position.push(x - this.middle.x - w * side, y - this.middle.y, z - this.middle.z + u * side)
                flow.push(side / WIDE, along, 0)
                stream.push(u, w, (0.25 + getFlow(side * 0.6) / 1.5) * 1.5, 0.25)
                if(k && i < way.length - 1)
                {
                    const c = i * (ACROSS + 1) + k - 1, d = c + ACROSS + 1
                    index.push(c, d, c + 1, c + 1, d, d + 1)
                }
            }
        })
        const geometry = new THREE.BufferGeometry(), { middle } = this
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage))
        geometry.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 3))
        geometry.setAttribute('stream', new THREE.Float32BufferAttribute(stream, 4))
        geometry.setAttribute('deep', new THREE.BufferAttribute(new Float32Array(position.length / 3), 1).setUsage(THREE.DynamicDrawUsage))
        geometry.setIndex(index)
        const mesh = new THREE.Mesh(geometry, water ??= getRiverMaterial({ tones: [ [ 0.1, 0.085, 0.045 ], [ 0.27, 0.19, 0.1 ], [ 0.86, 0.82, 0.72 ] ] }))
        mesh.position.set(middle.x, middle.y, middle.z)
        mesh.renderOrder = 1
        mesh.frustumCulled = false
        this.river = this.add(mesh, middle, true)
        this.river.far = 130
        this.bases = Float32Array.from(position.filter((_, i) => i % 3 === 1))
        this.grounds = Float32Array.from(this.bases, (_, i) => this.getHeight(position[i * 3] + middle.x, position[i * 3 + 2] + middle.z) - middle.y)
        this.drawn = 0
    }

    // Wet wood across the way, low enough for every car: what it takes is grip
    setRoots({ from, to })
    {
        const parts = [], middle = this.getSpot((from + to) / 2, 0), up = new THREE.Vector3(0, 1, 0), way = new THREE.Vector3(), turn = new THREE.Quaternion(), euler = new THREE.Euler()
        for(let i = 0; i < 15; i++)
        {
            const metres = from + (i + 0.5) / 15 * (to - from), lean = Math.sin(i * 7.3) * 2.2, thick = 0.075 + Math.abs(Math.sin(i * 3.1)) * 0.06
            for(let k = 0; k < 4; k++)
            {
                const [ a, b ] = [ k, k + 1 ].map(n => this.getSpot(metres + (n / 4 - 0.5) * lean + Math.sin(n * 2 + i) * 0.25, (n / 4 * 2 - 1) * 2.8)), long = way.set(b.x - a.x, b.y - a.y, b.z - a.z).length()
                euler.setFromQuaternion(turn.setFromUnitVectors(up, way.normalize()))
                parts.push(tube(thick * (1.1 - k * 0.12), thick * (1.2 - k * 0.12), long + 0.08, 6, k % 2 ? '#3f2c1e' : '#4a3424', [ (a.x + b.x) / 2 - middle.x, (a.y + b.y) / 2 - middle.y + thick * 0.15, (a.z + b.z) / 2 - middle.z ], [ euler.x, euler.y, euler.z ]))
            }
        }
        this.addParts(parts, middle)
    }

    // Each part where its second says, and only when that has changed
    place(isAll = false)
    {
        const { clock: { age }, spec, run: { seed } } = this
        let isMoved = false
        for(const part of this.parts)
        {
            const [ a, b ] = getFallen(spec, seed, part.i, age)
            if(!isAll && a === part.low[0] && b === part.low[1])
                continue
            part.low[0] = a
            part.low[1] = b
            const { position, turn, euler, tops, lows, flat, line, body } = part, y0 = tops[0] + (Math.min(lows[0], tops[0]) - tops[0]) * a, y1 = tops[1] + (Math.min(lows[1], tops[1]) - tops[1]) * b
            position.set((part.a.x + part.b.x) / 2, (y0 + y1) / 2, (part.a.z + part.b.z) / 2)
            turn.setFromEuler(euler.set((a - b) * 0.25, part.angle, Math.atan2(y1 - y0, flat)))
            body.setTranslation(position, true)
            body.setRotation(turn, true)
            // Under water it is no bridge any more: the ground is what lies there
            line.isOff = a > 0.25 || b > 0.25
            isMoved = true
        }
        return isMoved
    }

    getRise(x, z)
    {
        return this.rise > 0 ? this.rise * (1 - smooth(FULL, NONE, Math.hypot(x - this.middle.x, z - this.middle.z))) : 0
    }

    step(delta)
    {
        const { clock, spec, trail, game } = this
        this.rise = getRise(spec, clock.age)
        this.rush = getRush(spec, clock.age)
        this.place()
        // The mud on the far bank: a soft foot is worth something
        const { bank, slip } = this, { metres } = trail
        if(!bank)
            return
        if(trail.run.state !== 'running' || trail.isTowing || metres < bank.from || metres > bank.to + 3)
            slip.time = slip.sum = slip.far = 0
        else if(metres > bank.to)
        {
            if(slip.time > 1 && slip.far < 1 && slip.sum / slip.time < 0.3)
                this.owner.pay(spec, 'Careful throttle')
            slip.time = slip.sum = 0
        }
        else
        {
            // Begun in the middle of it is no whole way
            slip.time ||= metres < bank.from + 3 ? delta : 0
            if(slip.time)
            {
                slip.time += delta
                slip.sum += game.physicalVehicle.car.slip * delta
                slip.far += trail.first.isOn || trail.second.isOn ? 1 : 0
            }
        }
    }

    draw(delta)
    {
        const { clock: { age }, spec, run: { seed }, parts, river, game: { world: { effects } } } = this
        this.creak -= delta
        for(const { i, item: { mesh }, position, turn, low, a, b } of parts)
        {
            const isShaking = isGroaning(spec, seed, i, age)
            mesh.position.copy(position)
            mesh.quaternion.copy(turn)
            if(isShaking)
            {
                mesh.position.y += Math.sin(age * 55 + i) * 0.018
                if(this.creak < 0)
                {
                    this.creak = 0.3 + Math.random() * 0.3
                    crack(1, true)
                    effects.burst('earth', { x: a.x, y: position.y - 0.4, z: a.z }, 3, 1.4, 1.2, 0.6)
                }
            }
            if(low[0] + low[1] > 0.6 && low[0] + low[1] < 1.6 && Math.random() < delta * 24)
                effects.burst('foam', { x: (a.x + b.x) / 2, y: position.y, z: (a.z + b.z) / 2 }, 3, 3, 3, 1.2)
        }
        if(!river)
            return
        // Only while it moves
        river.isOff = this.rise < 0.02
        if(river.isOff || Math.abs(this.drawn - this.rise) < 0.002)
            return
        this.drawn = this.rise
        const { position, deep } = river.mesh.geometry.attributes, row = ACROSS + 1
        for(let i = 0; i < position.count; i++)
        {
            const y = this.bases[i] + this.rise * this.shares[Math.floor(i / row)]
            position.array[i * 3 + 1] = y
            deep.array[i] = y - this.grounds[i]
        }
        position.needsUpdate = deep.needsUpdate = true
    }

    clear()
    {
        super.clear()
        this.trail.bed.forget()
    }
}
