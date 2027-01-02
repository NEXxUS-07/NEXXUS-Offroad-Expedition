import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, float, Fn, fract, mix, normalize, positionWorld, sin, smoothstep, texture, time, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { Game } from '../Game.js'
import { float as move } from '../../data/river.js'
import { clamp } from '../utilities/maths.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { pictures } from './Wild.js'
import { getRings } from './Wet.js'

/**
 * The water of the lands: it runs along its bed, slower at the banks and over shallows, turns white behind stones and where it falls, and
 * the ground shows through where it is not deep. Leaves and wood drift with the same current that carries a car, see data/river.js. "flow" is across, along and how much it falls. "stream" is the way in the world, how fast,
 * and how white; "deep" metres to the ground
 */
const rise = uniform(0).onObjectUpdate(({ object }) => object.userData.rise ?? 0)       // Metres a water of the Dead Zone stands higher
const car = uniform(new THREE.Vector4()), drift = uniform(new THREE.Vector2(1, 0))    // Place, how deep it stands, how fast the water passes it; which way

// "stones": [ x, z, radius ] in the water. "getWay" gives [ x, z, speed ] of the land for a corner
export const finishWater = (land, geometry, { stones = [], getWay = () => [ 0.7, 0.7, 0.05 ] } = {}) =>
{
    const { position } = geometry.attributes, deep = new Float32Array(position.count), stream = new Float32Array(position.count * 4)
    for(let i = 0; i < position.count; i++)
    {
        const x = position.getX(i), y = position.getY(i), z = position.getZ(i), [ wx, wz, speed ] = getWay(i, x, z)
        deep[i] = y - land.sample(x, z)
        // Calm water before a stone, white water behind it
        let white = 0
        for(const [ sx, sz, r ] of stones)
        {
            const dx = x - sx, dz = z - sz, along = dx * wx + dz * wz, off = Math.abs(dx * wz - dz * wx)
            if(along > - r * 1.3 && along < r * 6 + 1.5)
                white = Math.max(white, clamp(1.25 - off / (r + 0.35 + Math.max(0, along) * 0.12), 0, 1) * clamp(1 - Math.max(0, along) / (r * 6 + 1.5), 0, 1))
        }
        // The land is turned around in the world
        stream.set([ - wx, - wz, speed * clamp(0.35 + deep[i] * 1.6, 0.35, 1), white * clamp(speed * 1.6, 0, 1) ], i * 4)
    }
    geometry.setAttribute('deep', new THREE.BufferAttribute(deep, 1))
    geometry.setAttribute('stream', new THREE.BufferAttribute(stream, 4))
    return geometry
}

