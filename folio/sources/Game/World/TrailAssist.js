import * as THREE from 'three/webgpu'
import { attribute } from 'three/tsl'
import { cut, getCross, getPath, getRoom, getTrust, REACH, STEP, VIEWS, WIDE } from '../../data/assist.js'
import places from '../../data/underbody.json'
import { getHit } from '../../data/touch.js'
import { CAR_GROUP } from '../Party/Bumpers.js'
import { SIZE } from './Cars.js'

const POINTS = Math.round(REACH / STEP) + 1
const LIFT = 0.045                              // Metres over the ground
const ABOVE = 0.9, BELOW = 2.2                  // Metres from the last point in which the ground is looked for
const EVERY = 0.05                              // Seconds between two looks at the ground
const HOUSING = { ridge: 0.108, runner: 0.108, s70: 0.115, s79: 0.115 }     // Radius of the differential, see scripts/underbody.py
const LEAD = [ 1, 0.55, 0.16 ], REAR = [ 1, 0.86, 0.62 ], END = [ 1, 1, 1 ]
const QUADS = POINTS * 3 * 2 + 4 + 2            // Two leading tyres with a floor and two edges, two dashed ones, two bars at the end

/**
 * Two paths on the ground: where the leading tyres go with the wheel as it is held, and dashed where the others follow them. Only drawn at
 * a crawl and in the views that are for placing the tyres. Looks at the same solid ground as the tyres do, and changes nothing about it.
 * See data/assist.js
 */
export class TrailAssist
{
    constructor(trail)
    {
        this.trail = trail
        this.game = trail.game
        this.amount = 0
        this.age = Infinity
        this.time = 0
        this.wheels = Array.from({ length: 4 }, () => ({ points: [], count: 0, end: null }))
        this.room = { front: null, rear: null, cross: null }
        this.group = 0xffff << 16 | 0xffff & ~ CAR_GROUP
    }

    get isWanted()
    {
        const { trail, game } = this, { chase } = game.view
        // A strict attempt goes without it, like without the tow truck
        return trail.assists.guide && game.physicalVehicle.isTruck && chase.active && !chase.isDrone && !chase.film && VIEWS.includes(chase.carView) && !trail.extreme.isStrict && !trail.isTowing && !game.showroom?.isOpen
    }

