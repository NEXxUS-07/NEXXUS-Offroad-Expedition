import * as THREE from 'three/webgpu'
import { getFront, getLength, isBuried, luck } from '../../../data/events.js'
import { part } from '../Props.js'
import { Scene } from './Scene.js'

const LUMPS = [ 30, 54 ]        // On a phone, elsewhere
const PUFFS = [ 12, 26 ]        // Of the cloud before and above it
const AHEAD = 20                // Metres the dust reaches further than the snow: it is seen from the refuge, through the haze, and only takes the sight
const REST = 12                 // Of them stay at the edges of the way

/**
 * The slope above the refuge lets go: a front of snow comes down on the inner side, over the trail and into the valley. Where it was, the way
 * is white and soft, with lumps at its edges and none on it
 */
export class Avalanche extends Scene
{
    constructor(...parameters)
    {
        super(...parameters)
        const { spec, run: { seed } } = this, middle = this.getSpot((spec.from + spec.to) / 2, 0), count = LUMPS[this.isBare ? 0 : 1]
        this.line = { kind: 'snow', from: spec.from + 4, to: spec.to - 4, side: 0, half: 3.4, colours: [ '#dfe7f0', '#ffffff' ], look: 'own', isOff: true }
        this.lines.push(this.line)
        this.sheet = this.addSheet(this.line, null, true)
        const parts = [ part(new THREE.IcosahedronGeometry(1, 1), '#f4f7ff'), ...[ 0, 1, 2 ].map(i => part(new THREE.IcosahedronGeometry(0.6, 1), i % 2 ? '#dfe6ff' : '#ffffff', [ Math.sin(i * 2.4) * 0.66, Math.cos(i * 1.7) * 0.5, Math.sin(i * 1.1 + 1) * 0.6 ])) ]
        const { mesh } = this.lumps = this.addParts(parts, { x: middle.x, y: 0, z: middle.z }, true), { geometry, material } = mesh
        mesh.removeFromParent()
        this.lumps.mesh = new THREE.InstancedMesh(geometry, material, count)
        this.lumps.mesh.castShadow = this.lumps.mesh.receiveShadow = true
        this.lumps.mesh.frustumCulled = false
        this.lumps.mesh.visible = false
        this.game.scene.add(this.lumps.mesh)
        this.list = Array.from({ length: count }, (_, i) => ({ metres: spec.from + 2 + (i + luck(seed, i, 31)) / count * (spec.to - spec.from - 4), late: luck(seed, i, 32) ** 1.4 * 13, size: i < REST ? 0.3 + luck(seed, i, 33) * 0.4 : 0.5 + luck(seed, i, 33) * 1.1, turn: luck(seed, i, 34) * 6, edge: (i % 2 ? - 1 : 1) * (4.7 + luck(seed, i, 35)) }))
        this.addCloud(seed)
        this.object = new THREE.Object3D()
        this.tick = 0
        this.isHit = false
        this.enter()
    }

    // What one sees of it from far: soft walls of snow dust that roll down with the front, turned to whoever looks
    addCloud(seed)
    {
        const { spec } = this, count = PUFFS[this.isBare ? 0 : 1]
        this.addPuffs(count, - 0.07)
        this.puffs = Array.from({ length: count }, (_, i) => ({ metres: spec.from - AHEAD + (i + luck(seed, i, 41)) / count * (spec.to - spec.from + AHEAD - 2), late: - 2 + luck(seed, i, 42) * 13, size: 8 + luck(seed, i, 43) * 6, turn: luck(seed, i, 44) * 6 }))
        this.puffs.forEach(({ turn }, i) => this.fade.setXY(i, 0, turn))
    }

