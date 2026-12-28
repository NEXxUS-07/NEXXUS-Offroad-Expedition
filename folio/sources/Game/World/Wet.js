import * as THREE from 'three/webgpu'
import { If, attribute, float, Fn, fract, mix, positionWorld, smoothstep, time, uniform, vec2, vec4 } from 'three/tsl'
import { Game } from '../Game.js'
import { clamp } from '../utilities/maths.js'

/**
 * What water does to the ground: rain that falls now ("rain"), how wet the ground is from it ("soaked", it dries slowly), and the tracks
 * of wet tyres. Only a look: grip and depth are those of Trail.js and CarPhysics.js
 */
export const rain = uniform(0), soaked = uniform(0)

// Rings of drops on standing water, about -1 to 1. One drop in each square, each at its own time
export const getRings = Fn(([ p ]) =>
{
    const total = float(0).toVar()
    // Nothing of this is worked out in dry weather
    If(rain.greaterThan(0.01), () => { for(const [ size, shift ] of [ [ 1.9, 0 ], [ 2.7, 0.37 ] ])
    {
        const at = p.mul(size).add(shift * 9), cell = at.floor(), luck = fract(cell.dot(vec2(127.1, 311.7)).sin().mul(43758.5453)), luck2 = fract(cell.dot(vec2(269.5, 183.3)).sin().mul(43758.5453))
        const age = fract(time.mul(1.1).add(luck)), far = at.sub(cell).sub(vec2(luck, luck2).mul(0.5).add(0.25)).length(), off = far.sub(age.mul(0.42))
        total.addAssign(off.mul(46).sin().mul(smoothstep(0.09, 0.02, off.abs())).mul(age.oneMinus()))
    } })
    return total.mul(rain)
})

const COUNT = 260, LENGTH = 0.32, WIDE = 0.17, STAYS = 14       // Pieces, metres, metres to each side, seconds

export class WetTracks
{
    constructor()
    {
        this.game = Game.getInstance()
        this.next = 0
        this.last = [ null, null, null, null ]
        this.now = uniform(0)
        this.time = 0
        const geometry = new THREE.BufferGeometry(), index = [], corner = new Float32Array(COUNT * 4)
        const add = (name, size) => { const item = new THREE.BufferAttribute(new Float32Array(COUNT * 4 * size), size); item.setUsage(THREE.DynamicDrawUsage); geometry.setAttribute(name, item); return item }
        this.position = add('position', 3)
        this.born = add('born', 2)
        for(let i = 0; i < COUNT; i++)
        {
            index.push(...[ 0, 1, 2, 2, 1, 3 ].map(k => i * 4 + k))
            corner.set([ - 1, 1, - 1, 1 ], i * 4)
        }
        geometry.setAttribute('corner', new THREE.BufferAttribute(corner, 1))
        geometry.setIndex(index)
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: - 2, polygonOffsetUnits: - 2 }), { fog } = this.game
        material.outputNode = Fn(() =>
        {
            const born = attribute('born', 'vec2'), left = this.now.sub(born.x).div(STAYS).oneMinus().clamp(0, 1), edge = attribute('corner', 'float').abs()
            const tread = positionWorld.xz.mul(vec2(31, 27)).sin()
            return vec4(0.035, 0.028, 0.022, left.mul(born.y).mul(smoothstep(1, 0.7, edge)).mul(mix(float(0.72), float(1), tread.x.mul(tread.y))).mul(0.55).mul(fog.strength.oneMinus()))
        })()
        this.mesh = new THREE.Mesh(geometry, material)
        this.mesh.frustumCulled = false
        this.mesh.renderOrder = 2
        this.mesh.visible = false
        this.game.scene.add(this.mesh)
    }

    // Where wheel "i" stands, the way across it, and how wet the tyre still is
    add(i, point, across, damp)
    {
        const last = this.last[i], away = last ? Math.hypot(point.x - last.x, point.y - last.y, point.z - last.z) : 0
        if(damp < 0.06)
            return void (this.last[i] = null)
        if(last && away < LENGTH)
            return
        const at = { x: point.x, y: point.y + 0.025, z: point.z, ax: across.x * WIDE, ay: across.y * WIDE, az: across.z * WIDE, damp }
        if(last && away < 1.5)
        {
            for(const [ k, end ] of [ last, at ].entries())
                for(const [ n, side ] of [ - 1, 1 ].entries())
                {
                    const to = this.next * 4 + k * 2 + n
                    this.position.array.set([ end.x + end.ax * side, end.y + end.ay * side, end.z + end.az * side ], to * 3)
                    this.born.array.set([ this.time, end.damp ], to * 2)
                }
            for(const item of [ this.position, this.born ])
            {
                item.addUpdateRange(this.next * 4 * item.itemSize, 4 * item.itemSize)
                item.needsUpdate = true
            }
            this.next = (this.next + 1) % COUNT
            this.until = this.time + STAYS
        }
        this.last[i] = at
    }

    update(delta)
    {
        this.time += delta
        this.now.value = this.time
        this.mesh.visible = this.time < (this.until ?? 0)
        // Sent: the ranges of the last frame are not needed again
        for(const item of [ this.position, this.born ])
            item.version === item.userData?.version ? item.clearUpdateRanges() : (item.userData = { version: item.version })
    }
}

// Seconds of rain until all is wet, and until it is dry again
export const soak = (wet, falls, delta) => clamp(wet + (falls > 0.08 ? falls * 0.14 : - 0.02) * delta, 0, 1)
