import * as THREE from 'three/webgpu'
import { getAir, luck } from '../../../data/events.js'
import { Scene } from './Scene.js'
import { crack } from './sounds.js'
import { getBlackIce } from './surfaces.js'

const PUFFS = [ 9, 18 ]         // Of the drifting sand. On a phone, elsewhere
const ROOM = 34                 // Metres of the way around the car they are in

/**
 * Snow or sand in the air, in waves: between two of them the next pole can be seen. It takes the sight and pushes nobody, so whoever is slow loses
 * nothing. The first one of the Peak has black ice on the inner side
 */
export class Storm extends Scene
{
    constructor(...parameters)
    {
        super(...parameters)
        this.tick = this.ring = 0
        for(const line of this.lines)
            line.look === 'blackice' && this.addSheet(line, getBlackIce())
        if(this.spec.air === 'sand')
        {
            const { run: { seed } } = this, count = PUFFS[this.isBare ? 0 : 1]
            this.addPuffs(count, 0, - 0.05)
            this.puffs = Array.from({ length: count }, (_, i) => ({ start: luck(seed, i, 51) * ROOM, side: (i % 2 ? 1 : - 1) * (3 + luck(seed, i, 52) * 11), size: 7 + luck(seed, i, 53) * 7, speed: 5 + luck(seed, i, 54) * 4 }))
            this.puffs.forEach((_, i) => this.fade.setXY(i, 0, luck(seed, i, 55) * 6))
            this.object = new THREE.Object3D()
        }
    }

    // They come up the way against the car, low over the ground and beside the lane. Nothing right before the eyes
    drawSand(air)
    {
        const { cloud, fade, object, puffs, trail, clock: { age }, game: { view: { camera } } } = this
        cloud.visible = air > 0.03
        if(!cloud.visible)
            return
        object.quaternion.copy(camera.quaternion)
        for(let i = 0; i < puffs.length; i++)
        {
            const { start, side, size, speed } = puffs[i], way = ((start - age * speed - trail.metres) % ROOM + ROOM) % ROOM, { x, y, z } = this.getSpot(trail.metres - 6 + way, side)
            object.position.set(x, y + size * 0.3, z)
            object.scale.set(size * 1.7, size, 1)
            object.updateMatrix()
            cloud.setMatrixAt(i, object.matrix)
            const near = Math.min(1, Math.max(0, (camera.position.distanceTo(object.position) - size * 0.5) / 5))
            fade.setX(i, air * 0.75 * near * Math.min(1, way / 5, (ROOM - way) / 5))
        }
        cloud.instanceMatrix.needsUpdate = fade.needsUpdate = true
    }

    draw(delta)
    {
        const { clock, spec, trail, owner, game } = this, { metres } = trail, { effects } = game.world
        // Only for who is in there: a friend ahead has a storm of his own
        const inside = Math.min(1, Math.max(0, Math.min((metres - spec.from + 14) / 12, (spec.to + 8 - metres) / 12))), air = getAir(spec, clock.age) * inside
        const isSand = spec.air === 'sand'
        if(isSand)
        {
            owner.sand = Math.max(owner.sand, air)
            // The next pole stays in sight, 14 metres on
            game.fog.far.value = Math.max(game.fog.near.value + 24, game.fog.far.value * (1 - air * 0.25))
            game.fog.near.value *= 1 - air * 0.85
            this.drawSand(air)
        }
        else
        {
            owner.wind = Math.max(owner.wind, air)
            // On the mountain the wind alone takes little of the sight
            game.fog.far.value = Math.max(game.fog.near.value + 9, game.fog.far.value * (1 - air * 0.34))
            game.fog.near.value *= 1 - air * 0.6
        }
        // A cloud only takes the sight
        if(air > 0.05 && spec.air !== 'cloud')
            for(this.tick += delta * air; this.tick > 0.028; this.tick -= 0.028)
            {
                const { x, z } = game.player.position, { angle } = trail.getPlace(metres), a = x + (Math.random() - 0.5) * 30, b = z + (Math.random() - 0.5) * 30
                effects.emit(isSand ? 'dust' : 'snow', a, this.getHeight(a, b) + 0.4 + Math.random() * 3.4, b, - Math.sin(angle) * 9, isSand ? 0.6 : 0.2, - Math.cos(angle) * 9, isSand ? 0.35 : 0.8)
            }
        // It is heard before it is felt
        const line = this.lines[0]
        this.ring -= delta
        if(line && this.ring < 0 && metres > line.from && metres < line.to && Math.abs(trail.side - line.side) < line.half && game.physicalVehicle.xzSpeed > 0.8)
        {
            this.ring = 0.18 + Math.random() * 0.35
            crack(0.7)
        }
    }
}
