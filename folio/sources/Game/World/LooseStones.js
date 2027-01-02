import * as THREE from 'three/webgpu'
import { getKnock, getSpin, isAway, isFree, settle } from '../../data/stones.js'
import { Game } from '../Game.js'
import { lerp } from '../utilities/maths.js'
import { buildStone, getScanMaterial, whenScans } from './Scans.js'
import { drop } from '../utilities/drop.js'

const COUNT = 12, AHEAD = 26, BEHIND = 9                // Metres of the trail. As many on a phone: a stone that is only there on a laptop is another trail
const EVERY = 4.5                                       // Metres from one that may lie there to the next
const DENSE = 1.1                                       // Tonnes of a cubic metre in the units of the physics: 2.5 is a car
const PLACES = { rock: 0.55, slope: 0.4, gravel: 0.45, dirt: 0.16, water: 0.2, sand: 0.08 }
const PULL = { before: 18, after: 11 }                 // Metres at a post for the winch without them: a tyre that is dragged over one can be thrown
const KEEP = 80                                         // Stones that are remembered where a car left them
const chance = (row, n) => { const v = Math.sin(row * 91.7 + n * 53.3) * 43758.5453; return v - Math.floor(v) }

/**
 * Stones that nothing holds: a tyre climbs on one, it turns away under the load, rolls or flies out behind. Only the few next to the car
 * are in the physics, and each lies at the same place for everybody. Where a car kicked one to it stays for the drive, and none lies where a
 * car is put back
 */
export class LooseStones
{
    constructor(trail)
    {
        this.game = Game.getInstance()
        this.trail = trail
        this.items = []
        this.rows = new Set()
        this.object = new THREE.Object3D()
        this.map = null
        this.moved = new Map()          // Row: where a car left it
        this.speed = new THREE.Vector3()
        // With the physics and not with the images: they roll the same way for everybody
        this.game.ticker.steps.on(() => { this.roll() }, 4)
    }

