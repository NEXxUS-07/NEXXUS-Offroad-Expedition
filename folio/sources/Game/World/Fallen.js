import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { ball, tube } from './Props.js'
import { clamp } from '../utilities/maths.js'
import { sway } from '../../data/extreme.js'

const RADIUS = 0.56, STUMP = 1.1
const GOES = 0.8, RESTS = 1.32, ROLLS = 0.4      // Turned so far its roots let go, before the cable pulls along it instead of across, and it rolls to where it stays, that fast

/**
 * A tree across the trail that no car gets over. Its roots still hold on one side: with the hook on its thin end the winch turns it out of the
 * way like a gate. Only the pull of the line moves it, and what was turned stays turned. Most of the way round the roots give up and it rolls aside. Friends hear how far it is, and the furthest counts
 */
export class Fallen
{
    // "side": where its roots are, "long": metres to the thin end
    constructor(extreme, { metres, side, long })
    {
        this.game = Game.getInstance()
        this.extreme = extreme
        this.metres = metres
        this.long = long
        this.turned = 0
        this.told = 0
        const { terrain, physics, RAPIER, scene } = this.game, { trail } = extreme, root = trail.getPlace(metres, side), end = trail.getPlace(metres, side - Math.sign(side) * long), way = Math.sign(side)
        this.root = new THREE.Vector3(root.x, terrain.getHeight(root.x, root.z) + RADIUS * 0.8, root.z)
        this.angle = Math.atan2(end.z - root.z, end.x - root.x)
        // Turned towards whoever comes up the trail
        const back = trail.getPlace(metres - 5, side), to = Math.atan2(back.z - root.z, back.x - root.x) - this.angle
        this.way = Math.sign(Math.atan2(Math.sin(to), Math.cos(to))) || way
        const bark = '#4d3a2c', moss = '#5d6b36', branches = Array.from({ length: 9 }, (_, i) =>
        {
            const at = long * (0.42 + i * 0.062), a = i * 2.4
            return tube(0.025, 0.07, 1.1, 5, i % 3 ? bark : moss, [ at + 0.2, Math.cos(a) * 0.75, Math.sin(a) * 0.75 ], [ a, 0, - 0.5 ])
        })
        this.mesh = extreme.getMesh([
            tube(RADIUS * 0.72, RADIUS, long, 11, bark, [ long / 2, 0, 0 ], [ 0, 0, - Math.PI / 2 ]), ...[ 0.7, 1.9, 3.3 ].map(at => ball(0.3, moss, [ at, 0.2, 0.05 ], [ 1.7, 0.6, 1 ])),
            ...Array.from({ length: 7 }, (_, i) => tube(0.03, 0.11, STUMP, 5, i % 2 ? '#3b2b20' : bark, [ - 0.25, Math.cos(i * 0.9) * 0.45, Math.sin(i * 0.9) * 0.45 ], [ i * 0.9, 0, 0.9 ])), ...branches
        ])
        this.mesh.position.copy(this.root)
        scene.add(this.mesh)
        this.body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(this.root.x, this.root.y, this.root.z))
        const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), - Math.PI / 2)
        physics.world.createCollider(RAPIER.ColliderDesc.cylinder(long / 2, RADIUS * 0.9).setTranslation(long / 2, 0, 0).setRotation(turn).setFriction(0.7), this.body)
        // The branches at the thin half stand up: no wheel climbs over them
        physics.world.createCollider(RAPIER.ColliderDesc.cuboid(long * 0.3, 0.62, RADIUS * 0.8).setTranslation(long * 0.68, 0.5, 0).setFriction(0.3), this.body)
        // What the hook holds: moves with the thin end. In the way of the winch it is a vehicle that nobody drives
        this.tip = { position: new THREE.Vector3() }
        this.put(0)
    }

    get isOpen()
    {
        return this.turned > 1.2
    }

    put(turned)
    {
        this.turned = turned
        const angle = this.angle + this.way * turned, { mesh, body, root, tip, long } = this, reach = long - 0.5
        const x = root.x + Math.cos(angle) * reach, z = root.z + Math.sin(angle) * reach, y = this.game.terrain.getHeight(x, z) + RADIUS * 0.7
        tip.position.set(x, y, z)
        mesh.rotation.set(0, - angle, Math.atan2(y - root.y, reach), 'YXZ')
        const { quaternion: q } = mesh
        body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
    }

    // In the fixed steps, "delta" in real seconds
    step(delta)
    {
        if(this.turned > GOES && this.turned < RESTS)
            this.put(Math.min(RESTS, this.turned + ROLLS * delta))
        const { trail } = this.extreme, winch = [ trail.first, trail.second ].find(({ isOn, out, vehicle }) => isOn && out === 1 && vehicle === this.tip)
        if(!winch)
            return this.look()
        const { root, tip } = this, { nose } = winch, a = Math.atan2(tip.position.z - root.z, tip.position.x - root.x), b = Math.atan2(nose.z - tip.position.z, nose.x - tip.position.x)
        // Only the part of the pull that is across the trunk turns it
        const across = Math.sin(b - a) * this.way, turned = clamp(this.turned + sway(winch.tension, across) * delta, 0, 1.4)
        if(turned !== this.turned)
            this.put(turned)
        this.look()
    }

    // Says once that the way is free, and tells friends in steps
    look()
    {
        const { turned } = this, { trail } = this.extreme
        if(this.isOpen && !this.isDone)
        {
            this.isDone = true
            trail.warn('The way is free', 'good')
        }
        if(turned - this.told > 0.2 || this.isDone && !this.isSaid)
        {
            this.isSaid = this.isDone
            this.told = turned
            this.tell()
        }
    }

    tell()
    {
        const { run } = this.extreme
        run?.isTogether && this.game.party?.link.say({ e: 'trail-tree', r: run.seed, m: this.metres, a: Math.round(this.turned * 100) }, `trail-tree-${this.metres}`)
    }

    hear(turned)
    {
        if(Number.isFinite(turned) && turned > this.turned)
        {
            this.told = clamp(turned, 0, 1.4)
            this.put(this.told)
            this.isDone = this.isSaid = this.isOpen
        }
    }

    remove()
    {
        this.mesh.removeFromParent()
        this.mesh.geometry.dispose()
        this.game.physics.world.removeRigidBody(this.body)
    }
}
