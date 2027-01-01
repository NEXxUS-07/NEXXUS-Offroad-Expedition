import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp } from '../utilities/maths.js'
import { ball, box, part, tube } from './Props.js'
import { withTint } from '../Worlds/Worlds.js'
import { CARS } from '../../data/offroad.js'
import { getFairlead, getSocket, SOCKETS } from './Recovery/hooks.js'
import { ENOUGH, getLever, OVER } from '../../data/rollover.js'
import { SIZE } from './Cars.js'
import { getHold, getPace, wear } from '../../data/extreme.js'
import { creakSound, hookSound, snapSound } from './Recovery/sounds.js'

const STIFF = 170, DAMP = 20                    // Of the line, in the units of the physics
const MOST = 9.81 * 2                           // Two tonnes: less than half of what the winches of such cars are rated for, on a full drum
const REEL = 22, SHORTEST = 1.1                 // Metres of line
const FAST = 5, SLOW = 1.45                     // Metres a second: what hangs loose, and under load
const STAKE = 6                                 // Seconds a stake holds against everything the motor has
const EDGE = 0.86                               // What is left of the pull behind a rock the line lies on
const LOW = 0.5                                 // The same for the line of a car that lies there: it can't be led over anything
const SLING = 1.1, SILL = - 0.5                 // Where that line comes back to: metres from the middle to the end of a sill, see Recovery/hooks.js
const HIGH = 1.7                                // Metres a rock may stand in the line. Higher ones are in the way
const BACK = - 0.125                            // The drum behind the rollers, as in scripts/winch.py
const ACROSS = - 0.2, CORNER = 0.8              // A line that leads this far back would lie on its own car. Then it goes around this corner of the bumper

/**
 * A winch of the car, in front or behind. The hook is carried out first. Then the drum takes in what hangs loose, the line gets straight, and
 * only then it pulls: CarPhysics.js calls "step" in each of its small steps, so the tension grows with the stretch of the line and never
 * pushes. The motor turns slower the harder it pulls, and stands when it can't. A line over a rock lies on it and pulls towards it
 */
export class Winch
{
    constructor(trail)
    {
        this.trail = trail
        this.game = trail.game
        const vector = () => new THREE.Vector3()
        this.target = vector()          // Where the hook is
        this.over = vector()            // The rock the line lies on
        this.nose = vector()            // Of the car, where the line comes out
        this.arm = vector()
        this.way = vector()
        this.tip = vector()             // What is drawn while the hook is carried out
        this.charge = 1
        this.worn = { cable: 1, cell: 1 }        // Only where a course says so, see data/extreme.js
        this.reset()
    }

    reset()
    {
        Object.assign(this, { was: undefined, isOn: false, isRear: false, isIn: false, isOver: false, isHot: false, length: 0, load: 0, tension: 0, reel: 0, speed: 0, distance: 0, strain: 0, out: 1, sling: null, turned: this.turned ?? 0, vehicle: null, wait: 0, creak: 0, isArmed: false, isAcross: false })
    }

    get strength()
    {
        const { trail } = this
        return (trail.run?.settings.rope ?? CARS[trail.truck.name].rope ?? 1) * this.hold * getHold(this.worn.cable)
    }

    get state()
    {
        return this.out < 1 ? 'Hooking' : this.isHot ? 'Hot' : this.load < 0.03 ? this.speed > 0.05 ? 'Taking in' : 'Slack' : this.load > 0.94 ? 'At limit' : this.isIn ? this.isOver ? 'Over rock' : 'Pulling' : 'Holding'
    }

    place()
    {
        const { physicalVehicle: vehicle } = this.game
        getFairlead(this.trail.truck.name, this.isRear, this.nose).applyQuaternion(vehicle.quaternion).add(vehicle.position)
        return this.nose
    }

    // How far the line leads away from the car, 1 is straight out of the rollers
    getAway(point)
    {
        const { nose, game: { physicalVehicle: { forward } } } = this, x = point.x - nose.x, y = point.y - nose.y, z = point.z - nose.z
        return (x * forward.x + y * forward.y + z * forward.z) * (this.isRear ? - 1 : 1) / (Math.hypot(x, y, z) || 1)
    }

