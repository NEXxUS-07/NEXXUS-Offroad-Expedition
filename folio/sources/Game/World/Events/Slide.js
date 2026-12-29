import * as THREE from 'three/webgpu'
import { getLaneAway, getStones, locate } from '../../../data/events.js'
import { drop, fall } from '../../../data/rockfall.js'
import { wildRock } from '../Wild.js'
import { Scene } from './Scene.js'

const STEP = 1 / 60, MOST = 260         // Steps of all stones in one of the game: whoever comes later catches up in a moment
const SOLID = 0.5                       // A stone from this size on is an obstacle when it lies there

/**
 * The wall lets go: large stones and rubble, each on its own way from data/rockfall.js, computed again from the first second for whoever comes later. The lane on the
 * left stays free, whatever falls
 */
export class Slide extends Scene
{
    constructor(...parameters)
    {
        super(...parameters)
        const { spec, run: { seed } } = this, middle = this.getSpot((spec.from + spec.to) / 2, 0)
        // Less rubble on a phone, the same stones
        this.stones = getStones(spec, seed, this.isBare).map(stone => ({ ...stone, ...this.getStart(stone), fall: null, steps: 0, isSolid: false }))
        const shape = this.owner.hazards.build([ wildRock(1.08, [ 0, 0, 0 ], [ 1.1, 0.9, 1 ], { seed: 86, moss: 0, detail: 2, dark: '#6d4030', light: '#c08a66' }) ])
        shape.removeFromParent()
        const mesh = new THREE.InstancedMesh(shape.geometry, shape.material, this.stones.length)
        mesh.castShadow = mesh.receiveShadow = true
        mesh.frustumCulled = false
        this.rocks = this.add(mesh, middle, true)
        this.object = new THREE.Object3D()
        this.roll = new THREE.Quaternion()
        this.axis = new THREE.Vector3()
        this.turns = this.stones.map((stone, i) => new THREE.Quaternion().setFromEuler(new THREE.Euler(i * 1.7, i * 0.9, i * 2.3)))
        this.askHeight = (x, z) => this.getHeight(x, z)
        this.away = (x, z) => getLaneAway(locate(this.trail.points, spec.from - 12, spec.to + 12, x, z).side, spec.lane, this.now.radius)
        this.tick = 0
        this.isHit = false
    }

    getStart({ metres, side, high })
    {
        const { x, y, z, angle } = this.getSpot(metres, side), { wall } = this.spec
        return { x, y: y + 0.8 + high, z, way: [ Math.sin(angle) * - wall, Math.cos(angle) * - wall ] }
    }

    enter(state)
    {
        if(state !== 'idle')
            return
        this.isHit = false
        this.removeBodies()
        for(const stone of this.stones)
            Object.assign(stone, { fall: null, steps: 0, isSolid: false })
    }

    step()
    {
        const { clock: { age }, stones, trail, game } = this
        if(age < 0)
            return
        const { x: px, y: py, z: pz } = game.physicalVehicle.position, { RAPIER, physics } = game
        let budget = MOST
        for(const stone of stones)
        {
            if(age < stone.at || stone.fall?.isResting && (stone.isSolid || stone.radius < SOLID))
                continue
            this.now = stone
            const rock = stone.fall ??= drop(stone), due = Math.floor((age - stone.at) / STEP)
            const isLate = due - stone.steps > 6
            while(stone.steps < due && budget-- > 0 && !rock.isResting)
            {
                stone.steps++
                stone.blow = Math.max(stone.blow ?? 0, fall(rock, STEP + 1e-9, this.askHeight, this.away))
                rock.turn && this.turns[stones.indexOf(stone)].premultiply(this.roll.setFromAxisAngle(this.axis.set(rock.ax, 0, rock.az), rock.turn))
            }
            const away = Math.hypot(rock.x - px, (rock.y - py) * 0.8, rock.z - pz) - stone.radius
            if(!rock.isResting)
            {
                if(!isLate && !this.isHit && stone.radius >= SOLID && away < 0.75 && Math.hypot(rock.vx, rock.vy, rock.vz) > 1.5 && trail.isLive && !trail.isTowing)
                {
                    this.isHit = true
                    this.owner.hazards.hit(rock.x, rock.z, 5, 'earth', { kind: 'slide' })
                }
            }
            // Never into a car that stands there
            else if(stone.radius >= SOLID && away > 1.7)
            {
                stone.isSolid = true
                this.addBody(RAPIER.RigidBodyDesc.fixed().setTranslation(rock.x, rock.y - stone.radius * 0.12, rock.z), RAPIER.ColliderDesc.ball(stone.radius * 0.94).setFriction(0.8).setCollisionGroups(physics.categories.object))
            }
        }
    }

    draw(delta)
    {
        const { clock: { state, age }, stones, spec, object, rocks, turns, game } = this, { effects } = game.world
        rocks.isOff = age < 0
        if(state === 'cue' || state === 'active' && age < spec.times[0] + spec.times[1] - 3)
            for(this.tick += delta; this.tick > 0.06; this.tick -= 0.06)
            {
                const { x, y, z, angle } = this.getSpot(spec.from + 2 + Math.random() * (spec.to - spec.from - 4), spec.wall * (8 + Math.random() * 6)), way = - spec.wall * 1.6
                effects.emit('earth', x, y + 0.4, z, Math.sin(angle) * way, 0.4, Math.cos(angle) * way, 0.9)
                Math.random() < 0.6 && effects.emit('dust', x, y + 0.4, z, Math.sin(angle) * way * 0.5, 0.5, Math.cos(angle) * way * 0.5, 1.8)
            }
        if(rocks.isOff)
            return
        let isAny = false
        stones.forEach((stone, i) =>
        {
            const { fall: rock, radius, blow } = stone
            isAny ||= !rock?.isResting
            if(blow > 3)
            {
                const power = Math.min(1, blow / 13), at = { x: rock.x, y: rock.y - radius * 0.8, z: rock.z }
                effects.burst('dust', at, 2 + 4 * power, 1.6 + 2 * power, 0.8, 0.7 + radius * 0.7)
                stone.radius >= SOLID && game.audio.groups.get('hitDefault')?.playRandomNext?.(Math.min(160, 60 * power * rock.mass + 30), at)
            }
            stone.blow = 0
            object.position.set(rock?.x ?? 0, rock ? rock.y - (rock.isResting ? radius * 0.12 : 0) : 0, rock?.z ?? 0)
            object.quaternion.copy(turns[i])
            object.scale.setScalar(rock ? radius : 0)
            object.updateMatrix()
            rocks.mesh.setMatrixAt(i, object.matrix)
        })
        if(isAny || this.isAny)
            rocks.mesh.instanceMatrix.needsUpdate = true
        this.isAny = isAny
    }
}
