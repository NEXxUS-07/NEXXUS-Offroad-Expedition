import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, Fn, float, If, mix, positionLocal, positionWorld, smoothstep, texture, time, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl'
import { Game } from '../Game.js'
import { getRiverMaterial } from '../World/River.js'
import { cover, dim, getMist, tone } from './japanPaint.js'
import { personal } from '../Personal.js'

/**
 * The river of Japan is that of World/River.js. What falls is painted over it: long strands of white, pale blue and blue, torn at their
 * edges, that hurry down and break up below
 */
export const getFallMaterial = () =>
{
    const { noises, fog } = Game.getInstance(), material = getRiverMaterial({ tones: [ [ 0.012, 0.17, 0.24 ], [ 0.12, 0.5, 0.46 ], [ 0.98, 1.02, 1.05 ] ], clear: 1.9 }), river = material.outputNode
    material.outputNode = Fn(() =>
    {
        const seen = vec4(river).toVar(), flow = attribute('flow', 'vec3'), much = flow.z.smoothstep(0.55, 0.95).toVar()
        If(much.greaterThan(0.01), () =>
        {
            const down = time.mul(0.62), wide = positionWorld.x.add(positionWorld.z)
            const long = texture(noises.perlin, vec2(wide.mul(0.33), flow.y.mul(0.034).sub(down.mul(0.42)))).r, fine = texture(noises.perlin, vec2(wide.mul(0.95).add(0.3), flow.y.mul(0.06).sub(down.mul(0.7)))).r
            const strand = long.mul(0.6).add(fine.mul(0.5)).toVar(), light = strand.smoothstep(0.36, 0.44).mul(0.42).add(strand.smoothstep(0.5, 0.58).mul(0.36)).add(strand.smoothstep(0.64, 0.72).mul(0.22))
            const colour = mix(vec3(0.2, 0.46, 0.72), vec3(0.97, 1, 1.03), light).mul(vec3(tone).mul(0.8).add(0.03))
            // Torn at both sides, more of it the further down
            const edge = flow.x.abs().add(fine.sub(0.5).mul(1.1)).smoothstep(0.86, 0.66)
            seen.assign(mix(seen, vec4(mix(colour, getMist(), fog.strength), edge.mul(0.97)), much))
        })
        return seen
    })()
    return material
}

// Red and yellow leaves and pale petals that sail down around the eye, turned over by the wind. One mesh, all of it in the shader; "eye" follows
// the camera, "gone" is how far the wind has carried them. None for those who want less motion
export const buildLeaves = (count) =>
{
    const { matchMedia } = window, plane = new THREE.PlaneGeometry(0.13, 0.11), geometry = new THREE.InstancedBufferGeometry(), eye = uniform(new THREE.Vector3()), gone = uniform(new THREE.Vector3())
    geometry.setIndex(plane.index)
    geometry.setAttribute('position', plane.attributes.position)
    geometry.setAttribute('uv', plane.attributes.uv)
    geometry.setAttribute('own', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, (_, i) => Math.abs(Math.sin(i * 127.1 + 3.7) * 43758.5453) % 1), 4))
    geometry.instanceCount = personal.isCalm ? 0 : count
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), own = attribute('own', 'vec4'), box = vec3(26, 11, 26), turn = own.w.mul(6.28).add(time.mul(own.x.add(0.8))), light = varying(turn.sin().mul(0.25).add(0.85))
    const sway = vec3(time.mul(own.z.add(0.7)).add(own.x.mul(20)).sin(), 0, time.mul(own.x.add(0.6)).add(own.y.mul(20)).cos()).mul(0.5)
    // The box goes with the eye, the leaves in it stay where they are in the world
    const at = own.xyz.mul(box).add(gone.mul(vec3(1, own.w.mul(0.5).add(0.75), 1))).sub(eye).mod(box).sub(box.mul(vec3(0.5, 0.4, 0.5))).add(eye).add(sway)
    const x = positionLocal.x, y = positionLocal.y, c = turn.cos(), s = turn.sin()
    material.positionNode = at.add(vec3(x.mul(c).add(y.mul(s).mul(0.4)), x.mul(s).mul(0.7).add(y.mul(c)), y.mul(s).sub(x.mul(s).mul(c).mul(0.6))))
    material.outputNode = Fn(() =>
    {
        const p = uv().sub(0.5).mul(2), kind = varying(own.y), way = p.y.atan(p.x)
        // Maple leaves have five points, petals are round
        const edge = mix(way.mul(5).cos().mul(0.3).add(0.62), float(0.7), smoothstep(0.72, 0.73, kind))
        const colour = mix(mix(vec3(0.86, 0.1, 0.1), vec3(0.96, 0.62, 0.12), smoothstep(0.45, 0.46, kind)), vec3(1, 0.78, 0.84), smoothstep(0.72, 0.73, kind))
        p.length().greaterThan(edge).discard()
        return vec4(colour.mul(light).mul(vec3(tone).mul(0.92).add(0.03)), 1)
    })()
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = 'falling leaves'
    mesh.frustumCulled = false
    return { mesh, eye, gone }
}

// Veils of mist that hang over the pool and drift: a few soft pictures that look at the eye. "spots": [ x, y, z, size ] in the world
export const buildMist = (spots) =>
{
    const { noises } = Game.getInstance(), plane = new THREE.PlaneGeometry(1, 0.62), geometry = new THREE.InstancedBufferGeometry()
    geometry.setIndex(plane.index)
    geometry.setAttribute('position', plane.attributes.position)
    geometry.setAttribute('uv', plane.attributes.uv)
    geometry.setAttribute('place', new THREE.InstancedBufferAttribute(new Float32Array(spots.flat()), 4))
    geometry.instanceCount = spots.length
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), place = attribute('place', 'vec4'), look = place.xz.sub(cameraPosition.xz).normalize(), own = varying(place.x.mul(0.31).fract())
    const beat = time.mul(0.11).add(own.mul(6.28))
    material.positionNode = place.xyz.add(vec3(look.y.negate(), 0, look.x).mul(positionLocal.x.mul(place.w).add(beat.sin().mul(1.2)))).add(vec3(0, positionLocal.y.mul(place.w).add(beat.mul(1.7).sin().mul(0.35)), 0))
    material.outputNode = Fn(() =>
    {
        const at = uv().sub(0.5).mul(2), body = at.length().smoothstep(1, 0.1), puffs = texture(noises.perlin, uv().mul(vec2(0.42, 0.3)).add(vec2(own.mul(7).add(time.mul(0.012)), time.mul(- 0.02)))).r
        const near = positionWorld.sub(cameraPosition).length().smoothstep(3, 14).mul(positionWorld.sub(cameraPosition).length().smoothstep(120, 80))
        return vec4(vec3(0.86, 0.94, 1).mul(vec3(tone).mul(0.92).add(0.02)), body.mul(smoothstep(0.3, 0.75, puffs)).mul(near).mul(cover.mul(0.15).add(0.8)).mul(dim.mul(0.3).oneMinus()))
    })()
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = 'mist'
    mesh.frustumCulled = false
    mesh.renderOrder = 2
    return mesh
}