// "tones": deep, over the ground, foam. "clear": how far one looks in. "silt": how much earth it carries, 0 to 1: long streaks, and less of the sky in it
export const getRiverMaterial = ({ tones, clear = 3.4, falls = 1, silt = 0, hasRise = false, getShine = null }) =>
{
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true }), { fog, noises, lighting, quality: { isMobile } } = Game.getInstance()
    material.outputNode = Fn(() =>
    {
        const flow = attribute('flow', 'vec3'), stream = attribute('stream', 'vec4'), deep = (hasRise ? attribute('deep', 'float').add(rise) : attribute('deep', 'float')).max(0).toVar(), p = positionWorld.xz, way = stream.xy, speed = stream.z.toVar()
        const look = cameraPosition.sub(positionWorld).toVar(), away = look.length(), near = away.smoothstep(75, 16).toVar()
        look.divAssign(away)
        // The same ripples twice, half a beat apart: each is gone when it starts anew, so nothing jumps
        const beat = time.mul(0.42), one = fract(beat), two = fract(beat.add(0.5)), push = way.mul(speed.mul(1.5))
        const get = (t, shift) => { const at = p.mul(0.23).sub(push.mul(t).mul(0.55)).add(shift); return isMobile ? texture(noises.perlin, at.mul(0.62)).rg : texture(pictures.detail, at).gb.mul(0.42).add(texture(noises.perlin, at.mul(0.8)).rg.mul(0.75)) }
        const ripple = mix(get(one, 0), get(two, 0.37), one.sub(0.5).abs().mul(2)).toVar(), cloud = texture(noises.perlin, vec2(flow.x.mul(0.16), flow.y.mul(0.03).sub(time.mul(speed).mul(0.05)))).r.toVar()

        // Around the car, and behind it as the water sees it
        const off = p.sub(car.xy), along = off.dot(drift), side = off.x.mul(drift.y).sub(off.y.mul(drift.x)).abs(), force = car.z.mul(car.w)
        const wake = side.sub(along.max(0).mul(0.34).add(1.05)).div(along.max(0).mul(0.07).add(0.22)).pow(2).negate().exp().mul(smoothstep(- 2.2, - 0.8, along)).mul(along.max(0).mul(- 0.3).exp()).toVar()
        wake.addAssign(along.add(2.25).div(0.3).pow(2).negate().exp().mul(smoothstep(1.35, 0.7, side)))
        wake.mulAssign(force)
        const rings = off.length().mul(5.5).sub(time.mul(6)).sin().mul(off.length().mul(- 0.42).exp()).mul(car.z).mul(0.5)

        const lean = ripple.sub(0.55).mul(speed.mul(0.4).add(0.2)).mul(near.mul(0.8).add(0.2)).add(rings.mul(0.12)).add(isMobile ? 0 : getRings(p).mul(near).mul(0.16)).add(wake.mul(0.12)).toVar()
        const n = normalize(vec3(lean.x, 1, lean.y)), facing = look.y.abs().max(0.02)

        // What the water takes away of the light on its way to the ground and back
        const lost = deep.mul(clear).div(facing.mul(0.6).add(0.4)).negate().exp().toVar()
        const colour = mix(vec3(...tones[0]), vec3(...tones[1]), lost.mul(0.8).add(cloud.sub(0.5).mul(0.35)).clamp(0, 1)).toVar()
        colour.mulAssign(ripple.x.sub(0.5).mul(0.35).add(1))
        if(silt)
        {
            const streak = texture(noises.perlin, vec2(flow.x.mul(0.55).add(cloud.mul(0.12)), flow.y.mul(0.021).sub(time.mul(speed).mul(0.034)))).r
            colour.mulAssign(streak.sub(0.5).mul(silt * 1.5).add(1))
        }
        const light = lighting.colorUniform.mul(lighting.intensityUniform).mul(0.74).toVar()
        colour.mulAssign(light)
        // The sky in it, broken by the ripples, and the dark of the bank between them
        const mirror = look.dot(n).clamp(0, 1).oneMinus().pow(3.2).mul(0.82 - silt * 0.34).add(0.05)
        // Where a land has lamps, they stand in its water too
        getShine ? colour.assign(colour.mul(mirror.oneMinus()).add(getShine({ look, n })).mul(ripple.y.mul(0.3).add(0.85))) : colour.assign(mix(colour, fog.color.mul(ripple.y.mul(0.5).add(0.72)), mirror))
        const sun = normalize(look.add(lighting.directionUniform)).dot(n).clamp(0, 1).pow(160)
        colour.addAssign(light.mul(sun).mul(0.55).mul(near))

        // Foam: behind stones, over shallows that run fast, along the edge, where it falls, and where the car breaks it
        const spots = isMobile ? ripple.x.mul(1.1) : mix(texture(pictures.detail, p.mul(0.47).sub(push.mul(one).mul(1.1))).g, texture(pictures.detail, p.mul(0.47).sub(push.mul(two).mul(1.1)).add(0.37)).g, one.sub(0.5).abs().mul(2))
        const fall = sin(flow.y.mul(2.3).sub(time.mul(9)).add(cloud.mul(9))).mul(0.25).add(0.75)
        const white = stream.w.mul(0.75).add(smoothstep(0.34, 0.08, deep).mul(speed).mul(0.5)).add(smoothstep(0.1, 0.02, deep).mul(0.18)).add(wake).toVar()
        const foam = smoothstep(white.oneMinus(), white.oneMinus().add(0.34), spots.mul(0.85).add(0.12)).mul(white.mul(3).clamp(0, 1)).toVar()
        foam.assign(foam.max(flow.z.mul(falls).mul(fall.mul(0.6).add(spots.mul(0.6))).clamp(0, 1)))
        colour.assign(mix(colour, vec3(...tones[2]).mul(light), foam.mul(0.9).clamp(0, 1)))
        const alpha = lost.oneMinus().max(mirror.mul(0.8)).mul(smoothstep(0, 0.05, deep)).max(foam.mul(0.92)).max(flow.z.mul(0.96))
        return vec4(mix(colour, fog.color, fog.strength), alpha.clamp(0, 1))
    })()
    return material
}

