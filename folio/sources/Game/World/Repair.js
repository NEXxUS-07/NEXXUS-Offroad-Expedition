import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Player } from '../Player.js'
import { clamp, lerp, smoothstep } from '../utilities/maths.js'
import { withTint } from '../Worlds/Worlds.js'
import { getCar, getCarMaterial, getClearMaterial, SIZE } from './Cars.js'
import { WHEELS } from '../../data/damage.js'
import { box, part, tube } from './Props.js'
import { getGlassMaterial, getPanes } from './Driver.js'
import { Mechanic, STRIDE } from './Mechanic.js'
import { DOORS, WINDOW } from './CarName.js'
import { doorSound, pumpSound, puncture, ratchetSound } from './Recovery/sounds.js'

const HEIGHT = 1.12                             // Of the crew next to a car of 1.3 times its size
const WALK = 2.1                                // Metres a second
const REACH = 0.7                               // From the sidewall to the feet, on one knee
const TIMES = { open: 1.5, kneel: 1.05, plug: 2, pump: 2.4, rise: 1.05, close: 1.5 }        // Seconds of each part, the ways between take what they take
// Where each part leads to. Whoever stops in the middle stands up and walks back
const NEXT = { open: 'go', go: 'kneel', kneel: 'plug', plug: 'pump', pump: 'rise', rise: 'back', back: 'close' }
const STOPS = { open: 'close', go: 'back', kneel: 'rise', plug: 'rise', pump: 'rise' }
const TOP = 1.78, SLOPE = 0.86
const UP = new THREE.Vector3(0, 1, 0)

/**
 * A puncture, and the driver who mends it: opens the door, gets out, takes the kit around the car to the flat tyre, kneels down, plugs
 * and pumps it, walks back and sits in. The tyre holds air again and the kit is used up when the pump is done, not before
 */
export class Repair
{
    constructor(trail)
    {
        this.trail = trail
        this.game = trail.game
        this.isOn = false
        this.time = 0
        this.part = null
        this.place = new THREE.Vector3()
        this.grips = [ new THREE.Vector3(), new THREE.Vector3() ]
    }

    // Bang, then the air goes out
    burst(i)
    {
        const { trail, game } = this, { items } = game.physicalVehicle.car, wheel = items[i]
        if(wheel.isFlat || this.isOn)
            return
        wheel.isFlat = true
        puncture()
        game.haptics?.play('hit', 0.8)
        game.world.effects.burst('dust', { x: wheel.hub.x, y: wheel.hub.y - 0.3, z: wheel.hub.z }, 6, 2.6, 1.2, 0.7)
        trail.warn(`Puncture, ${WHEELS[i]}. ${trail.run?.patches > 0 ? 'Stop and press Repair (K)' : 'No kit left: new tyre at the next checkpoint'}`, 'hit')
    }

    get flat()
    {
        return this.trail.truck.isOn ? this.game.physicalVehicle.car.items.findIndex(({ isFlat }) => isFlat) : - 1
    }

    get flats()
    {
        return this.trail.truck.isOn ? this.game.physicalVehicle.car.items.flatMap(({ isFlat }, i) => isFlat ? [ i ] : []) : []
    }

    // The driver and what lies in the kit, once per visit: with the first car on a trail, or with the first puncture
    async load()
    {
        this.loading ??= Mechanic.load().then((model) => { this.driver ??= new Mechanic(model, HEIGHT) }).catch((error) => { this.loading = null; console.warn('The driver did not load:', error.message) })
        await this.loading
        this.driver && !this.case && this.setTools()
        return !!this.driver
    }