    /**
     * A car that lies there: the line is led over a block on the end of a sill, around another one at the anchor, and back to the other end
     * of the same sill. Both ends pull with what the drum gives, so the car turns around its lower edge and not on the spot, if the anchor is on
     * the right side of it
     */
    getSling(anchor, isRear)
    {
        const { physicalVehicle: vehicle } = this.game, { wide } = SOCKETS[this.trail.truck.name] ?? SOCKETS.ridge, places = this.sills ??= [ new THREE.Vector3(), new THREE.Vector3() ]
        const points = places.map((point, i) => point.set(isRear ? SLING : - SLING, SILL, (i ? 1 : - 1) * wide * SIZE).applyQuaternion(vehicle.quaternion).add(vehicle.position))
        const { index, lever } = getLever(points, anchor, vehicle.forward, vehicle.sideward, vehicle.upward)
        return { x: isRear ? SLING : - SLING, z: (index ? 1 : - 1) * wide * SIZE, lever, point: points[index] }
    }

    // Whether that end of the line would go through the car instead of along it
    crosses({ z, point }, target)
    {
        const { sideward, upward } = this.game.physicalVehicle, x = target.x - point.x, y = target.y - point.y, dz = target.z - point.z
        const up = x * upward.x + y * upward.y + dz * upward.z, across = (x * sideward.x + y * sideward.y + dz * sideward.z) * Math.sign(z)
        return up > 0 && across < 0 && up > - across * 0.4
    }

    // False when it can't be: "refusal" says why
    hook(anchor, isRear)
    {
        const { nose, target, game } = this
        this.reset()
        this.isRear = isRear
        if(!anchor.vehicle && game.physicalVehicle.upward.y < OVER)
            return this.hookSling(anchor)
        target.set(anchor.x, anchor.y - (anchor.isGround ? 0 : 0.5), anchor.z)
        this.place()
        this.refusal = this.nose.distanceTo(target) > REEL + 1 ? 'The line is too short. Drive closer'
            : this.getAway(target) < ACROSS ? `The line would lie on the car. Use the winch ${isRear ? 'in front' : 'at the back'}`
            : !anchor.vehicle && this.look() > HIGH ? 'A rock is in the way. Pick another point' : null
        if(this.refusal)
            return false
        this.isGround = !!anchor.isGround
        // A stake in the ground holds less than a tree
        this.hold = anchor.isGround ? 0.85 : 1
        this.vehicle = anchor.vehicle ?? null
        this.distance = this.measure()
        this.length = this.distance + 0.7
        this.out = 0
        this.time = Math.min(1.15, 0.45 + this.distance * 0.035)
        this.tip.copy(nose)
        this.isOn = true
        game.physicalVehicle.car.pulls.push(this)
        game.audio.groups.get('click')?.play()
        return true
    }

    // Before one hooks on there: is something in the way of it?
    isBlocked(anchor, isRear)
    {
        const { target, isOver } = this, was = (this.kept ??= new THREE.Vector3()).copy(target), rear = this.isRear
        this.isRear = isRear
        target.set(anchor.x, anchor.y - (anchor.isGround ? 0 : 0.5), anchor.z)
        this.place()
        const isBlocked = this.crosses(this.getSling(target, isRear), target) || this.look() > LOW
        target.copy(was)
        this.isOver = isOver
        this.isRear = rear
        return isBlocked
    }

    hookSling(anchor)
    {
        const { target, game, isRear } = this
        target.set(anchor.x, anchor.y - (anchor.isGround ? 0 : 0.5), anchor.z)
        this.place()
        const sling = this.sling = this.getSling(target, isRear), long = this.getFront(this.front ??= new THREE.Vector3()).distanceTo(target) + sling.point.distanceTo(target)
        this.refusal = long > REEL + 1 ? `Too far: there and back the line needs ${long.toFixed(0)} m, it has ${REEL}`
            : this.crosses(sling, target) ? 'The line would go through the car. Pick a point on the other side'
            : this.look() > LOW ? 'Something is in the way. Pick another point' : null
        this.isOver = false
        if(this.refusal)
        {
            this.sling = null
            return false
        }
        this.isGround = !!anchor.isGround
        this.hold = anchor.isGround ? 0.85 : 1
        this.distance = this.measure()
        this.length = this.distance + 0.7
        this.out = 0
        this.time = Math.min(1.6, 0.7 + this.distance * 0.035)
        this.tip.copy(this.nose)
        this.isOn = true
        game.physicalVehicle.car.pulls.push(this)
        game.audio.groups.get('click')?.play()
        sling.lever < ENOUGH && this.trail.warn('Little leverage from there: the car may only slide', 'gust')
        return true
    }

