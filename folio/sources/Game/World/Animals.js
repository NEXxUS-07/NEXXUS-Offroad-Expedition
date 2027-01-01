import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { attribute, cos, Fn, fract, mix, modelNormalMatrix, uniform as ownUniform, varying, mx_worley_noise_float, mx_worley_noise_vec2, positionGeometry, normalGeometry, sin, texture, vec2, vec3, vec4 } from 'three/tsl'
import { uniform } from '../utilities/uniform.js'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { clamp } from '../utilities/maths.js'
import { getBow, getWeights } from '../../data/herds.js'
import { fin, skin } from './animalShapes.js'
import { Visitors } from './Visitors.js'

const random = (min, max) => min + Math.random() * (max - min)
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle))
const smooth = (t) => t * t * (3 - 2 * t)

// Where the birds eat: next to the roads of the whole island
const FLOCKS = [ [ 47, 33 ], [ 31, 21 ], [ 15, 2 ], [ 52, - 14 ], [ - 14, 30 ], [ 6, - 40 ], [ 62, 44 ], [ 100, 6 ], [ 130, 60 ], [ 176, 128 ], [ 232, 74 ], [ 60, - 112 ], [ - 40, - 84 ], [ 30, 130 ], [ 284, 0 ], [ 270, - 100 ], [ 196, - 30 ], [ 24, 48 ], [ - 30, 4 ], [ 108, 34 ] ]
const BIRDS = 6

// The dog lives where the ride begins. It never goes farther than the first radius, and sees the bike come back at the second
const HOME = { x: 41, z: 37, leave: 17, greet: 23 }

export const shape = (geometry, colour, { position = [ 0, 0, 0 ], rotation = [ 0, 0, 0 ], scale = [ 1, 1, 1 ], joint = [ 0, 0, 0, 0 ] } = {}) =>
{
    if(geometry.index)
        geometry = geometry.toNonIndexed()
    geometry.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)), new THREE.Vector3(...scale)))
    geometry.computeVertexNormals()
    geometry.deleteAttribute('uv')
    const { count } = geometry.attributes.position
    const { r, g, b } = new THREE.Color(colour)
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).map((_, i) => [ r, g, b ][i % 3]), 3))
    geometry.setAttribute('joint', new THREE.BufferAttribute(new Float32Array(count * 4).map((_, i) => joint[i % 4]), 4))
    return geometry
}

/**
 * Birds that fly away, fish that jump, and a dog that waits at the start.
 * Four draw calls. The wings, the tails and the legs move in the shader.
 */
export class Animals
{
    constructor()
    {
        this.game = Game.getInstance()
        this.setFlying()
        this.setBirds()
        this.setFishes()
        this.setDog()
        this.visitors = new Visitors(this)
        this.game.inputs.events.on('honk', (action) => { if(action.active) this.scare() })
        this.game.explosions.events.on('explode', (position) => { this.scare(position, 40) })
        this.game.ticker.events.on('tick', () => { this.update() }, 11)
    }