    setTools()
    {
        const { material } = this.game.world.biomes, make = (pieces) => { const mesh = new THREE.Mesh(withTint(mergeGeometries(pieces), 1.2), material); mesh.castShadow = true; mesh.visible = false; this.game.scene.add(mesh); return mesh }
        // A small orange case with a handle, a compressor with its two feet, and the awl with a cross handle, its tip along +x
        this.case = make([ box(0.34, 0.22, 0.13, '#ff7a14'), box(0.35, 0.03, 0.14, '#2b2624', [ 0, 0.01, 0 ]), part(new THREE.TorusGeometry(0.06, 0.016, 5, 10, Math.PI), '#2b2624', [ 0, 0.11, 0 ]), box(0.05, 0.05, 0.02, '#d9dcdf', [ 0.08, 0.03, 0.07 ]), box(0.05, 0.05, 0.02, '#d9dcdf', [ - 0.08, 0.03, 0.07 ]) ])
        this.pump = make([ part(new THREE.CylinderGeometry(0.075, 0.075, 0.26, 12), '#d63a22', [ 0, 0.13, 0 ], [ 0, 0, Math.PI / 2 ]), part(new THREE.CylinderGeometry(0.06, 0.06, 0.09, 12), '#2b2624', [ 0.17, 0.13, 0 ], [ 0, 0, Math.PI / 2 ]), ...[ - 0.08, 0.08 ].map(x => box(0.03, 0.06, 0.18, '#2b2624', [ x, 0.03, 0 ])), box(0.16, 0.02, 0.03, '#2b2624', [ 0, 0.24, 0 ]), ...[ - 0.07, 0.07 ].map(x => box(0.02, 0.05, 0.03, '#2b2624', [ x, 0.215, 0 ])) ])
        this.awl = make([ part(new THREE.CylinderGeometry(0.017, 0.017, 0.2, 8), '#2b2624', [ 0, 0, 0 ], [ Math.PI / 2, 0, 0 ]), part(new THREE.CylinderGeometry(0.008, 0.005, 0.15, 6), '#d9dcdf', [ 0.075, 0, 0 ], [ 0, 0, - Math.PI / 2 ]) ])
        this.gauge = make([ part(new THREE.CylinderGeometry(0.042, 0.042, 0.03, 14), '#2b2624', [ 0, 0.07, 0 ], [ 0, 0, Math.PI / 2 ]), part(new THREE.CylinderGeometry(0.035, 0.035, 0.032, 14), '#f4efe6', [ 0, 0.07, 0 ], [ 0, 0, Math.PI / 2 ]), tube(0.012, 0.012, 0.08, 6, '#d9dcdf') ])
        // From the compressor to the valve. Its points are set where they are needed
        this.hose = new THREE.Mesh(new THREE.BufferGeometry(), material)
        this.hose.castShadow = true
        this.hose.visible = false
        this.game.scene.add(this.hose)
        this.tools = [ this.case, this.pump, this.awl, this.gauge, this.hose ]
    }

    // Lies on the ground between the two
    setHose(from, to)
    {
        const middle = from.clone().lerp(to, 0.45)
        middle.y = Math.min(from.y, to.y) + 0.03
        const curve = new THREE.QuadraticBezierCurve3(from.clone(), middle, to.clone())
        this.hose.geometry.dispose()
        this.hose.geometry = withTint(mergeGeometries([ part(new THREE.TubeGeometry(curve, 12, 0.012, 6), '#2b2624') ]), 1.2)
    }