    // The block on the sill the line is led over, now
    getFront(out)
    {
        const { physicalVehicle: vehicle } = this.game, { sling } = this
        return out.set(- sling.x, SILL, sling.z).applyQuaternion(vehicle.quaternion).add(vehicle.position)
    }

    // The end that is on the sill, now
    getBack(out)
    {
        const { physicalVehicle: vehicle } = this.game, { sling } = this
        return out.set(sling.x, SILL, sling.z).applyQuaternion(vehicle.quaternion).add(vehicle.position)
    }

    release()
    {
        const { pulls } = this.game.physicalVehicle.car, at = pulls.indexOf(this)
        at >= 0 && pulls.splice(at, 1)
        this.reset()
    }

    measure()
    {
        const { nose, target, over } = this
        if(this.sling)
            return this.getFront(this.front ??= new THREE.Vector3()).distanceTo(target) + this.getBack(this.back ??= new THREE.Vector3()).distanceTo(target)
        return this.isOver ? nose.distanceTo(over) + over.distanceTo(target) : nose.distanceTo(target)
    }

    // What stands in the line: metres above it. The line is led over the highest place
    look()
    {
        const { nose, target, over, game: { terrain, physics, RAPIER } } = this, long = nose.distanceTo(target)
        this.isOver = false
        if(long < 2.4)
            return 0
        let most = 0.12
        const test = (x, y, z, line) =>
        {
            if(y - line > most)
            {
                most = y - line
                over.set(x, y + 0.07, z)
                this.isOver = true
            }
        }
        for(let t = 1; t < long - 0.9; t += 0.6)
        {
            const k = t / long, x = nose.x + (target.x - nose.x) * k, z = nose.z + (target.z - nose.z) * k
            test(x, terrain.getHeight(x, z), z, nose.y + (target.y - nose.y) * k)
        }
        // Rocks and logs: where the line meets one, how high it is there
        const flags = RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, way = this.way.copy(target).sub(nose).divideScalar(long)
        const hit = physics.world.castRay(new RAPIER.Ray({ x: nose.x + way.x * 0.6, y: nose.y + way.y * 0.6, z: nose.z + way.z * 0.6 }, way), long - 1.7, true, flags)
        if(hit)
        {
            const at = hit.timeOfImpact + 0.75, x = nose.x + way.x * at, z = nose.z + way.z * at, line = nose.y + way.y * at
            const top = physics.world.castRay(new RAPIER.Ray({ x, y: line + 5, z }, { x: 0, y: - 1, z: 0 }), 5, true, flags)
            top && test(x, line + 5 - top.timeOfImpact, z, line)
        }
        return this.isOver ? most : 0
    }

    // Cable and battery. A new drive has new ones
    age(delta, load)
    {
        const { trail } = this, { run } = trail
        if(this.owner !== run)
        {
            this.owner = run
            this.worn = { cable: 1, cell: 1 }
            this.isFrayed = this.isFlat = false
        }
        if(!run || !trail.extreme?.course?.isWorn)
            return
        this.worn = wear(this.worn, delta, { load, isIn: this.isIn, isOver: this.isOver, isRunning: trail.kit.isRunning })
        if(this.worn.cable < 0.5 && !this.isFrayed)
        {
            this.isFrayed = true
            trail.warn('The cable frays: lead it past the rocks', 'gust')
        }
        const isFlat = this.worn.cell < 0.2
        if(isFlat && !this.isFlat)
            trail.warn('The battery is low. Let the engine charge it', 'gust')
        this.isFlat = isFlat || this.isFlat && this.worn.cell < 0.35
    }

    /**
     * For CarPhysics.js
     */
    begin(car)
    {
        this.arm.copy(this.place()).sub(car.middle)
        this.at = (this.at ??= new THREE.Vector3()).copy(this.nose)
        if(this.sling)
        {
            this.arm.copy(this.getFront(this.at)).sub(car.middle)
            this.at2 = this.getBack(this.at2 ??= new THREE.Vector3())
            this.arm2 = (this.arm2 ??= new THREE.Vector3()).copy(this.at2).sub(car.middle)
        }
        this.sum = this.steps = 0
    }