    build()
    {
        const geometry = this.geometry = new THREE.BufferGeometry()
        const add = (name, size) =>
        {
            const item = new THREE.BufferAttribute(new Float32Array(QUADS * 4 * size), size)
            item.setUsage(THREE.DynamicDrawUsage)
            geometry.setAttribute(name, item)
            return item
        }
        this.position = add('position', 3)
        this.colour = add('tint', 4)
        const index = new Uint16Array(QUADS * 6)
        for(let i = 0; i < QUADS; i++)
            index.set([ 0, 1, 2, 2, 1, 3 ].map(value => value + i * 4), i * 6)
        geometry.setIndex(new THREE.BufferAttribute(index, 1))
        const tint = attribute('tint', 'vec4')
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false })
        material.colorNode = tint.rgb
        material.opacityNode = tint.a
        this.mesh = new THREE.Mesh(geometry, material)
        this.mesh.name = 'trail assist'
        this.mesh.frustumCulled = false
        this.mesh.renderOrder = 2
        this.game.scene.add(this.mesh)
    }

    // The ground below a place, as a tyre finds it. NaN where there is none
    getGround(x, y, z)
    {
        const { game, trail } = this, { bed } = trail
        this.ray ??= new game.RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: - 1, z: 0 })
        Object.assign(this.ray.origin, { x, y: y + ABOVE, z })
        const hit = getHit(game.physics.world.castRayAndGetNormal(this.ray, ABOVE + BELOW, true, 8, this.group, undefined, game.physicalVehicle.chassis.physical.body))
        // A side of something, or something loose that goes away under a tyre
        if(!hit || hit.normal.y < 0.35 || hit.collider.parent()?.isDynamic())
            return NaN
        return y + ABOVE - hit.timeOfImpact + (bed?.isOn && hit.normal.y > 0.6 ? bed.getBump(x, z, trail.kind, 0) : 0)
    }

    look()
    {
        const { physicalVehicle: vehicle } = this.game, { items } = vehicle.car, { forward } = vehicle, flat = Math.hypot(forward.x, forward.z)
        const long = vehicle.wheels.settings.offset.x * 2, bend = Math.tan(vehicle.steer) / long
        // Where it goes: as it moves, or as the gear says while it stands
        const speed = vehicle.forwardSpeed, way = Math.abs(speed) > 0.15 ? Math.sign(speed) : this.trail.gear === 'R' ? - 1 : 1
        const fx = forward.x / flat, fz = forward.z / flat, rear = { x: (items[2].hub.x + items[3].hub.x) / 2, z: (items[2].hub.z + items[3].hub.z) / 2 }
        this.way = way
        items.forEach((wheel, i) =>
        {
            const dx = wheel.hub.x - rear.x, dz = wheel.hub.z - rear.z, x = dx * fx + dz * fz, z = dz * fx - dx * fz, line = this.wheels[i]
            const path = getPath({ x, z, bend, way }), stands = wheel.inContact ? wheel.point.y : wheel.hub.y - wheel.length - vehicle.wheels.settings.radius
            let last = stands
            const heights = []
            line.points = path.map(point =>
            {
                const px = rear.x + point.x * fx - point.z * fz, pz = rear.z + point.x * fz + point.z * fx
                const y = heights.length && !Number.isFinite(heights.at(- 1)) ? NaN : this.getGround(px, last, pz)
                heights.push(y)
                if(Number.isFinite(y))
                    last = y
                return { x: px, y, z: pz }
            })
            Object.assign(line, cut(heights, stands), { isLead: way > 0 === wheel.isFront })
        })
        this.age = 0
        this.setRoom(items, vehicle)
        this.draw()
    }

    // What is free under the two differentials now, and how far the axles are crossed
    setRoom(items, vehicle)
    {
        const { truck } = this.trail, { radius } = vehicle.wheels.settings, { upward: up, position } = vehicle, big = (HOUSING[truck.name] ?? HOUSING.s70) * SIZE, aside = (places[truck.name] ?? places.ridge).diff * SIZE
        const track = Math.abs(items[0].hub.z - items[1].hub.z) + Math.abs(items[0].hub.x - items[1].hub.x) ? items[0].hub.distanceTo(items[1].hub) : 0
        const at = (i) =>
        {
            const [ a, b ] = [ items[i], items[i + 1] ], share = 0.5 + aside / Math.max(0.5, track) * a.side
            const get = (key) => (a.hub[key] - up[key] * a.length) * share + (b.hub[key] - up[key] * b.length) * (1 - share), y = get('y')
            // Looked for from the middle of the car, so that a stone under the axle is found from above
            const ground = this.getGround(get('x'), Math.min(y, position.y) - ABOVE + big, get('z'))
            return getRoom(y - big - ground, radius - big)
        }
        this.room.front = at(0)
        this.room.rear = at(2)
        this.room.cross = getCross(items.map(({ length }) => length), track)
    }

    draw()
    {
        this.mesh ?? this.build()
        const { position, colour } = this
        let quad = 0
        const add = (a, b, c, d, tint, from, to = from) =>
        {
            const at = quad++ * 4
            for(const [ i, point, alpha ] of [ [ 0, a, from ], [ 1, b, from ], [ 2, c, to ], [ 3, d, to ] ])
            {
                position.array.set(point, (at + i) * 3)
                colour.array.set(tint, (at + i) * 4)
                colour.array[(at + i) * 4 + 3] = alpha * this.amount
            }
        }
        for(const { points, count, end, isLead } of this.wheels)
        {
            if(count < 2)
                continue
            const at = (i, out) =>
            {
                const point = points[i], next = points[Math.min(count - 1, i + 1)], before = points[Math.max(0, i - 1)], x = next.x - before.x, z = next.z - before.z, long = Math.hypot(x, z) || 1
                return [ point.x - z / long * out, point.y + LIFT, point.z + x / long * out ]
            }
            const half = WIDE / 2, light = (i) => 1 - i / (POINTS + 2)
            for(let i = 0; i < count - 1; i++)
            {
                if(isLead)
                {
                    add(at(i, - half), at(i, half), at(i + 1, - half), at(i + 1, half), LEAD, 0.26 * light(i), 0.26 * light(i + 1))
                    for(const side of [ - 1, 1 ])
                        add(at(i, side * half), at(i, side * (half + 0.045)), at(i + 1, side * half), at(i + 1, side * (half + 0.045)), LEAD, 0.95 * light(i), 0.95 * light(i + 1))
                }
                else if(i % 2 === 0)
                    add(at(i, - 0.035), at(i, 0.035), at(i + 1, - 0.035), at(i + 1, 0.035), REAR, 0.8 * light(i))
            }
            // Here it ends before its time: a bar across, not only another colour
            if(isLead && end)
            {
                const [ x, y, z ] = at(count - 1, - half - 0.1), last = points[count - 1], before = points[count - 2], long = Math.hypot(last.x - before.x, last.z - before.z) || 1, dx = (last.x - before.x) / long * 0.09, dz = (last.z - before.z) / long * 0.09, [ u, v, w ] = at(count - 1, half + 0.1)
                add([ x, y + 0.01, z ], [ u, v + 0.01, w ], [ x + dx, y + 0.01, z + dz ], [ u + dx, v + 0.01, w + dz ], END, 1)
            }
        }
        this.geometry.setDrawRange(0, quad * 6)
        for(const item of [ position, colour ])
        {
            item.clearUpdateRanges()
            item.addUpdateRange(0, Math.max(1, quad) * 4 * item.itemSize)
            item.needsUpdate = true
        }
    }

    update(delta)
    {
        if(!this.trail.assists.guide && !this.amount)
            return
        const { isWanted } = this
        let trust = 0
        if(isWanted)
        {
            const { physicalVehicle: vehicle } = this.game, { items } = vehicle.car
            this.age += delta
            if((this.time -= delta) <= 0)
            {
                this.time = EVERY
                this.look()
            }
            const lead = items.filter(({ isFront }) => isFront === this.way > 0)
            trust = getTrust({ speed: vehicle.forwardSpeed, slip: Math.max(...lead.map(({ slip }) => Math.abs(slip))), touching: lead.filter(({ inContact }) => inContact).length, upright: vehicle.upward.y, age: this.age })
        }
        else
            this.age = Infinity
        const { amount } = this
        this.amount += (trust - this.amount) * (1 - Math.exp(- delta * (trust < this.amount ? 14 : 7)))
        if(this.amount < 0.01 && !trust)
            this.amount = 0
        if(this.mesh)
        {
            this.mesh.visible = this.amount > 0
            amount !== this.amount && this.mesh.visible && this.draw()
        }
        this.tell(isWanted)
    }

    tell(isWanted)
    {
        const { room } = this.trail.hud
        if(!room)
            return
        room.hidden = !isWanted
        if(!isWanted)
            return
        const { front, rear, cross } = this.room, say = (value, unit) => value === null ? '–' : `${Math.round(value)}${unit}`
        const text = [ say(front === null ? null : front * 100, ' %'), say(rear === null ? null : rear * 100, ' %'), say(cross, '°') ]
        const cells = this.cells ??= [ ...room.querySelectorAll('b') ]
        cells.forEach((cell, i) => { if(cell.textContent !== text[i]) cell.textContent = text[i] })
        const isLow = [ front !== null && front < 0.35, rear !== null && rear < 0.35 ]
        isLow.forEach((value, i) => { cells[i].parentElement.classList.toggle('is-low', value) })
    }
}
