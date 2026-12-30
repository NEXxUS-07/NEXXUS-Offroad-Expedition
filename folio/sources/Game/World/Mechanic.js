import * as THREE from 'three/webgpu'
import { cameraPosition, float, Fn, normalWorld, positionWorld, texture, uv } from 'three/tsl'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { clamp } from '../utilities/maths.js'

export const STRIDE = 1.36                      // Metres of one round of "walk", at its own size
const ONCE = new Set([ 'kneel_down', 'stand_up' ])
const FAR = 13                                  // Metres: from here on the simple one
const UP = new THREE.Vector3(0, 1, 0)
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), e = new THREE.Vector3()
const q = new THREE.Quaternion(), r = new THREE.Quaternion()
let file = null

// What comes in through the windows of a car: from above and from the sides, a little from the floor
export const getIndoors = (ink, open) => ink.mul(Game.getInstance().fog.color).mul(normalWorld.y.mul(0.16).add(0.34)).mul(open)

// Matt cloth, and a helmet that shows the sun. In the light of the game, like all the others
// "isSeated": below a roof, where the sky comes in through the windows and no sun shines on anybody's back
const getMaterial = (map, roughness, isSeated = false) =>
{
    const game = Game.getInstance(), name = `mechanic ${roughness}${isSeated ? ' seated' : ''}`
    if(game.materials.list.has(name))
        return game.materials.list.get(name)
    const material = new MeshDefaultMaterial({ colorNode: texture(map, uv()).rgb.mul(1.12), hasWater: false }), output = material.outputNode
    material.outputNode = Fn(() =>
    {
        const result = output.toVar(), view = cameraPosition.sub(positionWorld).normalize(), half = game.lighting.directionUniform.add(view).normalize(), gloss = float(1 - roughness)
        const spot = normalWorld.dot(half).max(0).pow(gloss.mul(90).add(6)).mul(gloss).mul(0.8), rim = view.dot(normalWorld).max(0).oneMinus().pow(4).mul(gloss.mul(0.3).add(0.04))
        if(isSeated)
            result.rgb.addAssign(getIndoors(texture(map, uv()).rgb, float(1)).add(game.fog.color.mul(spot.mul(0.12).add(rim.mul(0.25)))))
        else
            result.rgb.addAssign(game.lighting.colorUniform.mul(spot.add(rim)))
        return result
    })()
    game.materials.save(name, material)
    return material
}

// The visor: hardly there, but for the sky in it
const getVisor = () =>
{
    const game = Game.getInstance(), name = 'mechanic glass'
    if(game.materials.list.has(name))
        return game.materials.list.get(name)
    const view = cameraPosition.sub(positionWorld).normalize(), edge = view.dot(normalWorld).abs().clamp(0, 1).oneMinus().pow(3), half = game.lighting.directionUniform.add(view).normalize(), spot = normalWorld.dot(half).max(0).pow(160)
    const material = new MeshDefaultMaterial({ colorNode: game.fog.color.mul(edge.mul(0.7).add(0.35)).add(spot), alphaNode: edge.mul(0.45).add(0.1).add(spot).min(0.9), transparent: true, depthWrite: false, hasWater: false, hasCoreShadows: false, hasDropShadows: false, hasLightBounce: false, alphaTest: 0 })
    game.materials.save(name, material)
    return material
}
export const getMechanicMaterial = ({ name, map }, isSeated = false) => name === 'glass' ? getVisor() : getMaterial(map, name === 'gloss' ? 0.14 : 0.78, isSeated)

/**
 * Somebody of the crew, red, black and white with a helmet (world/vehicle/mechanic.glb, made by scripts/mechanic.py): walks, kneels at a
 * tyre, plugs and pumps, checks a gauge or sits at the fire. The feet stand on the ground that is really there
 */
export class Mechanic
{
    // One file for all of them, only once somebody is needed
    static load()
    {
        return file ??= Game.getInstance().resourcesLoader.load([ [ 'model', 'vehicle/mechanic.glb?cb=3', 'gltf' ] ]).then(({ model }) => model).catch((error) => { file = null; throw error })
    }