    step(h, car)
    {
        if(this.out < 1)
            return
        const { arm, at, way, over, target } = this, { speed: v, turning: w } = car
        // The drum turns all the time, not once for each image: at 30 of them the line would go tight and slack in turns
        this.length = clamp(this.length - this.speed * h, SHORTEST, REEL + 3)
        const x = v.x + w.y * arm.z - w.z * arm.y, y = v.y + w.z * arm.x - w.x * arm.z, z = v.z + w.x * arm.y - w.y * arm.x
        at.x += x * h
        at.y += y * h
        at.z += z * h
        if(this.sling)
            return this.stepSling(h, car, x * h, y * h, z * h)
        way.copy(this.isOver ? over : target).sub(at)
        const near = way.length() || 0.001
        way.divideScalar(near)
        const stretch = near + (this.isOver ? over.distanceTo(target) : 0) - this.length, most = this.most
        let pull = 0
        if(stretch > 0)
            // Straight it pulls back at once, but not with a jump
            pull = clamp(STIFF * stretch - DAMP * (x * way.x + y * way.y + z * way.z) * Math.min(1, stretch * 8), 0, most) * (this.isOver ? EDGE : 1)
        this.sum += pull
        this.steps++
        if(pull > 0)
            car.addImpulse(way.x * pull * h, way.y * pull * h, way.z * pull * h, arm)
    }

    // One line, so the same tension at both ends. "x", "y", "z": how far the rollers went
    stepSling(h, car, x, y, z)
    {
        const { arm, arm2, at, at2, way, target } = this, { speed: v, turning: w } = car, way2 = this.way2 ??= new THREE.Vector3()
        const x2 = (v.x + w.y * arm2.z - w.z * arm2.y) * h, y2 = (v.y + w.z * arm2.x - w.x * arm2.z) * h, z2 = (v.z + w.x * arm2.y - w.y * arm2.x) * h
        at2.x += x2
        at2.y += y2
        at2.z += z2
        const near = way.copy(target).sub(at).length() || 0.001, near2 = way2.copy(target).sub(at2).length() || 0.001
        way.divideScalar(near)
        way2.divideScalar(near2)
        const stretch = near + near2 - this.length, closing = (x * way.x + y * way.y + z * way.z + x2 * way2.x + y2 * way2.y + z2 * way2.z) / h
        const pull = stretch > 0 ? clamp(STIFF * stretch - DAMP * closing * Math.min(1, stretch * 8), 0, this.most) : 0
        this.sum += pull
        this.steps++
        if(pull > 0)
        {
            car.addImpulse(way.x * pull * h, way.y * pull * h, way.z * pull * h, arm)
            car.addImpulse(way2.x * pull * h, way2.y * pull * h, way2.z * pull * h, arm2)
        }
    }

    end()
    {
        const now = this.steps ? this.sum / this.steps : 0
        this.tension += (now - this.tension) * 0.45
    }

