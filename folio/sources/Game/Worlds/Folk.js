import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { withTint } from './Worlds.js'
import { getJoints, person } from './people.js'
import { clamp } from '../utilities/maths.js'

const SEES = 22, SHY = 3.4                      // Metres: from where the head follows a car, and from where somebody steps back
const TURN = 1.15                               // How far a head turns, in radians
const PACE = 0.95, STEP = 1.3                   // Metres a second on foot, and metres of two steps
const HABITS = {
    // What the arms do: how far each one swings forward and to the side, from the clock
    stand: () => [ 0, 0, 0, 0 ],
    read: (t) => [ Math.sin(t * 0.7) * 0.05, 0, Math.sin(t * 0.7) * 0.05, 0 ],
    work: (t) => { const busy = Math.sin(t * 0.37) > - 0.5 ? 1 : 0.15; return [ Math.sin(t * 3.1) * 0.13 * busy, Math.sin(t * 1.7) * 0.06, Math.sin(t * 2.6 + 1) * 0.12 * busy, Math.sin(t * 1.9) * 0.05 ] },
    saw: (t) => { const pull = Math.sin(t * 5) * (Math.sin(t * 0.45) > - 0.6 ? 0.2 : 0); return [ pull, 0, pull, 0 ] },
    wave: (t) => [ Math.sin(t * 1.3) * 0.06, Math.sin(t * 6) * 0.32, 0, 0 ],
    sweep: (t) => [ Math.sin(t * 2.4) * 0.14, Math.sin(t * 2.4) * 0.2, Math.sin(t * 2.4) * 0.14, Math.sin(t * 2.4) * 0.2 ]
}

/**
 * Somebody beside the trail who moves: breathes, does the work of the habit, looks at the car that comes, and steps back from one that comes too
 * close. With "path" somebody walks that many metres and back. "held" is what the right hand holds, "umbrella" goes up in the rain.
 * The feet stay on the ground: "ground" says how high it is at a place of the site, or it is flat
 */
export class Folk
{
    constructor(jobs, site, look, [ ahead, side ], turn, { habit = 'stand', held = [], path = 0, umbrella = null, phase = Math.random() * 9, ground = null } = {})
    {
        this.jobs = jobs
        this.site = site
        this.habit = HABITS[habit]
        this.path = path
        this.phase = phase
        this.ground = ground
        this.home = { x: ahead, z: side * site.side, turn }
        this.back = this.walked = 0
        this.group = new THREE.Group()
        this.group.position.set(ahead, site.ground, side * site.side)
        this.group.rotation.set(0, turn, 0, 'YXZ')
        site.group.add(this.group)
        const parts = { body: [], head: [], right: [ ...held ], left: [], legRight: [], legLeft: [] }, joints = getJoints(look)
        for(const piece of person(look))
            parts[piece.userData.part ?? 'body'].push(piece)
        // Legs of their own only for whoever walks
        if(!path)
            parts.body.push(...parts.legRight.splice(0), ...parts.legLeft.splice(0))
        for(const [ name, pieces ] of Object.entries(parts))
        {
            if(!pieces.length)
                continue
            const at = joints[name] ?? [ 0, 0, 0 ], mesh = new THREE.Mesh(withTint(mergeGeometries(pieces)).translate(- at[0], - at[1], - at[2]), jobs.land.material)
            mesh.position.set(...at)
            mesh.castShadow = mesh.receiveShadow = true
            this.group.add(this[name] = mesh)
        }
        if(umbrella)
        {
            this.umbrella = new THREE.Mesh(withTint(mergeGeometries(umbrella)), jobs.land.material)
            this.umbrella.castShadow = true
            this.group.add(this.umbrella)
        }
    }

    get visible() { return this.group.visible }
    set visible(value) { this.group.visible = value }

    // "car" is where it is in the space of the site
    update(time, delta, car, rain = 0)
    {
        const { group, head, home, path } = this, t = time + this.phase, dx = car.x - group.position.x, dz = car.z - group.position.z, away = Math.hypot(dx, dz)
        // Away from the trail, and back once there is room
        this.back += ((away < SHY ? 1.3 : 0) - this.back) * Math.min(1, delta * (away < SHY ? 5 : 0.8))
        let { x, turn } = home, isWalking = false
        if(path)
        {
            // Waits at both ends, and while a car is close
            isWalking = away > 9
            this.walked += isWalking ? delta * PACE : 0
            const round = (this.walked + this.phase) % (path * 2 + 8), gone = round < path + 4 ? Math.min(round, path) : Math.max(0, 2 * path + 4 - round)
            isWalking &&= round < path || round > path + 4 && round < 2 * path + 4
            x += gone - path / 2
            turn = round < path + 2 ? 0 : Math.PI
            this.turned = (this.turned ?? turn) + clamp(turn - (this.turned ?? turn), - delta * 3, delta * 3)
            turn = this.turned
            const swing = isWalking ? Math.sin(this.walked * 2 * Math.PI / STEP) : 0
            this.stride = (this.stride ?? 0) + (swing - (this.stride ?? 0)) * Math.min(1, delta * 14)
            this.legRight.rotation.z = this.stride * 0.42
            this.legLeft.rotation.z = - this.stride * 0.42
        }
        group.position.x = x
        group.position.z = home.z + Math.sign(home.z) * this.back
        group.position.y = this.ground ? this.ground(group.position.x, group.position.z) : this.site.ground
        group.rotation.y = turn
        // The body breathes, the head follows the car as far as a neck goes
        const wanted = away < SEES ? Math.atan2(- dz, dx) - turn : Math.sin(t * 0.31) * 0.35, off = Math.atan2(Math.sin(wanted), Math.cos(wanted)), isBehind = Math.abs(off) > 2.3
        head.rotation.y += ((isBehind ? 0 : clamp(off, - TURN, TURN)) - head.rotation.y) * Math.min(1, delta * 3.5)
        this.body.scale.setScalar(1 + Math.sin(t * 1.4) * 0.004)
        const isUp = !!this.umbrella && rain > 0.08, [ a, b, c, d ] = this.habit(t)
        this.right.rotation.set(b, 0, isUp ? 0 : a - (this.stride ?? 0) * 0.3)
        this.left.rotation.set(d, 0, c + (this.stride ?? 0) * 0.3)
        if(this.umbrella)
            this.umbrella.visible = isUp
    }
}