    constructor(model, size = 1)
    {
        this.game = Game.getInstance()
        this.size = size
        this.group = new THREE.Group()
        this.group.name = 'mechanic'
        this.group.rotation.order = 'YXZ'
        this.figure = clone(model.scene)
        this.figure.scale.setScalar(size)
        this.group.add(this.figure)
        this.bones = {}
        this.details = [ [], [] ]
        this.figure.traverse((child) =>
        {
            if(child.isSkinnedMesh)
            {
                const isLite = child.name.startsWith('mechanic_lite')
                child.material = getMechanicMaterial(child.material)
                child.castShadow = child.receiveShadow = !child.material.transparent
                // Its box is that of the pose it was made in
                child.frustumCulled = false
                this.details[isLite ? 1 : 0].push(child)
            }
            else
                this.bones[child.name] = child
        })
        this.mixer = new THREE.AnimationMixer(this.figure)
        this.clips = Object.fromEntries(model.animations.map(clip =>
        {
            const action = this.mixer.clipAction(clip)
            if(ONCE.has(clip.name))
            {
                action.setLoop(THREE.LoopOnce)
                action.clampWhenFinished = true
            }
            return [ clip.name, action ]
        }))
        this.legs = [ 'r', 'l' ].map(side => [ 'upperLeg_', 'lowerLeg_', 'foot_', 'hipFold_', 'knee_' ].map(name => this.bones[name + side]))
        // As the clips have them: the mixer only writes what changed since its last time
        this.arms = Object.fromEntries([ 'r', 'l' ].map(side => [ side, [ 'upperArm_', 'lowerArm_', 'hand_', 'shoulderFold_', 'elbow_' ].map(name => this.bones[name + side]) ]))
        this.posed = [ ...this.legs.flat(), ...Object.values(this.arms).flat() ].map(bone => ({ bone, quaternion: bone.quaternion.clone() }))
        this.lean = new THREE.Quaternion()
        this.sink = 0
        this.setDetail(false)
        this.group.visible = false
        this.game.scene.add(this.group)
    }

    setDetail(isFar)
    {
        if(isFar === this.isFar)
            return
        this.isFar = isFar
        this.details.forEach((meshes, i) => meshes.forEach(mesh => { mesh.visible = !!i === isFar }))
    }

    // Softly from one movement into the next
    play(name, { fade = 0.25, speed = 1, time = 0 } = {})
    {
        const next = this.clips[name]
        next.timeScale = speed
        if(this.name === name)
            return
        const last = this.clips[this.name]
        this.name = name
        next.reset().play()
        next.time = time
        next.timeScale = speed
        if(last)
            last.crossFadeTo(next, fade, false)
    }

    // "ground" says how high it is at a place. With "isDown" the whole body leans with it: on one knee three points stand
    update(delta, ground, isDown = false)
    {
        const { group, figure, bones, size, lean } = this, { position } = group, eye = this.game.view.camera.position
        this.setDetail(eye.distanceTo(position) > (this.isFar ? FAR - 1 : FAR) || this.game.quality.isMobile && !this.game.quality.tier)
        // Three points around it say how the ground lies
        let slope = q.identity()
        if(isDown)
        {
            const { y } = group.rotation, ahead = d.set(Math.cos(y), 0, - Math.sin(y)), wide = 0.42 * size
            const at = (x, z) => ground(position.x + ahead.x * x - ahead.z * z, position.z + ahead.z * x + ahead.x * z)
            const long = clamp((at(wide, 0) - at(- wide, 0)) / wide / 2, - 0.45, 0.45), side = clamp((at(0, wide) - at(0, - wide)) / wide / 2, - 0.45, 0.45)
            slope = q.setFromUnitVectors(UP, a.set(- long, 1, - side).normalize())
        }
        lean.slerp(slope, Math.min(1, delta * 5))
        figure.quaternion.copy(lean)
        for(const { bone, quaternion } of this.posed)
            bone.quaternion.copy(quaternion)
        this.mixer.update(delta)
        for(const { bone, quaternion } of this.posed)
            quaternion.copy(bone.quaternion)
        group.updateMatrixWorld(true)
        if(isDown)
        {
            this.sink += (0 - this.sink) * Math.min(1, delta * 8)
            figure.position.y = this.sink
            group.updateMatrixWorld(true)
            // On the way down the body does not lean like the slope yet: a foot that is in the ground until then stays on top of it
            for(const leg of this.legs)
            {
                a.setFromMatrixPosition(leg[2].matrixWorld)
                const deep = ground(a.x, a.z) + 0.05 - a.y
                deep > 0.004 && this.bend(leg, e.set(0, Math.min(deep, 0.45), 0))
            }
            return
        }
        // Each foot as high as the ground below it. The hips go down with the lower one, so that no leg gets longer
        const lifts = this.legs.map(([ , , foot ]) => { a.setFromMatrixPosition(foot.matrixWorld); return clamp(ground(a.x, a.z) - position.y, - 0.35, 0.35) }), least = Math.min(0, ...lifts)
        this.sink += (least - this.sink) * Math.min(1, delta * 10)
        figure.position.y = this.sink
        group.updateMatrixWorld(true)
        this.legs.forEach((leg, i) => Math.abs(lifts[i] - this.sink) > 0.004 && this.bend(leg, e.set(0, lifts[i] - this.sink, 0)))
        bones.root.updateMatrixWorld(true)
    }