    /**
     * Once for each step of the game, "delta" in real seconds. Returns why it let go, if it did
     */
    update(delta)
    {
        const { trail, game } = this
        if(!this.isOn)
        {
            this.charge = Math.min(1, this.charge + delta * 0.05)
            this.age(delta, 0)
            return
        }
        const { player } = game, strength = this.strength, side = this.isRear ? - 1 : 1
        this.most = MOST * strength
        if(this.vehicle)
        {
            const bot = trail.run?.bots.find(({ rider }) => rider.mesh.position === this.vehicle.position)
            // A rival on the hook waits
            if(bot)
                bot.rest = Math.max(bot.rest, 0.5)
            this.target.copy(this.vehicle.position).y += 0.2
        }
        this.place()
        // Somebody carries the hook to its place
        if(this.out < 1)
        {
            this.out = Math.min(1, this.out + delta / this.time)
            if(this.out === 1)
            {
                hookSound(this.target)
                game.haptics?.play('land', 0.4)
                this.isGround && game.world.effects.burst('dust', this.target, 7, 1.6, 1.1, 0.6)
            }
            return
        }
        this.wait -= delta
        if(this.wait < 0 && !this.vehicle && !this.sling)
        {
            this.wait = 0.22
            this.look()
        }
        this.distance = this.measure()
        this.load = clamp(this.tension / this.most, 0, 1)
        const isLoose = this.distance < this.length - 0.04, drives = player.accelerating * side > 0.2
        // The accelerator turns it too, but only when it is pressed anew: a foot that was on it already doesn't pull right away
        this.isArmed ||= !drives
        // Driven past the anchor, the line would be pulled over the own car
        const isAcross = !this.sling && this.distance > 2 && this.getAway(this.isOver ? this.over : this.target) < ACROSS
        this.isAcross !== isAcross && isAcross && trail.warn('The line leads over the car. Turn towards it', 'gust')
        this.isAcross = isAcross
        this.isIn = (this.reel > 0 || this.reel === 0 && drives && this.isArmed) && !this.isHot && !isAcross
        // Wound on by hand it is quick, with a load the motor sets the pace and gives up slowly
        const wanted = this.reel < 0 ? - 2.4 : this.isIn && this.length > SHORTEST ? isLoose ? FAST : SLOW * getPace(this.worn.cell) * Math.sqrt(strength) * clamp(1.06 - this.load ** 2, 0, 1) : 0
        // The same drum at 30 images a second as at 144. How far it turns: step()
        const old = this.speed
        this.speed = wanted + (old - wanted) * Math.exp(- delta * (Math.abs(wanted) < Math.abs(old) ? 11 : 4.5))
        if(this.load > 0.985 && this.speed > 0)
            this.speed = 0
        // More than it holds: the brake of the drum slips
        if(this.load > 0.97)
            this.length = Math.min(REEL + 3, Math.max(this.length, this.distance - this.most / STIFF))
        this.turned += ((this.was ?? this.length) - this.length) / 0.08
        this.was = this.length
        this.charge = clamp(this.charge - (this.isIn ? delta * (0.003 + (isLoose ? 0 : this.load * this.load * 0.03)) : - delta * 0.03), 0, 1)
        if(this.charge === 0 && !this.isHot)
        {
            this.isHot = true
            trail.warn('The winch is hot. It holds, let it cool down', 'gust')
        }
        else if(this.charge > 0.25)
            this.isHot = false
        this.age(delta, isLoose ? 0 : this.load)
        this.creak -= delta
        if(this.load > 0.45 && this.creak < 0)
        {
            this.creak = 0.25 + Math.random() * 0.6 * (1.3 - this.load)
            creakSound(this.load)
            Math.random() < 0.4 && this.trail.feel?.wild.cable(this.load)
            this.load > 0.7 && game.haptics?.play('road', this.load)
        }
        // Against it, or let out behind a car that stays where it is
        if(game.physicalVehicle.handbrake && (this.isIn && this.load > 0.9 || this.reel < 0 && isLoose && this.length > this.distance + 1))
            trail.warn('The handbrake holds the car', 'gust')
        // A stake works itself loose
        this.strain = this.isGround && this.load > 0.93 ? this.strain + delta : Math.max(0, this.strain - delta)
        if(this.strain > STAKE * 0.45 && !this.isTold)
        {
            this.isTold = true
            trail.warn('The stake gives way: help with the wheels', 'gust')
        }
        else if(this.strain === 0)
            this.isTold = false
        if(this.strain > STAKE)
        {
            snapSound()
            game.world.effects.burst('dust', this.target, 12, 2.6, 2.4, 0.8)
            return 'The stake came out'
        }
        if(this.distance > REEL + 4.5 + (this.sling ? 3 : 0))
            return 'The line ran out'
        // Up at the tree
        if(this.distance < 1.55 && this.length < 1.7)
            return 'There'
    }
}

/**
 * What is seen of both: the lines, a belt or a stake where they hold, a blanket on the line. Rollers, drum and hook come from
 * scripts/winch.py and sit on the bumpers of the car. A line that isn't used is wound up, with its hook at the rollers
 */
