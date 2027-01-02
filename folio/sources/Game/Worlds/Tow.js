import * as THREE from 'three/webgpu'
import { roll, isParked, TOWS } from '../../data/lastbus.js'
import { clamp } from '../utilities/maths.js'

const SEEN = 120, SAYS = 0.4, CATCH = 4          // Metres from which on it is there, metres between two messages, metres a second it follows a friend's

/**
 * Something on wheels that somebody left in the way. It rolls along its lane and nowhere else, and only the pull of a cable moves it, see "roll" in
 * data/lastbus.js. For the winch it is a vehicle that nobody drives, like the trees of World/Fallen.js. Friends hear how far it is, the furthest counts
 */
class Load
{
    constructor(loads, name)
    {
        Object.assign(this, { loads, name, item: TOWS[name], at: 0, speed: 0, heard: 0, told: 0, pull: 0, mesh: null, body: null })
        this.game = loads.game
        this.most = this.item.to - this.item.from
        this.tip = { position: new THREE.Vector3() }
        this.middle = new THREE.Vector3()
        this.way = new THREE.Vector3(1, 0, 0)
        this.turn = new THREE.Quaternion()
    }

    get isOpen() { return isParked(this.name, this.at) && this.speed === 0 }

    spot(metres, out)
    {
        const { from, to, side: [ a, b ] } = this.item, k = clamp((metres - from) / (to - from), 0, 1), { trail } = this.game.world, { x, z } = trail.getPlace(metres, a + (b - a) * k * k * (3 - 2 * k))
        return out.set(x, this.game.terrain.getHeight(x, z), z)
    }

    place()
    {
        const { from, long, high } = this.item, metres = from + this.at, back = this.spot(metres - long * 0.36, this.back ??= new THREE.Vector3()), front = this.spot(metres + long * 0.36, this.front ??= new THREE.Vector3())
        this.way.copy(front).sub(back).normalize()
        this.middle.copy(front).add(back).multiplyScalar(0.5)
        this.turn.setFromEuler((this.euler ??= new THREE.Euler()).set(0, Math.atan2(- this.way.z, this.way.x), Math.asin(clamp(this.way.y, - 0.9, 0.9)), 'YZX'))
        this.tip.position.copy(this.middle).addScaledVector(this.way, long / 2).y += high - 0.2
        if(this.body)
        {
            const { x, y, z, w } = this.turn
            this.body.setNextKinematicTranslation({ x: this.middle.x, y: this.middle.y, z: this.middle.z })
            this.body.setNextKinematicRotation({ x, y, z, w })
        }
    }

    // A car in front of it holds it up: it never pushes one
    isBlocked()
    {
        const { game: { physicalVehicle, party }, middle, way, item: { long, wide } } = this, flat = Math.hypot(way.x, way.z) || 1
        return [ physicalVehicle.position, ...[ ...party?.riders.values() ?? [] ].filter(rider => rider.isKnown).map(rider => rider.position) ].some(({ x, y, z }) =>
        {
            const dx = x - middle.x, dz = z - middle.z, along = (dx * way.x + dz * way.z) / flat, across = (dz * way.x - dx * way.z) / flat
            return along > 0 && along < long / 2 + 2.3 && Math.abs(across) < wide / 2 + 0.95 && Math.abs(y - middle.y) < 3
        })
    }

    // In the fixed steps, "delta" in real seconds
    step(delta)
    {
        const { item: { mass, isRail }, way, tip, game: { world: { trail } } } = this
        this.pull = 0
        for(const winch of [ trail.first, trail.second ])
            if(winch.isOn && winch.out === 1 && winch.vehicle === this.tip)
            {
                const x = winch.nose.x - tip.position.x, y = winch.nose.y - tip.position.y, z = winch.nose.z - tip.position.z
                this.pull += winch.tension * (x * way.x + y * way.y + z * way.z) / (Math.hypot(x, y, z) || 1)
            }
        const was = this.at, next = roll(this, { pull: this.pull, slope: way.y, mass, isRail, most: this.most, isBlocked: this.isBlocked() }, delta)
        Object.assign(this, next)
        if(this.heard > this.at)
            this.at = Math.min(this.heard, this.at + CATCH * delta)
        if(this.at === was)
            return this.isOpen && this.told < this.at && this.tell()
        this.place()
        this.loads.onMove(this)
        Math.abs(this.at - this.told) > SAYS && this.tell()
    }