// The own car in it: the water that passes, from the current and from the way it drives. It stands still, and the river still breaks at it
export const updateRiver = (vehicle) =>
{
    const items = vehicle.car?.items, wet = items ? items.reduce((sum, { wet = 0 }) => sum + clamp(wet * 1.6, 0, 1), 0) / items.length : 0, { x, z } = vehicle.position
    const pool = items?.find(({ water, wet }) => water && wet)?.water, vx = (pool?.x ?? 0) - vehicle.velocity.x, vz = (pool?.z ?? 0) - vehicle.velocity.z, fast = Math.hypot(vx, vz)
    car.value.set(x, z, car.value.z + (wet - car.value.z) * 0.12, clamp(fast / 2.2, 0, 1))
    fast > 0.05 && drift.value.set(vx / fast, vz / fast)
    ;(flotsam ??= new Flotsam()).update(vehicle, wet, pool)
    return car.value
}

/**
 * Leaves and sticks on a river that runs: a dozen around the car, one draw, and none where no river is near. They go where the current
 * goes that Trail.js:getWater() gives to a car, around the car when it stands in the way, and only as far as the water is deep enough
 */
const AROUND = 17, DEEP = 0.12
let flotsam = null
// Made while a map is still behind its picture, for the maps with water that runs
export const getFlotsam = () => (flotsam ??= new Flotsam()).mesh
class Flotsam
{
    constructor()
    {
        this.game = Game.getInstance()
        const { quality: { isMobile }, scene } = this.game, count = isMobile ? 9 : 16
        this.items = Array.from({ length: count }, (_, i) => ({ x: 0, z: 0, turn: i * 2.4, spin: (i % 2 ? 1 : - 1) * (0.2 + i % 5 * 0.12), isStick: i % 3 === 0, size: 0.75 + i % 4 * 0.17, isOn: false }))
        // A leaf with a bent middle and a piece of wood in one shape: the scale of each says which it is
        const geometry = new THREE.BoxGeometry(1, 1, 1, 4, 1, 1).toNonIndexed(), { position } = geometry.attributes
        for(let i = 0; i < position.count; i++)
        {
            const x = position.getX(i) * 2
            position.setXYZ(i, position.getX(i), position.getY(i) + x * x * 0.6, position.getZ(i) * (1 - x * x * 0.55))
        }
        geometry.computeVertexNormals()
        this.mesh = new THREE.InstancedMesh(geometry, new MeshDefaultMaterial({ colorNode: attribute('tint', 'vec3'), hasWater: false }), count)
        const tint = new Float32Array(count * 3), colour = new THREE.Color()
        this.items.forEach(({ isStick }, i) => { colour.set(isStick ? [ '#4a3524', '#5d4630' ][i % 2] : [ '#7d8b35', '#a8742c', '#5f7a2e' ][i % 3]).toArray(tint, i * 3) })
        geometry.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3))
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        this.mesh.frustumCulled = false
        this.mesh.visible = false
        scene.add(this.mesh)
        this.object = new THREE.Object3D()
        this.out = { x: 0, y: 0, z: 0 }
        this.car = { x: 0, z: 0, u: 1, w: 0, isIn: false }
        this.seed = 11
    }

    random()
    {
        this.seed = this.seed * 16807 % 2147483647
        return this.seed / 2147483647
    }

    // Water that runs and is deep enough to float in, or nothing
    getStream(near, x, z)
    {
        const water = near(x, z, this.out)
        return water && Math.hypot(water.x, water.z) > 0.12 && water.y - this.game.terrain.getHeight(x, z) > DEEP ? water : null
    }

    update(vehicle, wet, pool)
    {
        const { items, mesh, object, car, game: { world: { trail, effects }, ticker } } = this, { x, z } = vehicle.position, near = trail?.getWater()
        // Seas and pools stand still
        if(!near || near === trail.askSea || near === trail.askPools)
            return void (mesh.visible && this.hide())
        const flat = Math.hypot(vehicle.forward.x, vehicle.forward.z) || 1
        Object.assign(car, { x, z, u: vehicle.forward.x / flat, w: vehicle.forward.z / flat, isIn: wet > 0.15 })
        let count = 0
        // A flood brings branches down
        const wood = 1 + Math.min(1.6, (trail.stream ? trail.hazards.sequences.getLift(trail.stream.metre) : 0) * 2)
        for(const item of items)
        {
            const stream = item.isOn && Math.hypot(item.x - x, item.z - z) < AROUND + 6 ? this.getStream(near, item.x, item.z) : null
            if(stream)
            {
                move(item, stream, ticker.deltaScaled, car)
                item.y = stream.y
            }
            else
            {
                // Another one, not under the eyes: it comes up over a second
                const a = this.random() * Math.PI * 2, far = 3 + this.random() * (AROUND - 3), px = x + Math.cos(a) * far, pz = z + Math.sin(a) * far, water = this.getStream(near, px, pz)
                item.isOn = !!water
                water && Object.assign(item, { x: px, z: pz, y: water.y, age: 0 })
            }
            if(!item.isOn)
                continue
            item.age += ticker.delta
            const { isStick } = item, size = item.size * clamp(item.age, 0, 1)
            object.position.set(item.x, item.y + 0.012, item.z)
            object.rotation.set(0, item.turn, 0)
            isStick ? object.scale.set(0.62 * size * wood, 0.045 * size * wood, 0.05 * size * wood) : object.scale.set(0.2 * size, 0.014, 0.12 * size)
            object.updateMatrix()
            mesh.setMatrixAt(count++, object.matrix)
        }
        mesh.count = count
        mesh.visible = count > 0
        mesh.instanceMatrix.needsUpdate = count > 0
        // White water behind a car that the river breaks at goes down the river too
        const fast = pool ? Math.hypot(pool.x, pool.z) : 0
        if(wet > 0.3 && fast > 0.3 && Math.random() < ticker.delta * 6 * wet * effects.amount)
        {
            const side = Math.random() * 2.4 - 1.2
            effects.emit('foam', x + pool.x / fast * 1.4 - pool.z / fast * side, pool.y + 0.06, z + pool.z / fast * 1.4 + pool.x / fast * side, pool.x * 2, 0.25, pool.z * 2, 0.5)
        }
    }

    hide()
    {
        this.mesh.visible = false
        for(const item of this.items)
            item.isOn = false
    }
}

// Round water: enough rings for the depth to show
export const addPool = ([ x, z, y, radius ], { position, flow, index }, rings = 6, around = 36) =>
{
    const from = position.length / 3
    position.push(x, y, z)
    flow.push(0, 0, 0)
    for(let r = 1; r <= rings; r++)
        for(let i = 0; i < around; i++)
        {
            const a = i / around * Math.PI * 2, far = radius * r / rings, j = (i + 1) % around, on = from + 1 + (r - 1) * around, before = on - around
            position.push(x + Math.cos(a) * far, y, z + Math.sin(a) * far)
            flow.push(r / rings, (Math.cos(a) + Math.sin(a) * 0.6) * far, 0)
            r === 1 ? index.push(from, on + j, on + i) : index.push(before + i, before + j, on + i, on + i, before + j, on + j)
        }
}