    build()
    {
        const { game: { quality, scene } } = this, most = COUNT
        drop(this.mesh)
        const geometry = buildStone('pale', { peak: 'peak', amazon: 'jungle', safari: 'savanna', redrock: 'redrock', japan: 'japan', deadzone: 'deadzone' }[this.map])
        geometry.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(most * 3).fill(0.95), 3))
        const mesh = this.mesh = new THREE.InstancedMesh(geometry, getScanMaterial(), most)
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        mesh.frustumCulled = false
        mesh.castShadow = !quality.isMobile
        mesh.receiveShadow = true
        mesh.visible = false
        scene.add(mesh)
        while(this.items.length < most)
        {
            this.items.push({ body: null, row: null, r: 0.25 })
        }
    }

    free(item)
    {
        if(item.row === null)
            return
        this.rows.delete(item.row)
        const { x, y, z } = item.body.translation()
        if(!this.trail.run?.drill && Math.hypot(x - item.x, z - item.z) > 0.25 && Number.isFinite(x + y + z))
        {
            this.moved.delete(item.row)
            this.moved.set(item.row, { x, z, turn: item.body.rotation() })
            this.moved.size > KEEP && this.moved.delete(this.moved.keys().next().value)
        }
        item.row = null
        this.game.physics.world.removeRigidBody(item.body)
        item.body = null
    }

    // All where the land has them
    clear()
    {
        this.hide()
        this.moved.clear()
    }

    hide()
    {
        for(const item of this.items)
            this.free(item)
        if(this.mesh)
            this.mesh.visible = false
        this.at = null
    }

    lay(item, row)
    {
        const { trail, game: { terrain, physics, RAPIER } } = this, metres = (row + 0.2 + chance(row, 1) * 0.6) * EVERY, side = (chance(row, 2) - 0.5) * 3.2, was = this.moved.get(row), { x, z } = was ?? trail.getPlace(metres, side)
        const r = item.r = lerp(0.15, 0.27, chance(row, 3) ** 1.4), ground = trail.bed.getGround(x, z, terrain.getHeight(x, z))
        // Not under a tyre and not in a cabin: it comes when the car has gone on
        if(!ground || !isAway(x, z, r, this.getCars()))
            return
        this.rows.add(row)
        item.row = row
        item.metres = metres
        Object.assign(item, { x, z, still: 0, rest: 0, isDown: true })
        item.speed ??= new THREE.Vector3()
        item.speed.set(0, 0, 0)
        const { x: a, y: b, z: c, w } = was?.turn ?? new THREE.Quaternion().setFromEuler(new THREE.Euler(chance(row, 4) * 6, chance(row, 5) * 6, 0))
        item.body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, ground.y + r * 0.92, z).setRotation({ x: a, y: b, z: c, w }).setLinearDamping(0.5).setAngularDamping(1.6))
        physics.world.createCollider(RAPIER.ColliderDesc.ball(r).setDensity(DENSE).setFriction(0.95).setRestitution(0.05).setCollisionGroups(physics.categories.object), item.body)
        item.body.sleep()
    }

    getCars()
    {
        const { trail } = this, cars = this.cars ??= []
        cars.length = 0
        cars.push(this.game.physicalVehicle.position)
        for(const { position } of trail.getVehicles?.() ?? [])
            cars.push(position)
        return cars
    }

    // Where a car is put back: the checkpoints, the start, and the last place that was saved
    getBack()
    {
        const { run, map } = this.trail, list = this.back ??= []
        list.length = 0
        list.push(run.from ?? 0, run.keep ?? 0)
        for(const metres of map.checks)
            list.push(metres + 4)
        return list
    }

    // One step of those that move: broken stones roll out soon, the later the steeper it is, knock on what they hit and lie down
    roll()
    {
        const { items, speed, game: { terrain, audio } } = this
        for(const item of items)
        {
            const { body } = item
            if(!body || body.isSleeping())
                continue
            const v = body.linvel(), { x, y, z } = body.translation()
            if(item.isDown)
            {
                item.isDown = false
                item.speed.copy(v)
            }
            const a = terrain.getHeight(x + 0.3, z) - terrain.getHeight(x - 0.3, z), b = terrain.getHeight(x, z + 0.3) - terrain.getHeight(x, z - 0.3), slope = Math.hypot(a, b) / 0.6
            body.setAngularDamping(getSpin(slope))
            item.rest -= 1 / 60
            const knock = getKnock(speed.copy(v).sub(item.speed).length(), item.r)
            if(knock > 0 && item.rest <= 0)
            {
                item.rest = 0.18
                audio.groups.get('hitDefault')?.playRandomNext?.(20 + knock * 90, { x, y, z })
            }
            item.speed.copy(v)
            if(settle(item, item.speed.length(), slope))
            {
                item.isDown = true
                item.still = 0
                body.setLinvel({ x: 0, y: 0, z: 0 }, false)
                body.setAngvel({ x: 0, y: 0, z: 0 }, false)
                body.sleep()
            }
        }
    }

    update()
    {
        const { trail, items, object, rows } = this, { run, metres } = trail
        if(!run || !trail.isHere || trail.aside > 12 || this.game.player.isFlying)
            return void (this.at !== null && this.at !== undefined && this.hide())
        if(this.run !== run)
        {
            this.run = run
            this.clear()
        }
        if(this.map !== trail.map.name)
        {
            this.clear()
            this.map = trail.map.name
            this.isReady = false
            whenScans(() => { this.build(); this.isReady = true })
        }
        if(!this.isReady || !trail.bed.isOn)
            return
        // Whoever turned round finds them on the way back too. Across the trail the way stays as it was
        const { along } = trail.now ?? {}, { forward } = this.game.physicalVehicle, turned = along ? along.x * forward.x + along.z * forward.z : 1, way = Math.abs(turned) > 0.3 ? Math.sign(turned) : this.way ?? 1
        if(this.at === null || this.at === undefined || Math.abs(metres - this.at) > 1.5 || way !== this.way)
        {
            this.at = metres
            this.way = way
            for(const item of items)
                if(item.row !== null && ((item.metres - metres) * way < - BEHIND || (item.metres - metres) * way > AHEAD + 8))
                    this.free(item)
            // The nearest first
            const near = Math.ceil((metres * way + 5) / EVERY), far = Math.floor((metres * way + AHEAD) / EVERY), last = Math.floor(trail.length / EVERY) - 3, back = this.getBack()
            for(let at = near; at <= far; at++)
            {
                const row = at * way
                if(row < 6 / EVERY || row > last)
                    continue
                if(rows.has(row) || chance(row, 6) > (PLACES[trail.bed.getKind((row + 0.5) * EVERY)] ?? 0))
                    continue
                if(!isFree((row + 0.5) * EVERY, back))
                    continue
                if(trail.aids.anchors.some(([ post ]) => post - (row + 0.5) * EVERY < PULL.before && (row + 0.5) * EVERY - post < PULL.after))
                    continue
                const item = items.find(item => item.row === null)
                if(!item)
                    break
                this.lay(item, row)
            }
        }
        let count = 0
        for(const { body, row, r } of items)
        {
            if(row === null)
                continue
            object.position.copy(body.translation())
            object.quaternion.copy(body.rotation())
            // The model stands on the ground with its middle at the foot
            object.scale.set(r * 1.08, r * 1.15, r * 1.08)
            object.updateMatrix()
            object.matrix.multiply(this.low ??= new THREE.Matrix4().makeTranslation(0, - 0.35, 0))
            this.mesh.setMatrixAt(count++, object.matrix)
        }
        this.mesh.count = count
        this.mesh.visible = count > 0
        this.mesh.instanceMatrix.needsUpdate = count > 0
    }
}