export class WinchView
{
    constructor(trail, RopeView)
    {
        this.trail = trail
        this.game = trail.game
        this.ropes = new RopeView(this.game, trail.ropeGeometry)
        const material = this.game.world.biomes.material
        const add = (parts) =>
        {
            const mesh = new THREE.Mesh(withTint(mergeGeometries(parts), 1.3), material)
            mesh.visible = false
            mesh.castShadow = true
            this.game.scene.add(mesh)
            return mesh
        }
        const { PI } = Math
        this.sets = [ 0, 1 ].map(() => ({
            belt: add([ part(new THREE.TorusGeometry(0.3, 0.05, 4, 16), '#f2b21c', [ 0, 0, 0 ], [ PI / 2, 0, 0 ], [ 1, 1, 2.6 ]), ball(0.075, '#c9ccd0', [ 0.31, 0, 0 ]) ]),
            stake: add([ tube(0.045, 0.03, 0.95, 7, '#aeb3b8', [ 0, - 0.12, 0 ], [ 0, 0, 0.32 ]), box(0.3, 0.05, 0.3, '#ff8a1e', [ 0.02, 0.0, 0 ]), tube(0.09, 0.09, 0.06, 8, '#7a7f85', [ - 0.15, 0.34, 0 ], [ 0, 0, 0.32 ]) ]),
            cloth: add([ box(0.5, 0.035, 0.34, '#ff7a14', [ 0, 0.05, 0 ]), box(0.5, 0.3, 0.03, '#ff7a14', [ 0, - 0.1, 0.17 ], [ 0.12, 0, 0 ]), box(0.5, 0.3, 0.03, '#ff7a14', [ 0, - 0.1, - 0.17 ], [ - 0.12, 0, 0 ]), box(0.1, 0.042, 0.36, '#ffe9c4', [ 0, 0.052, 0 ]) ])
        }))
        this.axis = new THREE.Vector3(1, 0, 0)
        this.way = new THREE.Vector3()
        this.turn = new THREE.Quaternion()
        this.items = []
        this.gears = null               // For each winch: { mount, drum, hook, coil }
        this.corners = [ new THREE.Vector3(), new THREE.Vector3() ]
        this.ends = [ new THREE.Vector3(), new THREE.Vector3() ]
    }

    // Its file. Asked for while the map loads
    fetch()
    {
        return this.game.resourcesLoader.load([ [ 'model', 'vehicle/winch.glb?cb=1', 'gltf' ] ])
    }

    // Once a car is there. Without the file the lines are seen all the same
    load()
    {
        this.isAsked = true
        this.fetch().then(({ model }) =>
        {
            const { truck } = this.trail, meshes = {}
            for(const name of [ 'mount', 'drum', 'hook' ])
            {
                const { index, attributes } = model.scene.getObjectByName(name).geometry, geometry = meshes[name] = new THREE.BufferGeometry()
                geometry.setIndex(index)
                for(const [ key, from ] of [ [ 'position', 'position' ], [ 'normal', 'normal' ], [ 'ink', 'color' ], [ 'look', 'color_1' ] ])
                    geometry.setAttribute(key, attributes[from])
            }
            // The line on the drum is a part of its own: it gets thinner as the line runs out
            const { index, attributes: { position } } = meshes.drum, coil = [], rest = [], isLine = (i) => Math.abs(position.getZ(i)) < 0.139
            for(let i = 0; i < index.count; i += 3)
            {
                const corners = [ index.getX(i), index.getX(i + 1), index.getX(i + 2) ]
                ;(corners.every(isLine) ? coil : rest).push(...corners)
            }
            meshes.coil = meshes.drum.clone().setIndex(coil)
            meshes.drum.setIndex(rest)
            this.gears = [ 0, 1 ].map(() =>
            {
                const [ mount, drum, hook, coil ] = [ 'mount', 'drum', 'hook', 'coil' ].map((name) => { const mesh = new THREE.Mesh(meshes[name], truck.plain); mesh.name = `winch ${name}`; mesh.castShadow = name !== 'drum' && name !== 'coil'; return mesh })
                drum.add(coil)
                drum.position.x = BACK
                mount.add(drum)
                truck.body.add(mount)
                return { mount, drum, hook, coil }
            })
        }).catch((error) => { console.warn('The winch did not load:', error.message) })
    }

    // On the bumpers of this car: the first in front, the second behind
    fit(name)
    {
        this.fitted = name
        this.gears.forEach(({ mount }, i) =>
        {
            mount.position.set(...getSocket(name, i === 1), 0)
            mount.rotation.y = i ? Math.PI : 0
        })
    }

    // At the rollers, hanging down
    stow({ mount, hook, coil })
    {
        coil.scale.setScalar(1)
        if(hook.parent === mount)
            return
        mount.add(hook)
        hook.scale.setScalar(1)
        hook.position.set(0.035, 0, 0)
        hook.rotation.set(0, 0, 1.78)
    }

