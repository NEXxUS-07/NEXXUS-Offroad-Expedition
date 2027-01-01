import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, float, positionWorld, normalWorld, uniform, vec4 } from 'three/tsl'

// Of the fog lamps: what they throw on the road. Selective yellow has no blue that drops would throw back
export const FOG = { yellow: [ 1, 0.74, 0.34 ], white: [ 1, 0.97, 0.92 ] }
const COLOURS = { fog: [ 2.1, 1.35, 0.4 ], white: [ 1.95, 1.9, 1.8 ], hazard: [ 2.4, 0.95, 0.08 ], head: [ 1.9, 1.75, 1.45 ], roof: [ 2, 1.9, 1.7 ], tail: [ 2, 0.22, 0.1 ], reverse: [ 1.25, 1.22, 1.12 ] }
const materials = {}, shapes = new Map()

// Two round discs side by side that look along x, with their middle at 1 and the edge at 0
export const getGlow = (way, size, side) =>
{
    const key = [ way, size, side.toFixed(2) ].join()
    if(shapes.has(key))
        return shapes.get(key)
    const position = [], near = [], index = [], EDGES = 14
    for(const s of [ - 1, 1 ])
    {
        const first = near.length
        position.push(0, 0, s * side)
        near.push(1)
        for(let i = 0; i < EDGES; i++)
        {
            const angle = i / EDGES * Math.PI * 2
            position.push(0, Math.sin(angle) * size, s * side + Math.cos(angle) * size)
            near.push(0)
            const a = first + 1 + i, b = first + 1 + (i + 1) % EDGES
            way > 0 ? index.push(first, b, a) : index.push(first, a, b)
        }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setIndex(index)
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    geometry.setAttribute('near', new THREE.Float32BufferAttribute(near, 1))
    shapes.set(key, geometry)
    return geometry
}

const shine = (colour, power) =>
{
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
    const near = attribute('near', 'float').max(0).pow(2.2).mul(power)
    material.outputNode = vec4(near.mul(colour[0]), near.mul(colour[1]), near.mul(colour[2]), 1)
    return material
}
export const getGlowMaterial = (kind) => materials[kind] ??= shine(COLOURS[kind], kind === 'hazard' ? blink : float(1))

// All hazard lamps of all cars blink together, from one clock: 85 times a minute, a little longer on than off
export const blink = uniform(0)
export const setBlink = (elapsed) => { blink.value = elapsed * 85 / 60 % 1 < 0.55 ? 1 : 0 }

/**
 * Where the lenses of each car are, measured in the models: forwards, up and to the side. The roof of the S79 has no bar, its light comes from the
 * front of the rack, and the S70 has its second pair on the bull bar. "turn" and "signal": the amber ones in front and behind, "reverse": the white ones
 */
const LENSES = {
    ridge: { head: [ 2.15, 1.06, 0.565 ], fog: [ 2.23, 0.93, 0.15 ], roof: [ 0.57, 1.93, 0.25 ], tail: [ - 2.21, 1.1, 0.675 ], turn: [ 2.13, 1.05, 0.7 ], signal: [ - 2.21, 0.98, 0.675 ], reverse: [ - 2.21, 0.92, 0.675 ] },
    s70: { head: [ 1.89, 1.1, 0.54 ], fog: [ 1.98, 1.46, 0.4 ], roof: [ 0.33, 2, 0.25 ], tail: [ - 2.41, 1, 0.645 ], turn: [ 1.84, 1.14, 0.64 ], signal: [ - 2.41, 0.9, 0.645 ], reverse: [ - 2.41, 0.93, 0.645 ] },
    s79: { head: [ 1.88, 1.09, 0.48 ], fog: [ 2.04, 0.85, 0.57 ], roof: [ 0.42, 1.83, 0.35 ], tail: [ - 2.48, 0.87, 0.6 ], turn: [ 1.87, 1.115, 0.68 ], signal: [ - 2.48, 0.87, 0.66 ], reverse: [ - 2.48, 0.87, 0.5 ] },
    runner: { head: [ 1.97, 1.15, 0.7 ], fog: [ 2.14, 0.92, 0.28 ], roof: [ 0.32, 1.98, 0.3 ], tail: [ - 2.21, 1.24, 0.74 ], turn: [ 1.96, 1.155, 0.775 ], signal: [ - 2.21, 1.27, 0.74 ], reverse: [ - 2.21, 1.2, 0.74 ] }
}
export const getLenses = (name) => LENSES[name] ?? LENSES.ridge

// A pair of lamps of a car, ready to put on its body
export const getPair = (name, lens, kind, size, way) =>
{
    const [ x, y, z ] = getLenses(name)[lens], mesh = new THREE.Mesh(getGlow(way, size, z), getGlowMaterial(kind))
    mesh.position.set(x, y, 0)
    mesh.visible = false
    return mesh
}
export const getHazards = (name) => [ getPair(name, 'turn', 'hazard', 0.17, 1), getPair(name, 'signal', 'hazard', 0.17, - 1) ]

/**
 * The beams of the own car in the air: seen in the dark, in mist, rain and dust. One mesh
 */
export class Beams
{
    constructor(body)
    {
        this.power = uniform(0)
        this.colour = uniform(new THREE.Color(1, 0.82, 0.55))
        const position = [], near = [], normal = [], index = [], EDGES = 16, LONG = 7.5
        for(const [ s, low ] of [ [ - 1, 0 ], [ 1, 0 ], [ - 1, 1 ], [ 1, 1 ] ])
        {
            const first = near.length, long = low ? LONG * 0.62 : LONG
            for(let ring = 0; ring < 2; ring++)
                for(let i = 0; i <= EDGES; i++)
                {
                    const angle = i / EDGES * Math.PI * 2, wide = ring ? long * (low ? 0.34 : 0.2) : 0.13, high = ring ? long * (low ? 0.08 : 0.16) : 0.12
                    position.push(ring * long, Math.sin(angle) * high - ring * long * (low ? 0.11 : 0.05) - low * 0.26, s * (0.62 + ring * low * 0.4) + Math.cos(angle) * wide)
                    normal.push(0, Math.sin(angle), Math.cos(angle))
                    near.push(ring ? 0 : low ? 0.75 : 1)
                    if(ring && i < EDGES)
                    {
                        const b = first + i, a = b + EDGES + 1
                        index.push(b, a, b + 1, a, a + 1, b + 1)
                    }
                }
        }
        const geometry = new THREE.BufferGeometry()
        geometry.setIndex(index)
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
        geometry.setAttribute('near', new THREE.Float32BufferAttribute(near, 1))
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
        // No hard edge: thin where it is seen from the side
        const facing = normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs().pow(1.8)
        // Between the corners a chip can come out a hair below 0, and that has no power: one such pixel made the whole picture black
        const amount = attribute('near', 'float').max(0).pow(1.5).mul(facing).mul(this.power)
        material.outputNode = vec4(this.colour.mul(amount), 1)
        this.mesh = new THREE.Mesh(geometry, material)
        this.mesh.visible = false
        this.mesh.frustumCulled = false
        body.add(this.mesh)
    }
}