    // place: position and size. pose: yaw, pitch, beat of the wings, 0 folded to 1 open. joint: move of the open wing, and its beat
    setFlying()
    {
        const place = attribute('place', 'vec4'), pose = attribute('pose', 'vec4'), joint = attribute('joint', 'vec4')
        const turn = Fn(([ value ]) =>
        {
            const cp = cos(pose.y), sp = sin(pose.y), cy = cos(pose.x), sy = sin(pose.x)
            const x = value.x.mul(cp).sub(value.y.mul(sp)), y = value.x.mul(sp).add(value.y.mul(cp))
            return vec3(x.mul(cy).add(value.z.mul(sy)), y, value.z.mul(cy).sub(x.mul(sy)))
        })
        // The same animal is always a little lighter, warmer and drawn otherwise than the next one: from its size, that never changes
        const own = fract(place.w.mul(917.3)), { elapsedScaledUniform: time } = this.game.ticker
        // Of each kind of a herd: where its neck and its head turn, and how far. The same numbers as pose() in data/herds.js
        const pivots = ownUniform(new THREE.Vector4()).onObjectUpdate(({ object }) => object.userData.herd?.pivots), bow = ownUniform(new THREE.Vector4()).onObjectUpdate(({ object }) => object.userData.herd?.bow)
        // The open wings of the others are here a head that is down (0 to - 1) or a body that lies (- 2 to - 3)
        const down = pose.w.lessThan(- 1.5).select(0, pose.w.negate().clamp(0, 1)), lie = pose.w.negate().sub(2).clamp(0, 1)
        const turnDown = (x, y, center, angle) => { const c = cos(angle), s = sin(angle), u = x.sub(center.x), w = y.sub(center.y); return center.add(vec2(u.mul(c).add(w.mul(s)), w.mul(c).sub(u.mul(s)))) }
        const nod = (p) =>
        {
            const { x: inNeck, z: inHead } = joint
            const neck = turnDown(p.x, p.y, pivots.xy, bow.x.mul(down).mul(inNeck)).toVar(), end = turnDown(pivots.z, pivots.w, pivots.xy, bow.x.mul(down)), head = turnDown(p.x, p.y, pivots.zw, bow.y.mul(down)).add(end).sub(pivots.zw)
            const at = mix(neck, head, inHead).toVar(), y = at.y.sub(bow.z.mul(down).mul(inNeck)).toVar()
            p.assign(vec3(at.x, y.sub(bow.w.mul(lie)).max(y.min(0.03)), p.z))
        }
        const move = (pattern = null, isHerd = false) => Fn(() =>
        {
            const p = positionGeometry.add(isHerd ? vec3(0) : joint.xyz.mul(pose.w)).toVar()
            isHerd && nod(p)
            // From two on it is a leg: it swings around the hip, and is lifted on the way to the front
            const isLeg = joint.w.abs().step(1.5), way = joint.w.sign(), long = joint.w.abs().sub(2).max(0)
            // Longer steps when it runs
            p.x.addAssign(sin(pose.z).mul(way).mul(long).mul(isLeg).mul(pose.w.max(1)))
            p.y.addAssign(mix(joint.w.mul(sin(pose.z)).mul(isHerd ? pose.w.max(1) : pose.w).mul(0.3), cos(pose.z).mul(way).max(0).mul(long).mul(0.32), isLeg))
            if(pattern)
            {
                // It breathes, also when it stands
                const isBody = joint.w.abs().smoothstep(0.02, 0.16).oneMinus()
                p.addAssign(normalGeometry.mul(vec3(0, 0.5, 1)).mul(sin(time.mul(own.add(1.5)).add(own.mul(40)))).mul(positionGeometry.y.abs().mul(0.009).min(0.014)).mul(isBody))
            }
            // The trunk hangs: its end comes after its root
            if(pattern === 'elephant')
            {
                const hang = positionGeometry.x.smoothstep(1.7, 2).mul(positionGeometry.y.smoothstep(0.2, 2.1).oneMinus())
                const late = time.mul(0.9).add(own.mul(30)).add(pose.z.mul(0.5)).sub(hang.mul(1.5))
                p.z.addAssign(sin(late).mul(hang.mul(hang)).mul(0.24))
                p.x.addAssign(sin(late.mul(0.7)).mul(hang.mul(hang)).mul(0.12))
            }
            return turn(p).mul(place.w).add(place.xyz)
        })()
        // Feathers of the birds and scales of the fish, in the one material they share: a second one would be built at the first jump, in the middle of a ride
        const { perlin } = this.game.noises, kind = ownUniform(0).onObjectUpdate(({ object }) => object.userData.cover ?? 0)
        const covered = Fn(() =>
        {
            const p = positionGeometry, colour = attribute('color', 'vec3'), isCover = colour.g.smoothstep(0.04, 0.1)
            // Long soft lines from the head to the tail, and on the back small feathers in rows, each one half a feather aside. The head is plain
            const line = texture(perlin, vec2(p.x.mul(1.6).add(own), p.y.add(p.z).mul(7))).r.sub(0.5).mul(0.55)
            const rowOf = p.z.mul(42), tip = rowOf.fract().sub(0.5), lap = p.x.mul(24).add(rowOf.floor().mul(0.5)).add(tip.mul(tip).mul(- 1.8)).fract()
            const feather = lap.smoothstep(0, 0.3).oneMinus().mul(normalGeometry.y.smoothstep(- 0.1, 0.4)).mul(p.x.smoothstep(0.04, 0.12).oneMinus()).mul(- 0.26)
            // Scales in rows, each one half a scale aside, darker where it goes under the next. None on the fins, they are flat
            const row = p.y.add(p.z.abs().mul(0.5)).mul(34), across = row.fract().sub(0.5), along = p.x.mul(30).add(row.floor().mul(0.5)).fract().sub(0.5)
            const isBody = p.x.smoothstep(- 0.4, - 0.34).mul(p.x.smoothstep(0.19, 0.24).oneMinus()).mul(p.y.abs().smoothstep(0.14, 0.17).oneMinus())
            const scale = vec2(across, along).length().smoothstep(0.34, 0.6).mul(- 0.36).add(0.08).mul(isBody).add(p.y.sub(0.018).abs().smoothstep(0.004, 0.009).oneMinus().mul(isBody).mul(- 0.22))
            return colour.mul(line.add(feather).mul(kind.equal(1).select(1, 0)).add(scale.mul(kind.equal(2).select(1, 0))).mul(isCover).add(1))
        })()
        this.flying = new MeshDefaultMaterial({ colorNode: covered, normalNode: turn(normalGeometry).normalize(), hasWater: false, hasLightBounce: false })
        this.flying.positionNode = move()
        // Those of the lands around have hair: lines of light and dark along the body, and down the legs
        const hair = (pattern) => Fn(() =>
        {
            const p = positionGeometry.add(own.mul(vec3(3.7, 0, 0))).toVar(), down = normalGeometry.y.abs(), isLeg = joint.w.abs().step(1.5)
            const side = texture(perlin, vec2(p.x.mul(0.9).add(p.y.mul(0.35)), p.y.mul(3.4))).r, top = texture(perlin, vec2(p.x.mul(0.9), p.z.mul(3.4))).r, leg = texture(perlin, vec2(p.x.add(p.z).mul(4), p.y.mul(0.8))).r, fine = texture(perlin, vec2(p.x.add(p.z).mul(4.5), p.y.mul(6))).r
            // The hide of an elephant has folds and dust, no hair
            const lines = pattern === 'hide' || pattern === 'elephant'
                ? texture(perlin, vec2(p.x.mul(0.7).add(p.z.mul(0.3)), p.y.mul(0.8))).r.sub(0.5).mul(0.7).add(texture(perlin, vec2(p.x.add(p.z).mul(2.6), p.y.mul(3.4))).r.sub(0.5).abs().mul(- 0.9).add(0.12))
                : mix(mix(side, top, down.smoothstep(0.5, 0.85)), leg, isLeg).sub(0.5).mul(0.34).add(fine.sub(0.5).mul(0.42))
            const colour = attribute('color', 'vec3').mul(mix(vec3(0.87, 0.89, 0.92), vec3(1.1, 1.05, 0.98), own)).toVar()
            // Folds of skin around the trunk, across the knees and behind the shoulder
            if(pattern === 'elephant')
            {
                const { x, y } = positionGeometry, wave = fine.sub(0.5).mul(5)
                const trunk = x.smoothstep(1.85, 2.02).mul(y.smoothstep(2.2, 2.4).oneMinus()), knee = isLeg.mul(y.sub(0.75).abs().smoothstep(0.1, 0.45).oneMinus())
                const fold = sin(y.mul(62).add(wave)).smoothstep(0.35, 0.95).mul(trunk.max(knee.mul(0.7))).max(sin(x.mul(26).add(y.mul(5)).add(wave)).smoothstep(0.75, 1).mul(x.sub(0.2).abs().smoothstep(0.2, 0.55).oneMinus()).mul(0.6))
                colour.mulAssign(fold.mul(colour.g.smoothstep(0.5, 0.35)).mul(0.42).oneMinus())
            }
            // Not on the eyes, the nose and the hoofs
            const isFur = colour.g.smoothstep(0.1, 0.18)
            // Open rings with a darker middle
            if(pattern === 'rosettes')
            {
                const away = mx_worley_noise_float(p.mul(vec3(7.5, 8.5, 8.5)), 0.75), ring = away.smoothstep(0.2, 0.28).mul(away.smoothstep(0.36, 0.46).oneMinus())
                colour.assign(mix(colour.mul(away.smoothstep(0.2, 0.4).mul(0.35).add(0.65)), vec3(0.022, 0.014, 0.01), ring.mul(texture(perlin, vec2(p.x.mul(1.7), p.y.mul(1.9).add(p.z))).r.smoothstep(0.34, 0.48)).max(away.smoothstep(0.07, 0.12).oneMinus().mul(0.8)).mul(isFur).mul(0.95)))
            }
            else if(pattern === 'spots')
                colour.assign(mix(colour, vec3(0.022, 0.014, 0.01), mx_worley_noise_float(p.mul(vec3(13, 15, 15)), 0.7).smoothstep(0.27, 0.36).oneMinus().mul(isFur).mul(0.95)))
            else if(pattern === 'patches')
            {
                const cells = mx_worley_noise_vec2(p.mul(vec3(3.4, 2.7, 3.4)), 0.9)
                colour.assign(mix(colour, vec3(0.27, 0.085, 0.025), cells.y.sub(cells.x).smoothstep(0.09, 0.15).mul(isFur).mul(p.y.smoothstep(0.7, 1.3)).mul(normalGeometry.y.smoothstep(- 0.95, - 0.6))))
            }
            else if(pattern === 'stripes')
                colour.assign(mix(colour, vec3(0.015, 0.012, 0.01), sin(attribute('mark', 'float').add(fine.mul(1.6)).add(own.mul(3))).smoothstep(- 0.15, 0.2).mul(isFur).mul(normalGeometry.y.smoothstep(- 0.95, - 0.7)).mul(0.95)))
            // Darker below the belly and between the legs
            return colour.mul(lines.add(1)).mul(normalGeometry.y.smoothstep(- 1, 0.2).mul(0.3).add(0.72))
        })()
        this.hairs = {}
        // The light turns with the head
        const nodded = Fn(() =>
        {
            const angle = bow.x.mul(joint.x).mul(joint.z.oneMinus()).add(bow.y.mul(joint.z)).mul(down), c = cos(angle), s = sin(angle), { x, y, z } = normalGeometry
            return turn(vec3(x.mul(c).add(y.mul(s)), y.mul(c).sub(x.mul(s)), z))
        })
        this.getHair = (pattern, isHerd = false) =>
        {
            const name = isHerd ? `${pattern} herd` : pattern
            if(!this.hairs[name])
            {
                this.hairs[name] = new MeshDefaultMaterial({ colorNode: hair(pattern), normalNode: isHerd ? varying(nodded()).normalize() : turn(normalGeometry).normalize(), hasWater: false, hasLightBounce: false })
                this.hairs[name].positionNode = move(pattern, isHerd)
            }
            return this.hairs[name]
        }
    }