    tell()
    {
        const { world: { trail: { run } }, party } = this.game
        this.told = this.at
        run?.isTogether && party?.link.say({ e: 'trail-tow', r: run.seed, n: this.name, a: Math.round(this.at * 10) }, `trail-tow-${this.name}`)
    }

    put(at)
    {
        Object.assign(this, { at: clamp(at, 0, this.most), speed: 0, heard: 0, told: at })
        this.place()
    }

    show(isNear)
    {
        const { game: { scene, physics, RAPIER, world: { landmarks } }, item: { part, long, wide, high, mass } } = this
        if(isNear && !this.mesh && landmarks?.name === 'deadzone')
        {
            const source = landmarks.items.find(({ kind, isFar }) => kind === part && !isFar)
            if(!source)
                return
            this.mesh = new THREE.Mesh(source.mesh.geometry, landmarks.material)
            this.mesh.castShadow = this.mesh.receiveShadow = true
            this.mesh.name = `load ${this.name}`
            scene.add(this.mesh)
            this.place()
            const { middle: { x, y, z }, turn } = this
            this.body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z).setRotation({ x: turn.x, y: turn.y, z: turn.z, w: turn.w }))
            physics.world.createCollider(RAPIER.ColliderDesc.cuboid(long / 2, mass > 2 ? 1.2 : 0.55, wide / 2).setTranslation(0, mass > 2 ? 1.65 : high + 0.2, 0).setFriction(0.5), this.body)
        }
        else if(this.mesh && (!isNear || landmarks?.name !== 'deadzone'))
            this.hide()
    }

    hide()
    {
        this.mesh?.removeFromParent()
        this.body && this.game.physics.world.removeRigidBody(this.body)
        this.mesh = this.body = null
    }
}

export class Loads
{
    constructor(land, onMove)
    {
        this.game = land.game
        this.onMove = onMove
        this.items = Object.keys(TOWS).map(name => new Load(this, name))
        this.isOn = false
        this.game.ticker.steps.on(() => { this.isOn && this.items.forEach(item => { item.mesh && item.step(this.game.ticker.deltaScaled / 2) }) }, 3)
    }

    // What a hook can be put on, see getSpots of World/Trail.js
    get spots() { return this.isOn ? this.items.filter(({ mesh, isOpen }) => mesh && !isOpen) : [] }

    set(tows = {})
    {
        this.items.forEach(item => { item.at = item.heard = item.told = 0; item.speed = 0; item.start = tows[item.name] ?? 0 })
        this.isStale = true
    }

    hear({ r, n, a })
    {
        const item = r === this.game.world.trail.run?.seed && this.items.find(({ name }) => name === n)
        if(item && Number.isFinite(a) && a / 10 > item.at)
            item.heard = clamp(a / 10, 0, item.most)
    }

    tell() { this.items.forEach(item => { item.at > 0 && item.tell() }) }

    update(isOn)
    {
        const { trail } = this.game.world, { position } = this.game.player
        if(this.isOn && !isOn)
            this.items.forEach(item => { item.hide() })
        this.isOn = isOn
        if(!isOn)
            return
        if(this.isStale)
        {
            this.isStale = false
            this.items.forEach(item => { item.put(item.start) })
        }
        for(const item of this.items)
        {
            const { x, z } = trail.getPlace(item.item.from + item.at, 0)
            item.show(Math.hypot(x - position.x, z - position.z) < SEEN)
            if(!item.mesh)
                continue
            item.mesh.position.copy(item.middle)
            item.mesh.quaternion.copy(item.turn)
        }
    }
}
