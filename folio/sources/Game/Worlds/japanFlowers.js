import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, float, Fn, mix, mod, positionView, texture, uniform, uv, varying, vec2, vec3 } from 'three/tsl'
import { getBend } from '../World/Bend.js'
import { sheets } from './japanLook.js'
import { PaintMaterial, shining } from './japanPaint.js'

/**
 * Daisies, cosmos and long grass along the edges of the road, and all over the meadows of the summit. One mesh that goes with the eye: the
 * graphics card puts each tuft on the ground by itself, as JungleGrass.js does with the blades. They stop nobody and lie down under a tyre
 */
const SIZE = 66

export class Flowers
{
    constructor(land, { height, trail, shade, rows, half, step })
    {
        const { game } = land, { isMobile } = game.quality, count = isMobile ? 3000 : 9500, position = new Float32Array(count * 12), chance = new Float32Array(count * 16), at = new Float32Array(count * 8), index = new Uint32Array(count * 6), across = Math.sqrt(count)
        for(let i = 0; i < count; i++)
        {
            const x = (i % Math.ceil(across) + Math.random()) / Math.ceil(across) * SIZE, z = (Math.floor(i / Math.ceil(across)) + Math.random()) / Math.ceil(across) * SIZE, own = [ Math.random(), Math.random(), Math.random(), Math.random() ]
            for(let k = 0; k < 4; k++)
            {
                position.set([ x, 0, z ], (i * 4 + k) * 3)
                chance.set(own, (i * 4 + k) * 4)
                at.set([ k === 1 || k === 2 ? 1 : 0, k > 1 ? 1 : 0 ], (i * 4 + k) * 2)
            }
            index.set([ 0, 1, 2, 0, 2, 3 ].map(k => i * 4 + k), i * 6)
        }
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
        geometry.setAttribute('chance', new THREE.BufferAttribute(chance, 4))
        geometry.setAttribute('uv', new THREE.BufferAttribute(at, 2))
        geometry.setIndex(new THREE.BufferAttribute(index, 1))

        const { wind, noises, lighting } = game, middle = this.middle = uniform(new THREE.Vector2()), origin = uniform(new THREE.Vector2(land.origin.x, land.origin.z)), own = attribute('chance', 'vec4'), tip = uv().y
        const seat = attribute('position', 'vec3').xz, place = mod(seat.sub(middle).add(SIZE / 2), SIZE).sub(SIZE / 2).add(middle), local = origin.sub(place)
        const data = texture(height, local.add(half).div(step).add(0.5).div(rows)).level(0), away = texture(trail, local.add(half).div(half * 2)).level(0).r.mul(8)
        const dark = varying(texture(shade, local.add(half).div(step).add(0.5).div(rows)).level(0).r), lamp = varying(texture(shade, local.add(half).div(step).add(0.5).div(rows)).level(0).g)
        const patch = texture(noises.perlin, place.mul(0.021)).level(0).r, other = texture(noises.perlin, place.mul(0.047).add(0.4)).level(0).r
        // Which of the four: in bunches of one kind, with grass between them
        const cell = varying(own.x.add(data.z.smoothstep(0.25, 0.4).mul(0.6)).lessThan(patch.smoothstep(0.35, 0.6).mul(0.4).add(0.26).mul(dark.oneMinus())).select(other.greaterThan(0.5).select(own.y.lessThan(0.82).select(float(0), float(3)), own.y.lessThan(0.86).select(float(1), float(0))), float(2)))
        const meadow = data.x.smoothstep(80, 87).mul(0.75), edge = away.smoothstep(3.1, 3.7).mul(away.smoothstep(8.4, 4.6).max(meadow).max(patch.smoothstep(0.55, 0.75).mul(0.35)).max(data.z.smoothstep(0.22, 0.45).mul(0.55)))
        const eye = vec3(place.x, data.x.add(land.origin.y), place.y).distance(cameraPosition)
        const grows = edge.greaterThan(own.z).select(float(1), float(0)).mul(dark.smoothstep(0.995, 0.97)).mul(data.y.smoothstep(0.9, 1.8)).mul(data.z.smoothstep(1.7, 1.1)).mul(data.w.smoothstep(0.3, 0.6)).mul(eye.smoothstep(2, 3.6)).mul(place.sub(middle).length().smoothstep(SIZE / 2, SIZE / 2 - 8))
        const picture = texture(sheets.flowers, uv().mul(vec2(0.5, - 0.5)).add(vec2(cell.add(0.01).mod(2).floor().mul(0.5), cell.add(0.01).div(2).floor().mul(0.5).add(0.5))))
        const material = new PaintMaterial({
            colorNode: picture.rgb.mul(mix(0.82, 1.1, varying(own.w))),
            // The lower part is in the shade of its neighbours
            lightNode: lighting.directionUniform.y.mul(0.5).add(tip.mul(0.9)).sub(0.25).sub(dark.mul(0.7)),
            alphaNode: picture.a.sub(positionView.z.negate().smoothstep(30, 70).mul(- 0.1).add(0.38)),
            positionNode: Fn(() =>
            {
                const size = own.w.mul(0.5).add(0.72).add(data.z.smoothstep(0.22, 0.45).mul(0.35)).mul(grows).toVar(), look = place.sub(cameraPosition.xz).normalize().toVar(), side = vec2(look.y.negate(), look.x)
                const bent = getBend(place).toVar(), fold = bent.xy.add(bent.zw.mul(0.6)).toVar(), up = fold.length().min(1).mul(0.78).oneMinus()
                const flat = place.add(side.mul(uv().x.sub(0.5)).mul(size).mul(own.y.greaterThan(0.5).select(1.15, - 1.15))).add(look.mul(tip).mul(0.12)).add(wind.offsetNode(place).mul(1.1).add(fold.mul(0.9)).mul(tip).mul(size))
                return vec3(flat.x, data.x.add(land.origin.y).add(tip.mul(size).mul(up)).sub(0.05).add(grows.lessThan(0.08).select(float(- 60), float(0))), flat.y)
            })(),
            glowNode: picture.rgb.mul(vec3(2.4, 1.4, 0.56)).mul(lamp).mul(shining).mul(0.85),
            cloudNode: wind.cloudNode(place), side: THREE.DoubleSide, warm: [ 1.12, 1.1, 0.95 ], cool: [ 0.8, 1, 1.12 ]
        })
        const mesh = this.mesh = new THREE.Mesh(geometry, material)
        mesh.name = 'flowers'
        mesh.frustumCulled = mesh.visible = false
        mesh.receiveShadow = true
        game.scene.add(mesh)
    }

    // Around what the camera looks at
    update({ x, z }) { this.middle.value.set(x, z) }
}