    // Cut out of the body along its edges, so that it can turn on its hinge. What is left of the body has the hole
    setDoor()
    {
        const { truck } = this.trail, car = getCar(truck.name)
        // With the dents it has now
        const body = truck.metal.geometry, state = `${truck.name} ${truck.metal.hits} ${truck.metal.level}`
        if(!car || !body || this.doorOf === state)
            return
        this.doorOf = state
        this.removeDoor()
        const [ from, to, low ] = DOORS[truck.name] ?? DOORS.ridge, { attributes, index } = body, names = Object.keys(attributes)
        // Inside where all of these are more than 0
        const planes = [ v => v[0] - from, v => to - v[0], v => v[1] - low, v => TOP - v[1], v => to - (v[1] - WINDOW) * SLOPE - v[0] ]
        const sizes = names.map(name => attributes[name].itemSize), first = names.indexOf('position')
        const lists = { door: names.map(() => []), rest: names.map(() => []) }, kept = []
        const read = (at) => names.map((name, i) => Array.from({ length: sizes[i] }, (_, k) => attributes[name].getComponent(at, k)))
        const mix = (a, b, t) => a.map((values, i) => values.map((value, k) => value + (b[i][k] - value) * t))
        const push = (list, polygon) =>
        {
            for(let i = 1; i < polygon.length - 1; i++)
                for(const vertex of [ polygon[0], polygon[i], polygon[i + 1] ])
                    vertex.forEach((values, n) => { list[n].push(...values) })
        }
        for(let i = 0; i < index.count; i += 3)
        {
            const list = [ index.getX(i), index.getX(i + 1), index.getX(i + 2) ]
            const isNear = list.every(at => attributes.position.getZ(at) < - 0.5) && list.some(at => attributes.position.getX(at) > from) && list.some(at => attributes.position.getX(at) < to) && list.some(at => attributes.position.getY(at) > low)
            if(!isNear)
            {
                kept.push(...list)
                continue
            }
            let polygon = list.map(read)
            for(const plane of planes)
            {
                const inside = [], outside = []
                polygon.forEach((a, n) =>
                {
                    const b = polygon[(n + 1) % polygon.length], da = plane(a[first]), db = plane(b[first])
                    ;(da >= 0 ? inside : outside).push(a)
                    if(da >= 0 !== db >= 0)
                    {
                        const cut = mix(a, b, da / (da - db))
                        inside.push(cut)
                        outside.push(cut)
                    }
                })
                outside.length > 2 && push(lists.rest, outside)
                polygon = inside
                if(polygon.length < 3)
                    break
            }
            polygon.length > 2 && push(lists.door, polygon)
        }
        const make = (list) =>
        {
            const geometry = new THREE.BufferGeometry()
            names.forEach((name, i) => { geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list[i]), sizes[i])) })
            return geometry
        }
        const material = getCarMaterial(), { material: plain } = this.game.world.biomes, long = to - from, middle = (from + to) / 2
        this.closed = body
        this.open = new THREE.BufferGeometry()
        this.open.setIndex(kept)
        for(const name of names)
            this.open.setAttribute(name, attributes[name])
        this.frame = new THREE.Mesh(make(lists.rest), material)
        this.hinge = new THREE.Group()
        this.hinge.position.set(to, 0, - 0.8)
        const panel = new THREE.Mesh(make(lists.door), material), dark = '#14110f'
        panel.position.copy(this.hinge.position).negate()
        // What is behind it, and its inner side
        const lining = new THREE.Mesh(withTint(mergeGeometries([ box(long - 0.06, WINDOW - low - 0.06, 0.03, '#2a2420', [ - long / 2, (WINDOW + low) / 2, 0.09 ]), box(long * 0.5, 0.06, 0.07, '#4a4038', [ - long * 0.5, (WINDOW + low) / 2 + 0.05, 0.12 ]) ]), 1), plain)
        const inside = this.inside = new THREE.Mesh(withTint(mergeGeometries([ box(long, TOP - low, 0.04, dark, [ middle, (TOP + low) / 2, - 0.3 ]), box(0.04, TOP - low, 0.44, dark, [ from, (TOP + low) / 2, - 0.5 ]), box(0.04, WINDOW - low, 0.44, dark, [ to, (WINDOW + low) / 2, - 0.5 ]), box(long, 0.04, 0.44, dark, [ middle, low + 0.02, - 0.5 ]), box(0.44, 0.15, 0.36, '#4a3a2e', [ middle - 0.1, low + 0.16, - 0.5 ]), box(0.13, 0.6, 0.36, '#4a3a2e', [ middle - 0.33, low + 0.5, - 0.5 ], [ 0, 0, 0.14 ]), part(new THREE.TorusGeometry(0.13, 0.018, 5, 14), '#1f1b18', [ middle + 0.22, low + 0.5, - 0.52 ], [ 0, Math.PI / 2 - 0.3, 0 ]) ]), 1), plain)
        this.hinge.add(panel, lining)
        for(const mesh of [ panel, this.frame ])
            mesh.castShadow = mesh.receiveShadow = true
        this.hinge.visible = this.frame.visible = inside.visible = false
        truck.body.add(this.hinge, this.frame, inside)
    }

    // Once the real cabin is there: no dark box in the hole, no made-up room in the pane of the door
    setLined()
    {
        const { hinge, frame, inside } = this
        if(!hinge || this.isLined)
            return
        this.isLined = true
        inside.material.visible = false
        hinge.children[1].visible = false
        for(const mesh of [ hinge.children[0], frame ])
        {
            mesh.material = getClearMaterial()
            const pane = new THREE.Mesh(getPanes(mesh.geometry), getGlassMaterial())
            pane.name = 'panes'
            pane.renderOrder = 2
            mesh.add(pane)
        }
    }

    removeDoor()
    {
        this.isLined = false
        // "open" shares its points with the body: that one is not thrown away here
        this.frame?.geometry.dispose()
        this.trail.truck.sign?.hang(null, this.trail.truck.body)
        this.hinge?.children[0]?.geometry.dispose()
        for(const item of [ this.hinge, this.inside, this.frame ])
            item?.removeFromParent()
        this.hinge = this.inside = this.frame = this.open = null
    }

    // 0 is shut, 1 wide open
    swing(amount)
    {
        const { hinge, inside, open, closed } = this, { body } = this.trail.truck
        if(!hinge)
            return
        const isOpen = amount > 0.001
        hinge.visible = inside.visible = this.frame.visible = isOpen
        body.geometry = isOpen ? open : closed
        hinge.rotation.y = - amount * 1.15
        this.trail.truck.sign.hang(isOpen ? hinge : null, body)
    }

    // From the button. True when there is something to do. A second time it stops: the driver comes back, and the kit is still there
    start()
    {
        const { trail, game } = this, { run, kit } = trail, { physicalVehicle: vehicle, player } = game, i = this.flat
        if(this.isOn)
        {
            this.cancel()
            return true
        }
        if(i < 0 || run?.state !== 'running')
            return i >= 0
        const say = (text) => { trail.warn(text, 'gust'); return true }
        if(!(run.patches > 0))
            return say('No puncture kit left. New tyre at the next checkpoint')
        if(vehicle.xzSpeed > 0.6)
            return say('Stop first')
        if(vehicle.upward.y < 0.75)
            return say('Too steep to get out')
        if(vehicle.car.water && vehicle.car.depth > 0.6)
            return say('Too deep to get out')
        if(!this.driver)
        {
            // Still on its way: the same button again as soon as it is there. Without the file at all it is only a wait
            this.asked ??= this.load().then((isThere) =>
            {
                this.asked = null
                if(isThere)
                    this.flat >= 0 && this.start()
                else if(trail.run === run && this.flat >= 0 && run.patches > 0)
                    this.mend(this.flat)
            })
            return true
        }
        this.setDoor()
        const { wheels } = trail.truck, holder = wheels[i].parent.position, side = Math.sign(holder.z), wall = Math.abs(holder.z) * SIZE + 0.16, out = wall + REACH, long = holder.x * SIZE, end = 3.15
        // Around the car, in its own space: x to the front, z to the right
        const way = this.way = [ [ 0.2, - 1.05 ], [ 0.05, - out - 0.25 ] ]
        if(side > 0)
        {
            const nose = long > 0 ? end : - end - 0.2
            way.push([ nose, - out ], [ nose, out ])
        }
        // On one knee beside a stone, not on it
        const { hub } = vehicle.car.items[i], foot = hub.y - vehicle.car.stand - 0.6, spot = [ 0, 0.3, - 0.3, 0.55, - 0.55 ].map(by => ({ x: long + by, rough: Math.abs(this.stand(long + by, side * out).y - foot) + Math.abs(by) * 0.25 })).sort((one, two) => one.rough - two.rough)[0]
        way.push([ spot.x, side * out ])
        this.steps = way.map((point, n) => n ? Math.hypot(point[0] - way[n - 1][0], point[1] - way[n - 1][1]) : 0)
        this.length = this.steps.reduce((sum, step) => sum + step, 0)
        Object.assign(this, { isOn: true, time: 0, wheel: i, side, beat: 0, metres: 0, door: 0, isDone: false, was: null, zoom: 0, held: 0 })
        this.place.copy(this.stand(spot.x, side * out))
        this.shot = this.getShot()
        const { forward } = vehicle
        this.angle = this.driver.group.rotation.y = Math.atan2(- forward.z, forward.x) + Math.PI / 2
        this.go('open')
        player.state = Player.STATE_LOCKED
        kit.park(true)
        doorSound(true)
        game.view.chase.film = (eye, aim) => this.film(eye, aim)
        document.documentElement.classList.add('is-mending')
        return true
    }

    // The next part of the work
    go(part)
    {
        const { driver } = this
        this.part = part
        this.since = 0
        this.beat = 0
        const speed = (name, seconds) => driver.clips[name].getClip().duration / seconds
        if(part === 'open')
            driver.play('idle', { fade: 0 })
        else if(part === 'go' || part === 'back')
            driver.play('walk', { fade: 0.2, speed: WALK / STRIDE / HEIGHT })
        else if(part === 'kneel')
            driver.play('kneel_down', { fade: 0.2, speed: speed('kneel_down', TIMES.kneel) })
        else if(part === 'plug')
            driver.play('work_plug', { fade: 0.15 })
        else if(part === 'pump')
            driver.play('work_pump', { fade: 0.35 })
        else if(part === 'rise')
            driver.play('stand_up', { fade: 0.25, speed: speed('stand_up', TIMES.rise) })
    }

    // The way is only behind the driver once it is mended
    cancel()
    {
        const next = STOPS[this.part]
        if(!this.isOn || this.isDone || !next)
            return
        this.go(next)
        this.trail.warn('Repair stopped. The kit is still there', 'gust')
    }

    mend(i)
    {
        const { trail } = this, { run } = trail
        this.game.physicalVehicle.car.items[i].isFlat = false
        run.patches--
        trail.warn(`Plugged. ${this.flat >= 0 ? `Next: ${WHEELS[this.flat]}` : run.patches ? 'One puncture kit left' : 'That was the last kit'}`, 'good')
    }

    // Where nothing stands between the camera, the helmet and the hands: from the side first, then from the back, closer or higher up
    getShot()
    {
        const { physicalVehicle: vehicle, physics, RAPIER } = this.game, { side, wheel, place } = this, front = wheel < 2 ? 1 : - 1
        const out = new THREE.Vector3().copy(vehicle.sideward).multiplyScalar(side), long = new THREE.Vector3().copy(vehicle.forward), eye = new THREE.Vector3(), best = new THREE.Vector3()
        out.y = long.y = 0
        out.normalize()
        long.normalize()
        const goals = [ place.clone().addScaledVector(out, - 0.45).add(UP.clone().multiplyScalar(0.55)), place.clone().add(UP.clone().multiplyScalar(1.25)) ], beam = new RAPIER.Ray(goals[0], out)
        let most = - Infinity, n = 0
        for(const [ away, high ] of [ [ 4.2, 1.15 ], [ 3.2, 1.4 ], [ 3.4, 2.4 ], [ 2.4, 2 ], [ 2.6, 3 ] ])
            for(const angle of [ 0.75, - 0.75, 1.15, - 1.15, 0.3 ])
            {
                eye.copy(place).addScaledVector(out, Math.cos(angle) * away).addScaledVector(long, Math.sin(angle) * away * front)
                eye.y = Math.max(eye.y + high, this.getGround(eye.x, eye.z) + 0.8)
                let free = 1
                for(const goal of goals)
                {
                    const way = eye.clone().sub(goal), reach = way.length()
                    Object.assign(beam, { origin: goal, dir: way.divideScalar(reach) })
                    const hit = physics.world.castRay(beam, reach + 0.6, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS)
                    free = Math.min(free, hit ? hit.timeOfImpact / (reach + 0.6) : 1)
                }
                free -= n++ * 0.01
                if(free > most)
                    most = free, best.copy(eye)
            }
        // In the space of the car
        return best.sub(vehicle.position).applyQuaternion(vehicle.quaternion.clone().invert()).toArray()
    }

    // Beside the driver, a little behind and never in the ground
    film(eye, aim)
    {
        const { physicalVehicle: vehicle, terrain } = this.game, { side, wheel, zoom: k, shot } = this
        const front = wheel < 2 ? 1 : - 1
        eye.set(shot[0] + Math.sin(this.time * 0.25) * 0.25, shot[1], shot[2]).applyQuaternion(vehicle.quaternion).add(vehicle.position)
        eye.y = Math.max(eye.y, terrain.getHeight(eye.x, eye.z) + 0.7)
        // On the way around the car the camera keeps to the driver's side
        if(side > 0)
        {
            const t = smoothstep(this.metres, 0.4, this.length - 0.6)
            const start = (this.filmA ??= new THREE.Vector3()).set(1.8, 1.2, - 5.4).applyQuaternion(vehicle.quaternion).add(vehicle.position)
            const middle = (this.filmB ??= new THREE.Vector3()).set(front * 8, 2.4, 0).applyQuaternion(vehicle.quaternion).add(vehicle.position)
            const a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t
            eye.set(start.x * a + middle.x * b + eye.x * c, start.y * a + middle.y * b + eye.y * c, start.z * a + middle.z * b + eye.z * c)
            eye.y = Math.max(eye.y, terrain.getHeight(eye.x, eye.z) + 1.1)
        }
        aim.copy(this.driver.group.position).y += 0.85
        aim.lerp(vehicle.position, 0.2)
        return this.isOn ? Math.max(0.0001, k * k * (3 - 2 * k)) : 0
    }

    // How high it is somewhere, with bridges and rocks
    getGround(x, z)
    {
        const { physicalVehicle: vehicle, terrain, physics, RAPIER } = this.game, ray = this.ray ??= new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: - 1, z: 0 })
        Object.assign(ray.origin, { x, y: vehicle.position.y + 1.6, z })
        const ground = terrain.getHeight(x, z), hit = physics.world.castRay(ray, 5, true, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS)
        return hit ? Math.max(ground, ray.origin.y - hit.timeOfImpact) : ground
    }

    // Ground below a place of the car's own space
    stand(x, z)
    {
        const { quaternion, position } = this.game.physicalVehicle, place = this.place.set(x, 0, z).applyQuaternion(quaternion).add(position)
        place.y = this.getGround(place.x, place.z)
        return place
    }

    update(delta)
    {
        if(!this.isOn)
            return
        const { trail, game, driver, way, steps } = this, { run, kit } = trail, { physicalVehicle: vehicle, player } = game, { group } = driver
        // Towed away, over, or left
        if(run?.state !== 'running' || trail.isTowing || !trail.truck.isOn || vehicle.xzSpeed > 2.5)
            return this.end(false)
        kit.isParked = true
        run.calm = Math.max(run.calm, 0.5)
        this.time += delta
        this.since += delta
        // Along the way, or at its end
        const { part } = this, first = steps[1]
        if(part === 'open')
            this.metres = smoothstep(this.since, 0.6, TIMES.open) * first
        else if(part === 'go')
            this.metres = Math.min(this.length, this.metres + WALK * delta)
        else if(part === 'back')
            this.metres = Math.max(first, this.metres - WALK * delta)
        else if(part === 'close')
            this.metres = Math.min(this.metres, (1 - smoothstep(this.since, 0, TIMES.close - 0.8)) * first)
        const isOver = part === 'go' ? this.metres >= this.length : part === 'back' ? this.metres <= first : this.since >= TIMES[part]
        // The door is open as long as somebody gets out or in
        const wanted = part === 'close' && this.since > TIMES.close - 0.7 ? 0 : 1, was = this.door
        this.door = clamp(this.door + Math.sign(wanted - this.door) * delta / 0.65, 0, 1)
        this.swing(this.door * this.door * (3 - 2 * this.door))
        was > 0.35 && this.door <= 0.35 && doorSound(false)
        this.zoom = clamp(this.zoom + (part === 'close' ? - 1 : 1) * delta / 0.9, 0, 1)

        let left = this.metres, n = 1
        while(n < way.length - 1 && left > steps[n])
            left -= steps[n++]
        const k = clamp(left / (steps[n] || 1), 0, 1), a = way[n - 1], b = way[n], place = this.stand(lerp(a[0], b[0], k), lerp(a[1], b[1], k))
        // Steps down from the seat
        place.y += (1 - smoothstep(this.metres, 0, first * 0.8)) * 0.42
        this.was ??= place.clone()
        if(Math.hypot(place.x - this.was.x, place.z - this.was.z) > 0.002)
            this.angle = Math.atan2(- (place.z - this.was.z), place.x - this.was.x)
        this.was.copy(place)
        group.position.copy(place)
        const isWork = part === 'kneel' || part === 'plug' || part === 'pump' || part === 'rise'
        // One figure at a time: it is in the car, or outside
        driver.setVisible(!(part === 'open' && this.since < 0.55 || part === 'close' && this.since > TIMES.close - 0.75))
        if(isWork || part === 'go' && this.length - this.metres < 0.35)
        {
            // Looks at the tyre
            const { hub } = vehicle.car.items[this.wheel]
            this.angle = Math.atan2(- (hub.z - place.z), hub.x - place.x)
        }
        const { rotation } = group
        rotation.y += Math.atan2(Math.sin(this.angle - rotation.y), Math.cos(this.angle - rotation.y)) * Math.min(1, delta * (isWork ? 14 : 9))
        driver.update(delta, (x, z) => this.getGround(x, z), isWork)
        this.hold(part, delta)
        this.setKit(part)

        this.beat -= delta
        if((part === 'plug' || part === 'pump') && this.since > 0.25 && this.beat < 0)
        {
            this.beat = part === 'pump' ? 0.42 : 0.34
            part === 'pump' ? pumpSound(this.since / TIMES.pump) : ratchetSound()
            game.haptics?.play('tap')
        }
        if(player.state !== Player.STATE_LOCKED)
            return this.end(false)
        if(!isOver)
            return
        // Rises while it is pumped, see Truck.js
        if(part === 'pump')
        {
            this.isDone = true
            this.mend(this.wheel)
        }
        part === 'close' ? this.end(this.isDone) : this.go(NEXT[part])
    }

    // The ground beside a tyre is higher or lower than below it: the hands find the tyre all the same
    hold(part, delta)
    {
        const isBusy = part === 'plug' || part === 'pump', { driver, side } = this, { sideward, upward } = this.game.physicalVehicle, [ right, left ] = this.grips
        this.held = clamp(this.held + (isBusy ? 1 : - 1) * delta / 0.4, 0, 1)
        if(!this.held)
            return
        const wheel = (this.wheelAt ??= new THREE.Vector3()).setFromMatrixPosition(this.game.world.trail.truck.wheels[this.wheel].matrixWorld)
        driver.getGrip('r', right)
        driver.getGrip('l', left)
        // The tip of the awl on the sidewall, or the end of the hose on the valve in the rim
        const isPump = part === 'pump', from = isPump ? right : left.lerp(right, 0.5), by = (this.by ??= new THREE.Vector3()).copy(wheel).addScaledVector(sideward, side * (isPump ? 0.24 : 0.33)).addScaledVector(upward, isPump ? - 0.24 : - 0.4).sub(from)
        // The push of the arms stays
        by.addScaledVector(sideward, - by.dot(sideward) * 0.5).clampLength(0, 0.4).multiplyScalar(this.held)
        driver.reach('r', by)
        isPump || driver.reach('l', by)
    }

    // The case hangs at the hand and stands beside the driver during the work, and the hands hold what they need
    setKit(part)
    {
        const { driver, case: kitCase, pump, awl, gauge, hose } = this, { group } = driver, [ right, left ] = this.grips, { rotation: { y: yaw } } = group
        driver.getGrip('r', right)
        driver.getGrip('l', left)
        const isDown = part === 'plug' || part === 'pump' || part === 'kneel' && this.since > 0.5 || part === 'rise' && this.since < 0.5
        const lay = (mesh, x, z, up) =>
        {
            mesh.position.set(x, 0, z).applyAxisAngle(UP, yaw).add(group.position)
            mesh.position.y = this.getGround(mesh.position.x, mesh.position.z) + up
            mesh.rotation.set(0, yaw, 0)
        }
        kitCase.visible = group.visible && this.time > 0.9
        if(isDown)
            lay(kitCase, 0.1, - 0.62, 0.12)
        else
        {
            kitCase.position.copy(right).y -= 0.17
            kitCase.rotation.set(0, yaw, 0)
        }
        awl.visible = part === 'plug'
        if(awl.visible)
        {
            awl.position.copy(right).lerp(left, 0.5)
            awl.quaternion.setFromAxisAngle(UP, yaw)
        }
        const isPump = part === 'pump'
        gauge.visible = isPump
        if(isPump)
        {
            lay(pump, 0.12, 0.66, 0)
            gauge.position.copy(left)
            gauge.rotation.set(0, yaw, 0)
            // The hand is still on its way to the valve in the first moment
            if(this.since > 0.4 && !hose.visible)
            {
                this.setHose(pump.position.clone().setY(pump.position.y + 0.13), right)
                hose.visible = true
            }
        }
        else
            hose.visible = false
        pump.visible = isPump
    }

    end(isWhole)
    {
        const { trail, game } = this
        this.isOn = false
        this.part = null
        this.swing(0)
        this.driver.setVisible(false)
        for(const mesh of this.tools)
            mesh.visible = false
        document.documentElement.classList.remove('is-mending')
        if(game.player.state === Player.STATE_LOCKED && trail.run?.state === 'running' && !trail.isTowing)
            game.player.state = Player.STATE_DEFAULT
        isWhole && trail.warn('Back in the car. Go!', 'good')
    }
}