    // "herd": one of data/herds.js, whose head goes down to the grass and whose body lies down. Nothing of it opens, so the places of that move
    // carry how much each corner belongs to the neck and to the head: no more buffers than before
    makeFlying(parts, count, hair = null, herd = null)
    {
        const geometry = new THREE.InstancedBufferGeometry().copy(mergeGeometries(parts))
        if(herd)
        {
            const { position, joint } = geometry.attributes
            for(let i = 0; i < position.count; i++)
            {
                const [ inNeck, inHead ] = getWeights(herd, position.getX(i), position.getY(i), Math.abs(joint.getW(i)) >= 1.5)
                joint.setXYZ(i, inNeck, 0, inHead)
            }
        }
        const place = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage)
        const pose = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage)
        geometry.setAttribute('place', place)
        geometry.setAttribute('pose', pose)
        geometry.instanceCount = count
        const mesh = new THREE.Mesh(geometry, hair ? this.getHair(hair, !!herd) : this.flying)
        if(herd)
        {
            const { neck, head, give } = getBow(herd)
            mesh.userData.herd = { pivots: new THREE.Vector4(...herd.neck, ...herd.poll), bow: new THREE.Vector4(neck, head, give, herd.belly * 0.94) }
        }
        mesh.frustumCulled = false
        mesh.castShadow = true
        this.game.scene.add(mesh)
        return { mesh, place, pose }
    }

    setBirds()
    {
        // Snow finches: brown above, white below, black at the tips. A wing of six feathers that lies along the body, and opens
        const wing = (side) =>
        {
            const geometry = new THREE.BufferGeometry(), folded = [], away = [], beats = [], colours = [], brown = new THREE.Color('#8b7360'), white = new THREE.Color('#f7f1e8'), black = new THREE.Color('#2b2422'), colour = new THREE.Color()
            const put = (t, back) =>
            {
                const deep = 0.17 * (1 - t * 0.45), from = [ 0.1 - t * 0.3 - back * 0.13, 0.13 - back * 0.03 - t * 0.02, side * (0.1 - t * 0.055) ], to = [ 0.12 - t * t * 0.16 - back * deep, 0.12, side * (0.06 + t * 0.4 + back * t * 0.05) ]
                folded.push(...from)
                away.push(...to.map((value, k) => value - from[k]))
                beats.push(t * t)
                colour.copy(brown).lerp(white, clamp((0.75 - t) * 3, 0, 1) * back).lerp(black, clamp((t - 0.62) * 4, 0, 1)).toArray(colours, colours.length)
            }
            for(let i = 0; i < 6; i++)
            {
                const a = i / 6, b = (i + 1.1) / 6, faces = [ [ a, 0 ], [ a, 0.85 ], [ b, 0 ], [ b, 0 ], [ a, 0.85 ], [ (a + b) / 2, 1 ], [ b, 0 ], [ (a + b) / 2, 1 ], [ b, 0.8 ] ]
                for(const [ t, back ] of [ ...faces, ...faces.toReversed() ])
                    put(Math.min(1, t), back)
            }
            const add = (name, list, size) => geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), size))
            add('position', folded, 3)
            add('normal', beats.flatMap(() => [ 0, 1, 0 ]), 3)
            add('color', colours, 3)
            add('joint', beats.flatMap((beat, i) => [ ...away.slice(i * 3, i * 3 + 3), beat ]), 4)
            return geometry
        }
        const parts = [
            // Tail root, breast, throat and head in one line, the way a finch sits: upright, with its neck drawn in
            skin([ [ - 0.225, 0.095, 0, 0 ], [ - 0.2, 0.093, 0.028, 0.034 ], [ - 0.11, 0.088, 0.075, 0.08 ], [ 0.01, 0.085, 0.1, 0.106 ], [ 0.1, 0.105, 0.098, 0.1 ], [ 0.155, 0.15, 0.078, 0.08 ], [ 0.175, 0.185, 0.071, 0.071 ] ], [ '#7d6552', '#a58a74', '#efe6da' ], { sides: 12 }),
            skin([ [ 0.112, 0.19, 0, 0 ], [ 0.122, 0.19, 0.042, 0.042 ], [ 0.165, 0.198, 0.071, 0.068 ], [ 0.21, 0.198, 0.066, 0.061 ], [ 0.247, 0.188, 0.041, 0.037 ], [ 0.262, 0.184, 0.02, 0.018 ], [ 0.266, 0.183, 0, 0 ] ], [ '#8d8783', '#a39d97', '#4a403b' ], { sides: 12 }),
            // A short strong bill, upper and lower half
            skin([ [ 0.25, 0.189, 0.02, 0.018 ], [ 0.285, 0.185, 0.012, 0.011 ], [ 0.316, 0.176, 0, 0 ] ], [ '#d99a35' ], { sides: 6 }),
            skin([ [ 0.25, 0.174, 0.013, 0.015 ], [ 0.282, 0.173, 0.007, 0.008 ], [ 0.302, 0.173, 0, 0 ] ], [ '#b87b28' ], { sides: 6 }),
            ...[ - 1, 1 ].flatMap(s => [
                shape(new THREE.IcosahedronGeometry(0.0125, 1), '#120d0a', { position: [ 0.226, 0.205, s * 0.0545 ] }),
                // Legs with three toes in front, on the ground
                shape(new THREE.CylinderGeometry(0.0075, 0.006, 0.07, 5), '#3a2c26', { position: [ 0.02, - 0.01, s * 0.04 ], rotation: [ 0, 0, 0.25 ] }),
                ...[ - 0.5, 0, 0.5 ].map(a => shape(new THREE.BoxGeometry(0.05, 0.007, 0.008), '#3a2c26', { position: [ 0.034 + Math.cos(a) * 0.02, - 0.04, s * 0.04 + Math.sin(a) * 0.02 ], rotation: [ 0, - a, 0 ] }))
            ]),
            ...[ - 1, 1 ].map(s => shape(new THREE.BoxGeometry(0.2, 0.012, 0.035), s > 0 ? '#2b2422' : '#352c28', { position: [ - 0.27, 0.085, s * 0.022 ], rotation: [ 0, s * 0.1, 0.12 ] })),
            wing(- 1), wing(1)
        ]
        this.flocks = FLOCKS.map(([ x, z ], index) => ({ index, x, z, calm: 0, isScared: false, height: random(8, 12), radius: random(8, 13), turn: Math.random() < 0.5 ? 1 : - 1 }))
        this.birds = []
        for(const flock of this.flocks)
            for(let i = 0; i < BIRDS; i++)
            {
                const angle = random(0, 6.28), away = random(0.6, 3)
                const x = flock.x + Math.cos(angle) * away, z = flock.z + Math.sin(angle) * away
                this.birds.push({ flock, home: new THREE.Vector3(x, 0, z), at: new THREE.Vector3(), up: 0, delay: random(0, 0.35), yaw: random(0, 6), wait: random(0, 3), orbit: random(0, 6.28), beat: random(0, 6), size: random(1.15, 1.5) })
            }
        this.birdMesh = this.makeFlying(parts, this.birds.length)
        this.birdMesh.mesh.userData.cover = 1
        this.isPlaced = false
    }

    // The heights are known once the terrain is loaded
    land()
    {
        const { terrain } = this.game
        this.isPlaced = true
        for(const bird of this.birds)
        {
            bird.home.y = Math.max(terrain.getHeight(bird.home.x, bird.home.z), - 0.35) + 0.02
            bird.at.copy(bird.home)
        }
    }

    scare(position = this.game.player.position, distance = 22)
    {
        for(const flock of this.flocks)
            if(Math.hypot(position.x - flock.x, position.z - flock.z) < distance)
                this.flush(flock)
        if(position === this.game.player.position)
            this.bark()
    }

    flush(flock)
    {
        if(!flock.isScared)
        {
            const sound = this.game.audio.groups.get('birdTweet')
            if(sound)
                sound.items[flock.index % sound.items.length].play()
        }
        flock.isScared = true
        flock.calm = 0
    }

    updateBirds(delta)
    {
        const { player, physicalVehicle, ticker } = this.game
        const { place, pose } = this.birdMesh
        let isSomeNear = false
        for(const flock of this.flocks)
        {
            const distance = Math.hypot(player.position.x - flock.x, player.position.z - flock.z)
            flock.isNear = distance < 75
            isSomeNear ||= flock.isNear
            if(distance < (physicalVehicle.xzSpeed > 3 ? 9 : 4.5))
                this.flush(flock)
            // Back to the ground once it is quiet
            if(flock.isScared && distance > 14 && (flock.calm += delta) > 7)
                flock.isScared = false
        }
        this.birdMesh.mesh.visible = isSomeNear
        if(!isSomeNear)
            return
        const time = ticker.elapsed
        this.birds.forEach((bird, i) =>
        {
            const { flock, home, at } = bird
            if(!flock.isNear)
                return place.setW(i, 0)
            if(flock.isScared && bird.delay > 0 && bird.up === 0)
                bird.delay -= delta
            else
                bird.up = clamp(bird.up + (flock.isScared ? delta * 0.62 : - delta * 0.28), 0, 1)
            if(bird.up === 0)
            {
                if(!flock.isScared)
                    bird.delay = random(0, 0.35)
                // Pecks, hops and looks around
                bird.wait -= delta
                if(bird.wait < 0)
                {
                    bird.wait = random(0.6, 3)
                    bird.peck = Math.random() < 0.6 ? 0.7 : 0
                    bird.hop = Math.random() < 0.4 ? 0.25 : 0
                    if(bird.hop)
                        bird.yaw += random(- 1.4, 1.4)
                }
                bird.peck = Math.max(0, (bird.peck ?? 0) - delta)
                bird.hop = Math.max(0, (bird.hop ?? 0) - delta)
                place.setXYZW(i, home.x, home.y + Math.sin(bird.hop / 0.25 * Math.PI) * 0.14, home.z, bird.size)
                pose.setXYZW(i, bird.yaw, bird.peck > 0 ? - Math.abs(Math.sin(bird.peck * 14)) * 0.7 : 0, 0, 0)
                return
            }
            // Up to a circle over the place, and back
            const k = smooth(bird.up)
            const angle = bird.orbit + time * 0.55 * flock.turn
            const radius = flock.radius + Math.sin(bird.orbit * 3) * 2.5
            const x = home.x + (flock.x + Math.cos(angle) * radius - home.x) * k
            const y = home.y + (flock.height + Math.sin(time * 0.8 + bird.orbit * 2) * 1.2) * Math.pow(bird.up, 0.7)
            const z = home.z + (flock.z + Math.sin(angle) * radius - home.z) * k
            const vx = x - at.x, vy = y - at.y, vz = z - at.z
            const flat = Math.hypot(vx, vz)
            if(flat > 0.001)
                bird.yaw += wrap(Math.atan2(- vz, vx) - bird.yaw) * Math.min(1, delta * 7)
            at.set(x, y, z)
            // Beats hard to climb, glides from time to time
            const isGliding = bird.up === 1 && Math.sin(time * 0.9 + bird.orbit * 5) > 0.35
            bird.beat += delta * (isGliding ? 0 : 15 + (flock.isScared && bird.up < 1 ? 9 : 0))
            place.setXYZW(i, x, y, z, bird.size)
            pose.setXYZW(i, bird.yaw, clamp(Math.atan2(vy, Math.max(flat, 0.01)), - 0.5, 0.7), isGliding ? 0.5 : bird.beat, Math.min(1, bird.up * 9))
        })
        place.needsUpdate = pose.needsUpdate = true
    }

    setFishes()
    {
        // One smooth body from the root of the tail to the mouth, fins with rays of a lighter edge, gills and round eyes
        const RED = '#f0642c', PALE = '#ffe2c4', FIN = [ '#e0481c', '#ffb27a' ]
        const parts = [
            skin([ [ - 0.41, 0.01, 0, 0 ], [ - 0.4, 0.01, 0.045, 0.016 ], [ - 0.31, 0.01, 0.052, 0.028 ], [ - 0.17, 0.012, 0.105, 0.062 ], [ 0, 0.015, 0.15, 0.09 ], [ 0.15, 0.012, 0.142, 0.092 ], [ 0.27, 0, 0.102, 0.074 ], [ 0.355, - 0.008, 0.05, 0.043 ], [ 0.385, - 0.012, 0.018, 0.02 ], [ 0.388, - 0.012, 0, 0 ] ], [ '#c23f16', RED, PALE ], { sides: 12 }),
            // The tail with its fork
            fin([ [ - 0.38, 0.01, 0 ], [ - 0.42, 0.05, 0 ], [ - 0.53, 0.15, 0 ], [ - 0.6, 0.19, 0 ], [ - 0.575, 0.09, 0 ], [ - 0.525, 0.012, 0 ], [ - 0.575, - 0.07, 0 ], [ - 0.6, - 0.165, 0 ], [ - 0.53, - 0.13, 0 ], [ - 0.42, - 0.035, 0 ] ], FIN),
            // On its back, below its tail and below its belly
            fin([ [ 0, 0.14, 0 ], [ 0.12, 0.145, 0 ], [ 0.07, 0.24, 0 ], [ - 0.01, 0.255, 0 ], [ - 0.1, 0.2, 0 ], [ - 0.17, 0.115, 0 ] ], FIN),
            fin([ [ - 0.2, - 0.06, 0 ], [ - 0.13, - 0.095, 0 ], [ - 0.2, - 0.175, 0 ], [ - 0.26, - 0.15, 0 ], [ - 0.28, - 0.045, 0 ] ], FIN),
            ...[ - 1, 1 ].flatMap(s => [
                fin([ [ 0.13, - 0.05, s * 0.09 ], [ 0.17, - 0.035, s * 0.09 ], [ 0.09, - 0.06, s * 0.19 ], [ 0.03, - 0.095, s * 0.2 ], [ 0.02, - 0.1, s * 0.14 ], [ 0.12, - 0.08, s * 0.086 ] ], FIN),
                fin([ [ 0, - 0.115, s * 0.04 ], [ 0.04, - 0.12, s * 0.04 ], [ - 0.03, - 0.19, s * 0.09 ], [ - 0.08, - 0.18, s * 0.08 ], [ - 0.05, - 0.115, s * 0.035 ] ], FIN),
                // Behind the gills it is darker
                fin([ [ 0.19, 0.01, s * 0.0935 ], [ 0.205, 0.07, s * 0.079 ], [ 0.183, 0.05, s * 0.0915 ], [ 0.175, 0, s * 0.0965 ], [ 0.185, - 0.06, s * 0.0855 ], [ 0.205, - 0.06, s * 0.083 ] ], [ '#9c2f10' ]),
                shape(new THREE.IcosahedronGeometry(0.024, 1), '#ffe9b0', { position: [ 0.3, 0.026, s * 0.057 ], scale: [ 1, 1, 0.55 ] }),
                shape(new THREE.IcosahedronGeometry(0.0145, 1), '#140d0b', { position: [ 0.304, 0.027, s * 0.067 ], scale: [ 1, 1, 0.6 ] })
            ])
        ]
        // The body bends from behind the gills to the end of the tail
        for(const { attributes: { position, joint } } of parts)
            for(let i = 0; i < position.count; i++)
                joint.setZ(i, Math.max(0, 0.12 - position.getX(i)) ** 1.6 * 0.34)
        this.fishes = [ 0.5, 2, 3.5 ].map(wait => ({ wait, time: 0, isUp: false, from: new THREE.Vector3(), yaw: 0 }))
        this.fishMesh = this.makeFlying(parts, this.fishes.length)
        this.fishMesh.mesh.userData.cover = 2
        this.fishMesh.mesh.visible = false
    }

    updateFishes(delta)
    {
        const { player, terrain, water, world } = this.game
        const { place, pose, mesh } = this.fishMesh
        const surface = water.surfaceElevation
        let isSome = false
        this.fishes.forEach((fish, i) =>
        {
            if(!fish.isUp)
            {
                place.setW(i, 0)
                fish.wait -= delta
                if(fish.wait > 0)
                    return
                // Some water around
                fish.wait = 0.4
                const angle = random(0, 6.28), distance = random(7, 26)
                const x = player.position.x + Math.cos(angle) * distance, z = player.position.z + Math.sin(angle) * distance
                fish.yaw = random(0, 6.28)
                const reach = 2.4
                if(terrain.getHeight(x, z) > surface - 0.6 || terrain.getHeight(x + Math.cos(fish.yaw) * reach, z - Math.sin(fish.yaw) * reach) > surface - 0.6)
                    return
                fish.from.set(x, surface, z)
                fish.isUp = true
                fish.time = 0
                fish.size = random(1.3, 2.1)
                world.effects.burst('splash', fish.from, 10, 2.2, 5)
            }
            isSome = true
            const t = (fish.time += delta) / 0.95
            if(t >= 1)
            {
                fish.isUp = false
                fish.wait = random(1.2, 5)
                world.effects.burst('splash', { x: fish.from.x + Math.cos(fish.yaw) * 2.4, y: surface, z: fish.from.z - Math.sin(fish.yaw) * 2.4 }, 14, 2.6, 6)
                return place.setW(i, 0)
            }
            place.setXYZW(i, fish.from.x + Math.cos(fish.yaw) * 2.4 * t, surface - 0.3 + Math.sin(t * Math.PI) * 1.9, fish.from.z - Math.sin(fish.yaw) * 2.4 * t, fish.size)
            pose.setXYZW(i, fish.yaw - Math.sin(fish.time * 24) * 0.1, Math.cos(t * Math.PI) * 1.05, 0, Math.sin(fish.time * 24 - 0.6))
        })
        if(isSome || mesh.visible)
            place.needsUpdate = pose.needsUpdate = true
        mesh.visible = isSome
    }

    // A shiba. joint: pivot x and y, kind ( 1 legs, 3 head, 4 tail ), phase of the step
    setDog()
    {
        const FUR = '#e8883e', BACK = '#c9662a', LIGHT = '#fff1df', DARK = '#2a1a1c', RED = '#e0261c'
        const ball = (r, colour, options) => shape(new THREE.IcosahedronGeometry(r, 2), colour, options), coat = [ BACK, FUR, LIGHT ]
        const head = { joint: [ 0.3, 0.6, 3, 0 ] }
        const parts = [
            // Rump, waist, deep chest and shoulders in one, and the neck that comes out of them
            skin([ [ - 0.36, 0.5, 0, 0 ], [ - 0.345, 0.5, 0.085, 0.07 ], [ - 0.27, 0.495, 0.155, 0.125 ], [ - 0.14, 0.5, 0.152, 0.13 ], [ 0.02, 0.5, 0.155, 0.13 ], [ 0.17, 0.49, 0.185, 0.145 ], [ 0.29, 0.51, 0.165, 0.13 ], [ 0.37, 0.535, 0.09, 0.075 ], [ 0.395, 0.545, 0, 0 ] ], coat, { sides: 14 }),
            skin([ [ 0.17, 0.5, 0.13, 0.11 ], [ 0.27, 0.6, 0.142, 0.122 ], [ 0.35, 0.7, 0.122, 0.112 ], [ 0.41, 0.78, 0.1, 0.1 ] ], coat, { sides: 12, line: - 0.25 }),
            shape(new THREE.TorusGeometry(0.122, 0.021, 6, 18), RED, { position: [ 0.318, 0.655, 0 ], rotation: [ - 0.85, Math.PI / 2, 0, 'YXZ' ], scale: [ 1, 1.08, 1.2 ] }),
            ball(0.022, '#ffcf3c', { position: [ 0.425, 0.575, 0 ] }),
            // Skull, cheeks and the short muzzle
            skin([ [ 0.295, 0.79, 0, 0 ], [ 0.31, 0.79, 0.075, 0.08 ], [ 0.375, 0.8, 0.122, 0.128 ], [ 0.45, 0.8, 0.13, 0.136 ], [ 0.52, 0.778, 0.105, 0.108 ], [ 0.565, 0.752, 0.07, 0.066 ], [ 0.63, 0.738, 0.055, 0.049 ], [ 0.685, 0.735, 0.042, 0.038 ], [ 0.702, 0.735, 0, 0 ] ], coat, { sides: 14, line: 0.12, ...head }),
            ball(0.024, DARK, { position: [ 0.7, 0.755, 0 ], scale: [ 0.9, 0.8, 1.15 ], ...head }),
            // The mouth is a little open
            skin([ [ 0.54, 0.69, 0.02, 0.04 ], [ 0.61, 0.676, 0.018, 0.034 ], [ 0.655, 0.677, 0.011, 0.023 ], [ 0.665, 0.678, 0, 0 ] ], [ '#ff7d86', LIGHT ], { sides: 8, ...head }),
            // Rolled up over the back, thick and light below
            skin(Array.from({ length: 9 }, (_, i) => { const a = 3.35 - i * 0.6, r = 0.115 - i * 0.006, thick = 0.07 * Math.min(1, (9 - i) / 3.2) * (i ? 1 : 0.75); return [ - 0.285 + Math.cos(a) * r, 0.7 + Math.sin(a) * r, thick, thick * 0.95, 0.015 * i / 8 ] }), [ LIGHT, FUR, BACK ], { sides: 9, joint: [ - 0.3, 0.55, 4, 0 ] })
        ]
        for(const side of [ - 1, 1 ])
        {
            const front = { joint: [ 0.24, 0.42, 1, side * 0.35 ] }, hind = { joint: [ - 0.27, 0.42, 2, Math.PI + side * 0.35 ] }, z = side * 0.088
            parts.push(
                // An ear that stands, with its light inside
                skin([ [ 0.36, 0.885, 0.04, 0.045, side * 0.078 ], [ 0.372, 0.94, 0.026, 0.034, side * 0.092 ], [ 0.383, 0.99, 0.009, 0.013, side * 0.1 ], [ 0.386, 1.003, 0, 0, side * 0.101 ] ], [ BACK ], { sides: 7, smooth: 1, ...head }),
                fin([ [ 0.405, 0.918, side * 0.083 ], [ 0.402, 0.893, side * 0.058 ], [ 0.399, 0.978, side * 0.099 ], [ 0.4, 0.893, side * 0.108 ] ], [ '#ffd9c4' ], head),
                ball(0.0205, DARK, { position: [ 0.528, 0.812, side * 0.093 ], scale: [ 0.75, 1, 0.75 ], ...head }),
                ball(0.0062, '#ffffff', { position: [ 0.541, 0.82, side * 0.103 ], ...head }),
                // A light spot over each eye, as they have it
                ball(0.022, LIGHT, { position: [ 0.505, 0.856, side * 0.077 ], scale: [ 0.75, 0.55, 0.9 ], ...head }),
                // Shoulder, elbow, wrist and paw
                skin([ [ 0.2, 0.5, 0.03, 0.03, z ], [ 0.205, 0.43, 0.077, 0.052, z ], [ 0.215, 0.32, 0.053, 0.042, z ], [ 0.23, 0.2, 0.036, 0.033, z ], [ 0.235, 0.09, 0.032, 0.031, z ], [ 0.25, 0.035, 0.032, 0.033, z ] ], [ FUR ], { sides: 9, ...front }),
                skin([ [ 0.2, 0.026, 0, 0, z ], [ 0.208, 0.028, 0.026, 0.034, z ], [ 0.255, 0.032, 0.033, 0.041, z ], [ 0.3, 0.024, 0.022, 0.034, z ], [ 0.317, 0.018, 0, 0, z ] ], [ LIGHT ], { sides: 8, ...front }),
                // Thigh, knee, the hock that points back, and paw
                skin([ [ - 0.24, 0.55, 0.05, 0.03, z ], [ - 0.24, 0.45, 0.112, 0.058, z ], [ - 0.215, 0.33, 0.078, 0.05, z ], [ - 0.265, 0.225, 0.042, 0.035, z ], [ - 0.305, 0.15, 0.031, 0.029, z ], [ - 0.285, 0.07, 0.028, 0.029, z ], [ - 0.27, 0.035, 0.028, 0.03, z ] ], [ FUR ], { sides: 9, ...hind }),
                skin([ [ - 0.31, 0.026, 0, 0, z ], [ - 0.3, 0.028, 0.025, 0.033, z ], [ - 0.255, 0.032, 0.032, 0.04, z ], [ - 0.21, 0.024, 0.021, 0.033, z ], [ - 0.193, 0.018, 0, 0, z ] ], [ LIGHT ], { sides: 8, ...hind })
            )
        }
        const step = uniform(0), swing = uniform(0), sit = uniform(0), wag = uniform(0), look = uniform(new THREE.Vector2())
        const joint = attribute('joint', 'vec4')
        // Short thick fur: strands along the body and down the legs, in tufts. Not on the eyes and the nose
        const { perlin } = this.game.noises, { elapsedScaledUniform: time } = this.game.ticker
        const fur = Fn(() =>
        {
            const p = positionGeometry, colour = attribute('color', 'vec3'), isLeg = joint.z.greaterThan(0.5).and(joint.z.lessThan(2.5)).select(1, 0)
            const body = texture(perlin, vec2(p.x.mul(1.1).sub(p.y.mul(0.5)), p.y.mul(5).add(p.z.mul(4)))).r, leg = texture(perlin, vec2(p.x.add(p.z).mul(6), p.y.mul(1.2))).r, tuft = texture(perlin, vec2(p.x.mul(5).add(p.z.mul(3)), p.y.mul(11))).r
            return colour.mul(mix(body, leg, isLeg).sub(0.5).mul(0.42).add(tuft.sub(0.5).mul(0.34)).mul(colour.r.smoothstep(0.1, 0.25)).add(1))
        })()
        const material = new MeshDefaultMaterial({ colorNode: fur, hasWater: false, hasLightBounce: false, normalNode: modelNormalMatrix.mul(normalGeometry).normalize() })
        const rotate = (point, pivot, angle) =>
        {
            const away = point.xy.sub(pivot).toVar()
            return vec3(away.x.mul(cos(angle)).sub(away.y.mul(sin(angle))).add(pivot.x), away.x.mul(sin(angle)).add(away.y.mul(cos(angle))).add(pivot.y), point.z)
        }
        material.positionNode = Fn(() =>
        {
            const p = positionGeometry.toVar()
            const kind = joint.z
            const isLeg = kind.greaterThan(0.5).and(kind.lessThan(2.5))
            const angle = isLeg.select(sin(step.add(joint.w)).mul(swing).add(sit.mul(kind.greaterThan(1.5).select(0.8, - 0.4))), kind.sub(3).abs().lessThan(0.5).select(look.y, 0))
            // The chest breathes, faster than the steps of a rest
            const isBody = kind.lessThan(0.5).select(1, 0), breath = sin(time.mul(4.2)).mul(isBody).mul(p.x.sub(0.12).abs().smoothstep(0.1, 0.4).oneMinus())
            p.addAssign(normalGeometry.mul(vec3(0, 0.4, 1)).mul(breath).mul(0.008))
            // Now and then an ear turns to a sound, the left one and the right one in turn
            const twitch = sin(time.mul(0.83).add(p.z.sign().mul(1.5))).smoothstep(0.97, 1).mul(sin(time.mul(34))).mul(p.y.smoothstep(0.89, 1)).mul(kind.sub(3).abs().lessThan(0.5).select(1, 0))
            p.x.subAssign(twitch.mul(0.035))
            p.assign(rotate(p, joint.xy, angle))
            // The paw on its way to the front is lifted, the other ones stay on the ground
            p.y.addAssign(isLeg.select(cos(step.add(joint.w)).max(0).mul(swing).mul(positionGeometry.y.smoothstep(0.05, 0.4).oneMinus()).mul(0.13), 0))
            // Head to the sides, tail too
            p.z.addAssign(kind.greaterThan(3.5).select(p.y.sub(0.5).mul(wag), 0))
            p.z.addAssign(kind.sub(3).abs().lessThan(0.5).select(p.x.sub(joint.x).mul(look.x), 0))
            p.assign(rotate(p, vec3(- 0.28, 0.42, 0).xy, sit.mul(0.4)))
            p.y.subAssign(sit.mul(0.2))
            return p
        })()
        const mesh = new THREE.Mesh(mergeGeometries(parts), material)
        mesh.frustumCulled = false
        mesh.castShadow = true
        mesh.scale.setScalar(1.15)
        this.game.scene.add(mesh)
        this.dog = { mesh, step, swing, sit, wag, look, trail: [], yaw: 0, speed: 0, hop: 0, hopSpeed: 0, bored: 0, spin: 0, pitch: 1, isPlaced: false, state: 'play', time: 0, next: 0 }
        this.setHearts()

        this.barking = this.game.audio.register({ group: 'dog', path: 'sounds/dog/bark.mp3', autoplay: false, loop: false, volume: 0.4, antiSpam: 0.3, positions: new THREE.Vector3(), distanceFade: 48, onPlay: (item) =>
        {
            item.positions[0].copy(mesh.position)
            item.rate = this.dog.pitch * random(0.95, 1.05)
        } })
    }

    bark()
    {
        const { dog } = this
        if(!dog.mesh.visible || dog.mesh.position.distanceTo(this.game.player.position) > 25)
            return
        dog.pitch = 1
        this.game.ticker.wait(20, () => { this.barking.play(); this.hop(3) })
    }

    hop(speed = 3.4)
    {
        if(this.dog.hop === 0)
            this.dog.hopSpeed = speed
    }

    // Above the dog when it is happy
    setHearts()
    {
        const heart = new THREE.Shape()
        heart.moveTo(0, - 0.5).bezierCurveTo(- 0.9, 0.1, - 0.5, 0.75, 0, 0.3).bezierCurveTo(0.5, 0.75, 0.9, 0.1, 0, - 0.5)
        const geometry = new THREE.ExtrudeGeometry(heart, { depth: 0.2, bevelEnabled: false, curveSegments: 5 })
        const material = new MeshDefaultMaterial({ colorNode: vec3(1.5, 0.16, 0.3), hasWater: false, hasLightBounce: false, hasCoreShadows: false, hasDropShadows: false })
        const mesh = new THREE.InstancedMesh(geometry, material, 10)
        mesh.frustumCulled = false
        this.game.scene.add(mesh)
        this.hearts = { mesh, index: 0, items: Array.from({ length: 10 }, () => ({ time: 9, x: 0, y: 0, z: 0, side: 0 })), dummy: new THREE.Object3D() }
    }

    love()
    {
        const { hearts, dog } = this
        const { position } = dog.mesh
        Object.assign(hearts.items[hearts.index++ % hearts.items.length], { time: 0, x: position.x + random(- 0.4, 0.4), y: position.y + 1.2, z: position.z + random(- 0.4, 0.4), side: random(0, 6) })
    }

    updateHearts(delta)
    {
        const { mesh, items, dummy } = this.hearts
        let isSome = false
        items.forEach((item, i) =>
        {
            item.time += delta
            const t = item.time / 1.5
            isSome ||= t < 1
            dummy.position.set(item.x + Math.sin(item.time * 4 + item.side) * 0.18, item.y + t * 1.5, item.z)
            dummy.rotation.y = this.game.view.chase.theta + Math.sin(item.time * 3 + item.side) * 0.5
            dummy.scale.setScalar(t < 1 ? 0.34 * Math.min(1, t * 6) * Math.min(1, (1 - t) * 3) : 0)
            dummy.updateMatrix()
            mesh.setMatrixAt(i, dummy.matrix)
        })
        if(isSome || mesh.visible)
            mesh.instanceMatrix.needsUpdate = true
        mesh.visible = isSome
    }

    setDogState(state)
    {
        this.dog.state = state
        this.dog.time = 0
        this.dog.next = 0
        this.dog.count = 0
    }

    // Plays with the bike at home, says goodbye at the edge, waits, and goes mad when the bike is back
    updateDog(delta)
    {
        const { player, physicalVehicle: vehicle, terrain, water, world, ticker, view } = this.game
        const { dog } = this
        const { mesh, trail } = dog
        const target = view.place           // The bike, or the plane
        const isFlying = target !== player.position
        const distance = Math.hypot(target.x - HOME.x, target.z - HOME.z)
        const far = Math.hypot(target.x - mesh.position.x, target.z - mesh.position.z)
        dog.time += delta

        if(!dog.isPlaced)
        {
            dog.isPlaced = true
            const isHere = distance < HOME.leave
            mesh.position.set(isHere ? target.x + vehicle.sideward.x * 1.7 : HOME.x, 0, isHere ? target.z + vehicle.sideward.z * 1.7 : HOME.z)
            dog.yaw = Math.atan2(- vehicle.forward.z, vehicle.forward.x)
            dog.height = null
            this.setDogState(isHere ? 'play' : 'wait')
        }

        const { state } = dog
        const isAway = distance > HOME.leave || isFlying
        dog.wasFar ||= isFlying || distance > HOME.greet + 6
        if(state === 'play' && isAway || state === 'greet' && (isFlying || distance > HOME.greet + 4))
            this.setDogState('goodbye')
        else if(state === 'goodbye' && !isAway)
            this.setDogState('play')
        else if(state === 'goodbye' && dog.time > 6)
            this.setDogState('home')
        else if((state === 'wait' || state === 'home') && distance < (dog.wasFar ? HOME.greet : HOME.leave - 2) && !isFlying)
        {
            this.setDogState(dog.wasFar ? 'greet' : 'play')
            dog.wasFar = false
        }
        else if(state === 'greet' && dog.time > 8)
            this.setDogState('play')

        // Nobody can see it
        mesh.visible = far < 70
        if(!mesh.visible)
        {
            if(dog.state === 'home' || dog.state === 'goodbye')
            {
                mesh.position.set(HOME.x, 0, HOME.z)
                dog.height = null
                this.setDogState('wait')
            }
            trail.length = 0
            dog.speed = 0
            return
        }

        // Steps of the bike at home, on dry ground: no wall on the way
        const last = trail[trail.length - 1]
        const isOnGround = !isFlying && vehicle.wheels.inContactCount > 1 && terrain.getHeight(target.x, target.z) > water.surfaceElevation - 0.35
        if(isOnGround && distance < HOME.leave && (!last || Math.hypot(target.x - last.x, target.z - last.z) > 0.9))
        {
            trail.push({ x: target.x, z: target.z })
            if(trail.length > 60)
                trail.shift()
        }

        // Where to, and how fast
        let next = null, wanted = 0, isResting = false, isHappy = false
        if(dog.state === 'play')
        {
            while(trail.length > 1 && Math.hypot(trail[0].x - mesh.position.x, trail[0].z - mesh.position.z) < 1.4)
                trail.shift()
            next = trail[0]
            isResting = vehicle.xzSpeed < 1.5 && far < 4.2 && !(dog.zoom > 0)
            // Bored: it runs a round or two and jumps, to make the rider play
            if(isResting && dog.bored > 7)
            {
                dog.zoom = 3.4
                dog.next = dog.time + 0.3
            }
            wanted = isResting ? 0 : clamp((far + Math.max(0, trail.length - 6) * 0.5 - 3.2) * 2.1, 0, 27)
            if(dog.zoom > 0)
            {
                dog.zoom = vehicle.xzSpeed > 3 ? 0 : dog.zoom - delta
                dog.circle = (dog.circle ?? 0) + delta * 3
                next = { x: target.x + Math.cos(dog.circle) * 3, z: target.z + Math.sin(dog.circle) * 3 }
                wanted = 9.5
                isHappy = true
                if(dog.time > dog.next)
                {
                    dog.next = dog.time + 1
                    this.hop(3.8)
                    this.barking.play()
                    dog.spin ||= 1
                }
            }
        }
        else if(dog.state === 'goodbye')
        {
            // A few steps after the bike, then barks that get slower
            trail.length = 0
            const reach = Math.hypot(mesh.position.x - HOME.x, mesh.position.z - HOME.z)
            if(!isFlying && reach < HOME.leave - 2 && dog.time < 1.6)
            {
                next = target
                wanted = 11
            }
            else if(dog.time > dog.next && dog.count < 6)
            {
                dog.count++
                dog.next = dog.time + 0.42 + dog.count * 0.09
                dog.pitch = 1.08 - dog.count * 0.025
                this.barking.play()
                this.hop(2.2)
            }
            isResting = dog.time > 4.2
        }
        else if(dog.state === 'home')
        {
            next = HOME
            const left = Math.hypot(mesh.position.x - HOME.x, mesh.position.z - HOME.z)
            wanted = left > 1.2 ? 3.2 : 0
            if(left <= 1.2)
                this.setDogState('wait')
        }
        else if(dog.state === 'wait')
            isResting = true
        else
        {
            // Runs to the bike, then around it, jumps, turns in the air
            isHappy = true
            const isClose = far < 5
            dog.circle = (dog.circle ?? 0) + delta * 2.6
            next = isClose ? { x: target.x + Math.cos(dog.circle) * 2.7, z: target.z + Math.sin(dog.circle) * 2.7 } : target
            wanted = isClose ? 7.5 : clamp(8 + vehicle.xzSpeed, 8, 24)
            if(dog.time > dog.next)
            {
                dog.next = dog.time + random(0.45, 0.7)
                dog.count++
                dog.pitch = 1.2
                if(dog.count % 2)
                    this.barking.play()
                this.hop(isClose ? 4.4 : 3)
                if(isClose && dog.count % 3 === 0 && !dog.spin)
                    dog.spin = 1
                if(isClose)
                    this.love()
            }
        }
        next ??= mesh.position
        dog.bored = isResting ? dog.bored + delta : 0
        dog.speed += (wanted - dog.speed) * Math.min(1, delta * 5)
        const dx = next.x - mesh.position.x, dz = next.z - mesh.position.z
        const away = Math.hypot(dx, dz)
        const isMoving = dog.speed > 0.25 && away > 0.05
        if(isMoving)
        {
            const move = Math.min(away, dog.speed * delta)
            mesh.position.x += dx / away * move
            mesh.position.z += dz / away * move
        }
        // Without anywhere to go it turns to the bike
        const isLooking = dog.state === 'goodbye' || dog.state === 'wait'
        if(isMoving || isLooking)
        {
            const yaw = isMoving ? Math.atan2(- dz, dx) : Math.atan2(- (target.z - mesh.position.z), target.x - mesh.position.x)
            dog.yaw += wrap(yaw - dog.yaw) * Math.min(1, delta * (isMoving ? 9 : 5))
        }
        dog.spin = Math.max(0, dog.spin - delta / 0.62)

        // A hop now and then, and when the rider lands a trick
        dog.hop += dog.hopSpeed * delta
        dog.hopSpeed -= 13 * delta
        if(dog.hop <= 0)
            dog.hop = dog.hopSpeed = 0
        const floor = Math.max(terrain.getHeight(mesh.position.x, mesh.position.z), water.surfaceElevation - 0.25)
        dog.height = dog.height === null || dog.height === undefined ? floor : dog.height + (floor - dog.height) * Math.min(1, delta * 16)

        const run = clamp(dog.speed / 9, 0, 1)
        dog.step.value += delta * (6 + Math.min(16, dog.speed * 1.5)) * (dog.speed > 0.25 ? 1 : 0)
        const swing = dog.speed > 0.25 ? 0.35 + run * 0.6 : 0
        dog.swing.value += (swing - dog.swing.value) * Math.min(1, delta * 10)
        dog.sit.value += ((dog.bored > 1.1 ? 1 : 0) - dog.sit.value) * Math.min(1, delta * 6)
        dog.wagging = (dog.wagging ?? 0) + delta * (isHappy ? 30 : dog.state === 'wait' ? 5 : dog.bored > 1.1 ? 11 : 17)
        dog.wag.value = Math.sin(dog.wagging) * (isHappy ? 0.95 : 0.55)

        // Looks at the rider while sitting
        const facing = dog.bored > 0.4 ? clamp(wrap(Math.atan2(- (target.z - mesh.position.z), target.x - mesh.position.x) - dog.yaw), - 0.9, 0.9) : 0
        dog.look.value.x += (- facing - dog.look.value.x) * Math.min(1, delta * 4)
        dog.look.value.y = (dog.bored > 0.4 ? 0.12 : 0) + Math.sin(ticker.elapsed * 9) * 0.025

        mesh.position.y = dog.height + dog.hop + Math.abs(Math.sin(dog.step.value * 0.5)) * 0.14 * run
        mesh.rotation.set(0, dog.yaw + smooth(dog.spin) * Math.PI * 2, Math.sin(dog.step.value) * 0.1 * run)
        dog.dust = (dog.dust ?? 0) - delta
        if(dog.speed > 9 && dog.dust < 0 && dog.hop === 0)
        {
            dog.dust = 0.16
            world.effects.burst('dust', { x: mesh.position.x, y: mesh.position.y - 0.25, z: mesh.position.z }, 1, 0.8, 0.8, 0.5)
        }
    }

    update()
    {
        const { ticker, terrain, player } = this.game
        if(!terrain || !player)
            return
        if(!this.isPlaced)
            this.land()
        const delta = Math.min(ticker.deltaScaled, 0.05)
        this.updateBirds(delta)
        this.updateFishes(delta)
        this.updateDog(delta)
        this.updateHearts(delta)
        this.visitors.update(delta)
    }
}
