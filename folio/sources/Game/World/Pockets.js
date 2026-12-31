import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, float, Fn, positionWorld, smoothstep, texture, time, uniform, varying, vec3, vec4 } from 'three/tsl'
import { Game } from '../Game.js'
import { POCKETS } from '../../data/cues.js'
import { getDensity } from './cue-math.js'
import { lerp } from '../utilities/maths.js'

/**
 * Places on each trail where one sees little: cloud on the mountain, mist of the rivers, sand in the wind, haze in the canyon. How far one sees is
 * the same for everybody and at every quality (Fog.js). The sheets of mist that drift through it are only a look: one mesh, fewer on a phone
 */
export class Pockets
{
    constructor(trail)
    {
        this.game = Game.getInstance()
        this.trail = trail
        this.amount = 0
        this.count = this.game.quality.isMobile ? 12 : 30
        this.a = new THREE.Color()
        this.b = new THREE.Color()
    }

    build()
    {
        const { count } = this, { fog, noises } = this.game, centre = this.centre = new THREE.BufferAttribute(new Float32Array(count * 16), 4), corner = new Float32Array(count * 8), index = []
        for(let i = 0; i < count; i++)
        {
            corner.set([ - 1, - 1, 1, - 1, - 1, 1, 1, 1 ], i * 8)
            index.push(...[ 0, 1, 2, 2, 1, 3 ].map(k => i * 4 + k))
        }
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 12), 3))
        geometry.setAttribute('centre', centre)
        geometry.setAttribute('corner', new THREE.BufferAttribute(corner, 2))
        geometry.setIndex(index)
        this.right = uniform(new THREE.Vector3(1, 0, 0))
        this.wind = uniform(1)
        this.dense = uniform(0)
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), middle = attribute('centre', 'vec4'), edge = attribute('corner', 'vec2')
        const sway = time.mul(this.wind).mul(0.13).add(middle.w)
        material.positionNode = vec3(middle.x.add(sway.sin().mul(4.5)), middle.y.add(sway.mul(1.7).sin().mul(0.25)), middle.z.add(sway.mul(0.8).cos().mul(4.5))).add(this.right.mul(edge.x).mul(5.4)).add(vec3(0, 1, 0).mul(edge.y).mul(1.75))
        const at = varying(edge), luck = varying(middle.w)
        material.outputNode = Fn(() =>
        {
            const smoke = texture(noises.perlin, at.mul(0.17).add(luck.mul(0.37)).add(time.mul(this.wind).mul(0.012))).r.add(texture(noises.perlin, at.mul(0.41).sub(time.mul(this.wind).mul(0.02)).add(luck)).r.mul(0.5))
            const soft = smoothstep(1, 0.15, at.length()), near = smoothstep(4, 12, cameraPosition.sub(positionWorld).length())
            return vec4(fog.color.mul(1.04), float(smoothstep(0.42, 0.95, smoke)).mul(soft).mul(near).mul(this.dense).mul(0.55))
        })()
        this.mesh = new THREE.Mesh(geometry, material)
        this.mesh.frustumCulled = false
        this.mesh.renderOrder = 4
        this.game.scene.add(this.mesh)
    }

    // The mist of this map, before it is needed
    prepare()
    {
        if(!POCKETS[this.trail.map.name])
            return null
        this.mesh ?? this.build()
        this.mesh.visible = false
        return this.mesh
    }

    // Along the whole place, on both sides, on the ground
    lay([ from, to ])
    {
        const { trail, count, centre, game: { terrain } } = this
        for(let i = 0; i < count; i++)
        {
            const k = (i + 0.5) / count, { x, z, y } = trail.getPlace(lerp(from - 8, to + 8, k), (i % 2 ? 1 : - 1) * (3.5 + (i * 0.618 % 1) * 9)), high = Math.max(terrain.getHeight(x, z), y - 3) + 1.3
            for(let c = 0; c < 4; c++)
                centre.array.set([ x, high, z, i * 1.71 ], (i * 4 + c) * 4)
        }
        centre.needsUpdate = true
    }

    update()
    {
        const { trail, game } = this, pocket = this.pocket = trail.isHere && trail.aside < 60 ? POCKETS[trail.map.name] : null
        // Clock and dice of the run are the same for all who drive together
        this.amount = pocket ? getDensity(pocket.places, trail.metres, trail.run?.time ?? 0, trail.run?.seed ?? 0) : 0
        const place = pocket?.places.find(([ from, to ]) => trail.metres > from - 45 && trail.metres < to + 45) ?? null
        if(place)
        {
            this.mesh ?? this.build()
            place !== this.place && this.lay(place)
            this.wind.value = pocket.wind
            this.dense.value = 0.35 + this.amount * 0.65
            this.right.value.setFromMatrixColumn(game.view.camera.matrixWorld, 0)
        }
        if(this.mesh)
            this.mesh.visible = !!place
        this.place = place
    }

    // The last word in Fog.js, after the land. With the lamps on, what is near in front of the car shows through it
    applyFog({ colorA, colorB, near, far, clear, lampAt, lampWay })
    {
        const { amount, pocket, game: { lighting, view: { chase, optimalArea } }, trail } = this
        clear.value = 0
        if(!pocket || amount < 0.003)
            return
        const light = amount * 0.8 * (1 - trail.dark * 0.92), base = lerp(optimalArea.nearDistance, 0, chase.amount), { kit } = trail, isHigh = kit.lights > 1
        colorA.value.lerp(this.a.set(pocket.colours[0]), light)
        colorB.value.lerp(this.b.set(pocket.colours[1]), light)
        near.value = lerp(near.value, Math.min(near.value, base + 1.5), amount)
        far.value = lerp(far.value, Math.min(far.value, base + pocket.far), amount)
        // High beams come back from the drops
        const lamps = Math.min(1, kit.power ?? 0)
        clear.value = lamps * amount * (isHigh ? 0.5 : 0.72)
        lampAt.value.copy(lighting.lampPosition.value)
        lampWay.value.copy(lighting.lampDirection.value)
        if(isHigh)
            for(const { value } of [ colorA, colorB ])
                value.lerp(this.a.set('#fff3dc'), lamps * amount * (0.06 + trail.dark * 0.05))
    }
}
