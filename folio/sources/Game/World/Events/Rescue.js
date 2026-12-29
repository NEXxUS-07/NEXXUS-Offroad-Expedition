import * as THREE from 'three/webgpu'
import { drag } from '../../../data/events.js'
import { OtherCar } from '../OtherCar.js'
import { getIceMaterial } from '../Surfaces.js'
import { crack } from './sounds.js'
import { Scene } from './Scene.js'

const HIGH = 1.32               // The middle of a car above its ground
const DEEP = 0.34               // How far it has broken into the snow
const SHARE = 0.4               // Seconds between two words of how far it is

/**
 * A frozen lake with a pressed way along its shore, and a car that is stuck where it ends. The ice lies on firm ground. The car hangs on a line of its own: it comes
 * along the trail as far as it is pulled, never back, and stands on firm ground at the end
 */
export class Rescue extends Scene
{
    constructor(...parameters)
    {
        super(...parameters)
        const { stuck } = this.spec
        for(const line of this.lines)
            line.look === 'lake' && this.addSheet(line, getIceMaterial())
        this.position = new THREE.Vector3()
        this.quaternion = new THREE.Quaternion()
        this.euler = new THREE.Euler()
        this.car = new OtherCar(stuck.car, stuck.paint)
        this.car.isOff = true
        this.vehicles = [ { position: this.position, id: null } ]
        this.speed = { speed: 0 }
        this.isMine = false
        this.wait = this.ring = 0
        this.pose()
        const { RAPIER, physics } = this.game, { x, y, z } = this.position
        this.body = this.addBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z).setRotation(this.quaternion), RAPIER.ColliderDesc.cuboid(1.95, 0.62, 0.86).setFriction(0.4).setCollisionGroups(physics.categories.object))
    }

    // Where it is, from how far it has come
    pose()
    {
        const { stuck } = this.spec, { done } = this.clock, spot = this.getSpot(stuck.from + (stuck.to - stuck.from) * done, stuck.side + done * 0.3), ahead = this.getSpot(stuck.from + (stuck.to - stuck.from) * done + 1.2, stuck.side + done * 0.3), left = 1 - done
        this.angle = spot.angle
        this.position.set(spot.x, spot.y + HIGH - DEEP * left, spot.z)
        this.quaternion.setFromEuler(this.euler.set(0.13 * left, spot.angle, Math.atan2(ahead.y - spot.y, 1.2) - 0.09 * left, 'YXZ'))
    }

    step(delta)
    {
        const { clock, spec: { stuck }, trail, body } = this
        const winch = clock.state === 'active' || clock.state === 'cue' ? [ trail.first, trail.second ].find(({ isOn, out, vehicle }) => isOn && out === 1 && vehicle?.position === this.position) : null
        const before = clock.done
        if(winch && clock.done < 1)
        {
            // Only what pulls it out counts, not what pulls it back or aside
            const { nose } = winch, x = nose.x - this.position.x, z = nose.z - this.position.z, long = Math.hypot(x, z) || 1, along = (x * Math.cos(this.angle) - z * Math.sin(this.angle)) / long
            const way = drag(this.speed, stuck, winch.tension * Math.max(0, along), delta)
            if(way > 0)
            {
                this.isMine = true
                clock.done = Math.min(1, clock.done + way / (stuck.to - stuck.from))
            }
        }
        else
            this.speed.speed = 0
        if(this.last !== clock.done)
        {
            this.last = clock.done
            this.pose()
            body.setNextKinematicTranslation(this.position)
            body.setNextKinematicRotation(this.quaternion)
        }
        this.wait -= delta
        if(before < clock.done && (this.wait < 0 || clock.done === 1))
        {
            this.wait = SHARE
            this.owner.tell()
        }
        if(before < 1 && clock.done === 1)
        {
            winch && trail.release()
            this.isMine && this.owner.pay(this.spec, 'Pulled out')
        }
    }

    draw(delta)
    {
        const { car, position, quaternion, game, trail, clock } = this, { x, z } = game.view.camera.position, away = Math.hypot(position.x - x, position.z - z)
        car.setVisible(away < 100, away < 45)
        away < 100 && car.update(Math.max(delta, 0.001), position, quaternion, away)
        car.setLights(0, false, clock.done < 1)
        const [ lake ] = this.lines
        this.ring -= delta
        if(this.ring < 0 && trail.metres > lake.from && trail.metres < lake.to && Math.abs(trail.side - lake.side) < lake.half && game.physicalVehicle.xzSpeed > 0.8)
        {
            this.ring = 0.5 + Math.random() * 1.4
            crack(0.5)
        }
    }

    show(delta)
    {
        super.show(delta)
        this.isNear || this.car.setVisible(false)
    }

    clear()
    {
        super.clear()
        this.car.dispose()
    }
}