    drawCloud(age)
    {
        const { spec, puffs, cloud, fade, object } = this, front = getFront(spec, age), start = age - spec.times[0], total = getLength(spec), camera = this.game.view.camera
        cloud.visible = start > 0 && age < total && this.lumps.mesh.visible
        if(!cloud.visible)
            return
        const gone = Math.max(0, Math.min(1, (age - spec.times[0] - spec.times[1]) / spec.times[2]))
        object.quaternion.copy(camera.quaternion)
        puffs.forEach(({ metres, late, size, turn }, i) =>
        {
            const way = Math.max(- 26, front + late), { x, y, z } = this.getSpot(metres, - Math.min(way, 27)), wide = size * (0.75 + Math.min(1, start / 4) * 0.65 + gone * 0.5)
            object.position.set(x, y + wide * (0.32 + Math.sin(age * 1.7 + turn) * 0.05), z)
            object.scale.set(wide * 1.35, wide, 1)
            object.updateMatrix()
            cloud.setMatrixAt(i, object.matrix)
            // Nothing right before the eyes
            const near = Math.min(1, Math.max(0, (camera.position.distanceTo(object.position) - wide * 0.5) / 5))
            fade.setX(i, Math.min(1, start * 1.5) * (way > 26 ? 0 : 1) * (1 - gone) * 0.92 * near)
        })
        cloud.instanceMatrix.needsUpdate = fade.needsUpdate = true
    }

    // The way under it, for the tyres and for the eyes in the same step
    enter()
    {
        const { clock } = this
        this.sheet.isOff = this.line.isOff = clock.state === 'idle' || clock.state === 'cue' || clock.state === 'active'
        this.lumps.isOff = clock.state === 'idle' || clock.state === 'cue'
        this.drawn = null
        if(clock.state === 'idle')
            this.isHit = false
    }

    // Once, and only who stands in the body of it. The valley is where it goes
    step()
    {
        const { clock, spec, trail, owner: { hazards }, game } = this
        if(clock.state !== 'active' || this.isHit || !trail.isLive || trail.isTowing || trail.metres < spec.from || trail.metres > spec.to || !isBuried(spec, clock.age, - trail.side))
            return
        this.isHit = true
        const { x, z } = trail.getPlace(trail.metres, trail.side - 3)
        hazards.hit(x, z, 7, 'snow', { kind: 'avalanche' })
        game.world.effects.burst('snow', game.player.position, 30, 9, 7, 2)
    }

    draw(delta)
    {
        const { clock, spec, list, object, lumps: { mesh }, game: { world: { effects } } } = this, { state, age } = clock
        // Small slides show where it will come from
        if(state === 'cue' || state === 'active')
            for(this.tick += delta; this.tick > (state === 'cue' ? 0.07 : 0.022); this.tick -= state === 'cue' ? 0.07 : 0.022)
            {
                const isCue = state === 'cue', front = isCue ? 16 - Math.random() * 9 * age / spec.times[0] : getFront(spec, age) + Math.random() * 9, { x, y, z, angle } = this.getSpot(spec.from + 2 + Math.random() * (spec.to - spec.from - 4), - front)
                front < 26 && effects.emit('snow', x, y + 0.4 + Math.random(), z, Math.sin(angle) * (isCue ? 2 : 8), isCue ? 0.6 : 2.5 + Math.random() * 3, Math.cos(angle) * (isCue ? 2 : 8), isCue ? 1.2 : 2.6)
            }
        this.drawCloud(age)
        if(this.lumps.isOff || this.drawn === 'still')
            return
        const isDown = state === 'settling' || state === 'resolved', front = getFront(spec, Math.min(age, getLength(spec)))
        list.forEach((lump, i) =>
        {
            const stays = i < REST, way = front + lump.late, side = stays && way < - lump.edge ? lump.edge : - way
            const isSeen = stays ? way < 27 : way < 27 && way > - 24 && !isDown, { x, y, z } = this.getSpot(lump.metres, side), speed = side === lump.edge && stays ? 0 : 1
            object.position.set(x, y + lump.size * (speed ? 0.5 + Math.abs(Math.sin(age * 5 + lump.turn)) * 0.7 : 0.25), z)
            object.rotation.set(lump.turn + age * 4 * speed, lump.turn, 0)
            object.scale.setScalar(isSeen ? lump.size : 0)
            object.updateMatrix()
            mesh.setMatrixAt(i, object.matrix)
        })
        mesh.instanceMatrix.needsUpdate = true
        // Lies still: nothing to do any more
        this.drawn = isDown ? 'still' : null
    }
}