    // A hand somewhere else than the clip has it, by metres in the world
    reach(side, by)
    {
        this.bend(this.arms[side], by)
    }

    // The foot or the hand moves, and the two bones above it follow
    bend([ upper, lower, foot, fold, knee ], by)
    {
        const hip = a.setFromMatrixPosition(upper.matrixWorld), joint = b.setFromMatrixPosition(lower.matrixWorld), ankle = c.setFromMatrixPosition(foot.matrixWorld)
        const first = hip.distanceTo(joint), second = joint.distanceTo(ankle), turn = foot.getWorldQuaternion(new THREE.Quaternion())
        const goal = ankle.clone().add(by), line = goal.clone().sub(hip), long = Math.min(line.length(), (first + second) * 0.9995)
        line.normalize()
        // Bends to where it bent before
        const pole = d.subVectors(joint, hip)
        pole.addScaledVector(line, - pole.dot(line))
        if(pole.lengthSq() < 1e-6)
            pole.set(1, 0, 0).applyQuaternion(upper.getWorldQuaternion(r)).addScaledVector(line, - line.x * 0.1)
        pole.normalize()
        const along = (first * first - second * second + long * long) / (2 * long), out = Math.sqrt(Math.max(0, first * first - along * along))
        const next = line.clone().multiplyScalar(along).addScaledVector(pole, out).add(hip)
        this.turn(upper, e.subVectors(joint, hip).normalize(), pole.subVectors(next, hip).normalize(), fold)
        upper.updateMatrixWorld(true)
        joint.setFromMatrixPosition(lower.matrixWorld)
        ankle.setFromMatrixPosition(foot.matrixWorld)
        this.turn(lower, e.subVectors(ankle, joint).normalize(), pole.subVectors(goal, joint).normalize(), knee)
        lower.updateMatrixWorld(true)
        // Sole and palm stay as they were
        foot.quaternion.copy(lower.getWorldQuaternion(r).invert().multiply(turn))
        foot.updateMatrixWorld(true)
    }

    // From one direction in the world to another. The helper beside it takes half of the bend and keeps the cloth full
    turn(bone, from, to, helper)
    {
        const back = bone.parent.getWorldQuaternion(new THREE.Quaternion()), by = new THREE.Quaternion().setFromUnitVectors(from, to)
        bone.quaternion.premultiply(back.clone().invert().multiply(by).multiply(back))
        helper?.quaternion.identity().slerp(bone.quaternion, 0.5)
    }

    // Where a hand holds something, in the world
    getGrip(side, target)
    {
        return target.setFromMatrixPosition(this.bones[`grip_${side}`].matrixWorld)
    }

    setVisible(isVisible)
    {
        this.group.visible = isVisible
    }
}