    update(delta)
    {
        const { trail, items, sets, way, axis, game: { scene } } = this, { truck } = trail
        items.length = 0
        if(truck.isOn && !this.isAsked)
            this.load()
        if(this.gears && this.fitted !== truck.name)
            this.fit(truck.name)
        const used = [ null, null ]
        ;[ trail.first, trail.second ].forEach((winch, i) =>
        {
            const set = sets[i], isOn = winch.isOn, isDone = isOn && winch.out === 1
            for(const name in set)
                set[name].visible = isOn
            if(!isOn)
                return
            const { target, over, tip: end, load } = winch, gear = this.gears?.[winch.isRear ? 1 : 0]
            // Where the rollers are drawn: the body leans on its springs, the hull of the physics doesn't
            const from = winch.place()
            if(gear)
            {
                used[winch.isRear ? 1 : 0] = winch
                gear.mount.updateWorldMatrix(true, false)
                from.setFromMatrixPosition(gear.mount.matrixWorld)
            }
            // In a bow to where it is hooked on
            if(isDone)
                end.copy(target)
            else
            {
                const k = winch.out * winch.out * (3 - 2 * winch.out)
                end.lerpVectors(from, target, k)
                end.y += Math.sin(k * Math.PI) * (0.5 + from.distanceTo(target) * 0.05)
            }
            const isOver = isDone && winch.isOver, near = isOver ? over : end, loose = isDone ? Math.max(0, winch.length - winch.distance) : from.distanceTo(end) * 0.04
            way.copy(near).sub(from)
            let start = from
            // Around the corner of the bumper, not through the car
            if(winch.isAcross && gear && !winch.sling)
            {
                const side = Math.sign(way.dot(this.game.physicalVehicle.sideward)) || 1
                start = gear.mount.localToWorld(this.corners[i].set(0.02, 0, (winch.isRear ? - side : side) * CORNER))
                items.push({ key: `${i}c`, from, to: start, length: from.distanceTo(start) + 0.01, tension: Math.max(load, 0.3) })
            }
            if(winch.sling)
            {
                start = winch.getFront(this.front ??= new THREE.Vector3())
                items.push({ key: `${i}c`, from, to: start, length: from.distanceTo(start) + 0.01, tension: Math.max(load, 0.3) })
            }
            way.copy(isOver ? over : start).sub(end).normalize()
            // The line ends at the eye of the hook
            const eye = this.ends[i].copy(end).addScaledVector(way, Math.min(0.37, start.distanceTo(end) * 0.8))
            if(isOver)
                items.push({ key: `${i}a`, from: start, to: over, length: start.distanceTo(over) + loose, tension: load }, { key: `${i}b`, from: over, to: eye, length: over.distanceTo(eye) + 0.02, tension: load })
            else
                items.push({ key: `${i}a`, from: start, to: eye, length: start.distanceTo(eye) + loose, tension: load })
            // Around the block and back to the sill
            if(winch.sling && isDone)
            {
                const back = winch.getBack(this.back ??= new THREE.Vector3())
                items.push({ key: `${i}s`, from: end, to: back, length: end.distanceTo(back) + loose * 0.5, tension: load })
            }
            if(gear)
            {
                const { hook, drum, coil } = gear
                hook.parent === scene || scene.add(hook)
                hook.scale.setScalar(SIZE)
                hook.position.copy(eye)
                hook.quaternion.setFromUnitVectors(axis, way)
                drum.rotation.z = winch.turned
                const full = 1 - 0.34 * clamp(winch.length / REEL, 0, 1)
                coil.scale.set(full, full, 1)
            }
            set.belt.visible = isDone && !winch.isGround && !winch.vehicle
            set.belt.position.copy(target)
            set.belt.rotation.y = Math.atan2(- way.z, way.x)
            set.stake.visible = isDone && winch.isGround
            set.stake.position.copy(target)
            // Bends to the car before it comes out
            set.stake.rotation.set(0, Math.atan2(- way.z, way.x), - winch.strain * 0.07 - load * 0.08)
            const chain = this.ropes.chains.get(`${i}a`), middle = chain?.[7]
            set.cloth.visible = isDone && !!middle && start.distanceTo(near) > 3
            if(set.cloth.visible)
            {
                set.cloth.position.copy(middle)
                set.cloth.rotation.set(0, Math.atan2(- way.z, way.x), Math.asin(clamp(way.y, - 0.9, 0.9)))
            }
        })
        this.gears?.forEach((gear, i) => { used[i] || this.stow(gear) })
        if(items.length || this.wasOn)
            this.ropes.update(items, delta)
        this.wasOn = items.length > 0
    }
}
