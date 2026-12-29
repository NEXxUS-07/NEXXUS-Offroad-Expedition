import * as THREE from 'three/webgpu'
import { attribute, color, mix, positionLocal, sin, smoothstep, vec3 } from 'three/tsl'
import { MeshDefaultMaterial } from '../../Materials/MeshDefaultMaterial.js'

const LINES = 28, PARTS = 14, ROUNDS = 5
const THICK = 0.021                     // Metres from the middle of a line to its outside: the cars are bigger than real ones, and so is this
const FAR = 0.0014                     // Never thinner than this for each metre from the camera: about a pixel on a phone

/**
 * A braided line, lit like everything else and hidden by what stands in front of it. "ran" tells each piece how many metres lie before it
 * and how long it is, so the braid runs on over the joints
 */
export const makeRope = (game, geometry, count) =>
{
    geometry = geometry.clone()
    const ran = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('ran', ran)
    const at = attribute('ran', 'vec2'), along = at.x.add(positionLocal.x.mul(at.y)).mul(95), around = attribute('around', 'float').mul(Math.PI * 4)
    const braid = smoothstep(- 0.35, 0.5, sin(along.add(around)).mul(sin(along.sub(around)))), tracer = smoothstep(0.93, 0.98, sin(along.mul(0.5).add(around.mul(0.5))))
    const red = mix(vec3(0.2, 0.012, 0.008), vec3(0.78, 0.05, 0.03), braid)
    const material = new MeshDefaultMaterial({ colorNode: mix(red, color('#ffb27a'), tracer.mul(0.7)), hasWater: false, hasCoreShadows: true, hasDropShadows: false })
    const mesh = new THREE.InstancedMesh(geometry, material, count)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.visible = false
    game.scene.add(mesh)
    return Object.assign(mesh, { ran })
}

// How thick a line is drawn at this place
export const getThickness = (camera, point, thick = 1) => Math.max(THICK * thick, camera.position.distanceTo(point) * FAR)

/**
 * Every rope between two cars, on all devices of the room. A chain of points: it hangs, lies on the ground, swings and gets straight.
 * All in one mesh
 */
export class RopeView
{
    constructor(game, geometry)
    {
        this.game = game
        this.mesh = makeRope(game, geometry, LINES * PARTS)
        this.chains = new Map()
        this.axis = new THREE.Vector3(1, 0, 0)
        this.a = new THREE.Vector3()
        this.b = new THREE.Vector3()
        this.size = new THREE.Vector3()
        this.turn = new THREE.Quaternion()
        this.matrix = new THREE.Matrix4()
    }

    remove(key)
    {
        this.chains.delete(key)
    }

    // "items" are { key, from, to, length, tension, thick }, tension from 0 to 1
    update(items, delta)
    {
        const { mesh, chains, game: { terrain, ticker } } = this
        let count = 0
        for(const key of chains.keys())
            items.some(item => item.key === key) || chains.delete(key)
        for(const { key, from, to, length, tension, thick = 1 } of items.slice(0, LINES))
        {
            let chain = chains.get(key)
            if(!chain || chain[0].distanceToSquared(from) > 100)
            {
                chain = Array.from({ length: PARTS + 1 }, (_, i) => new THREE.Vector3().lerpVectors(from, to, i / PARTS))
                chain.before = chain.map(point => point.clone())
                chains.set(key, chain)
            }
            // Where each point is on its way, then as long as the rope is
            const step = Math.min(0.033, delta), drop = 9.81 * step * step * 2, rest = Math.max(length, from.distanceTo(to)) / PARTS
            for(let i = 1; i < PARTS; i++)
            {
                const point = chain[i], before = chain.before[i], { x, y, z } = point
                point.x += (x - before.x) * 0.965
                point.y += (y - before.y) * 0.965 - drop
                point.z += (z - before.z) * 0.965
                before.set(x, y, z)
            }
            for(let round = 0; round < ROUNDS; round++)
            {
                chain[0].copy(from)
                chain[PARTS].copy(to)
                for(let i = 0; i < PARTS; i++)
                {
                    const a = chain[i], b = chain[i + 1], way = this.a.subVectors(b, a), long = way.length() || 0.001
                    way.multiplyScalar((long - rest) / long * 0.5)
                    if(long < rest)
                        way.multiplyScalar(0.15)
                    a.add(way)
                    b.sub(way)
                }
            }
            // Tight it is straight, and hums
            const tight = Math.min(1, Math.max(0, tension * 4)), hum = tension * 0.018 * Math.sin(ticker.elapsed * 90)
            for(let i = 1; i < PARTS; i++)
            {
                const point = chain[i], k = i / PARTS
                if(tight > 0)
                    point.lerp(this.b.lerpVectors(from, to, k), tight * 0.7)
                point.y = Math.max(point.y + hum * Math.sin(k * Math.PI), tight < 1 ? terrain.getHeight(point.x, point.z) + 0.05 : - Infinity)
            }
            chain[0].copy(from)
            chain[PARTS].copy(to)
            // A little thinner under load
            let ran = 0
            for(let i = 0; i < PARTS; i++)
            {
                const way = this.a.subVectors(chain[i + 1], chain[i]), long = Math.max(0.01, way.length())
                this.turn.setFromUnitVectors(this.axis, way.divideScalar(long))
                const w = getThickness(this.game.view.camera, chain[i], thick * (1 - tension * 0.12))
                mesh.ran.setXY(count, ran, long)
                ran += long
                mesh.setMatrixAt(count++, this.matrix.compose(chain[i], this.turn, this.size.set(long, w, w)))
            }
        }
        mesh.count = count
        mesh.visible = count > 0
        if(count)
            mesh.instanceMatrix.needsUpdate = mesh.ran.needsUpdate = true
    }
}
