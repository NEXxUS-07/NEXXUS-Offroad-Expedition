import * as THREE from 'three/webgpu'
import { atan, attribute, cameraPosition, color, float, Fn, max, mix, mod, rotateUV, select, texture, uniform, varying, vec2, vec3, vertexIndex } from 'three/tsl'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { getBend } from '../World/Bend.js'
import { GRASS } from '../World/Wild.js'

const STRIDE = 4            // Metres between two looks at whether any can grow

/**
 * Grass around the rider in the Amazon and the Safari, the same blades as on the island (World/Grass.js).
 * "land" has in each corner of the ground: height, metres to the river, how steep. "trail" the metres to the trail / 8
 */
export class JungleGrass
{
    constructor(world, { land, trail, rows, half, step, from = 0, colours = GRASS, size = 0.95, dense = [ 0.2, 0.42 ], shore = [ 5.5, 8 ], tint = 1.05 })
    {
        const { game } = world, { grass } = game.world
        this.game = game
        this.grass = grass
        const { noises, wind } = game, { center, sizeUniform, bladeWidth } = grass
        const origin = uniform(new THREE.Vector2(world.origin.x, world.origin.z)), level = world.origin.y

        const corner = vertexIndex.toFloat().mod(3)
        const tip = select(corner.lessThan(0.5), float(1), float(0))
        const across = select(corner.lessThan(0.5), float(0), select(corner.lessThan(1.5), float(1), float(- 1)))
        const half2 = sizeUniform.mul(0.5)
        const loop = mod(attribute('position', 'vec2').sub(center).add(half2), sizeUniform).sub(half2)
        const place = loop.add(center).toVar()
        const local = origin.sub(place)
        const data = texture(land, local.add(half).div(step).add(0.5).div(rows)).level(0).toVar()
        const away = texture(trail, local.add(half).div(half * 2)).level(0).r.mul(8)
        const cloud = texture(noises.perlin, place.mul(0.032)).level(0).r.toVar()
        const patch = varying(cloud).clamp(0, 1), high = varying(tip).clamp(0, 1)
        const random = attribute('heightRandomness', 'float')
        // Not on the trail, in the river, on a wall, nor where the leaves lie
        // Nor right at the eye: in the seat it would come through the floor of the car, and a blade that touches the lens is one bright flash
        const clearOf = vec3(place.x, data.x.add(level), place.y).distance(cameraPosition).smoothstep(1.4, 2.4)
        const grows = clearOf.mul(away.add(random.sub(0.5).mul(1.4)).smoothstep(2.7, 4.6).mul(data.y.smoothstep(...shore)).mul(data.z.smoothstep(1.3, 0.8)).mul(cloud.smoothstep(...dense)).mul(data.x.smoothstep(3.9, 5.4)).mul(from ? place.sub(origin).length().smoothstep(from, from + 16) : data.w.smoothstep(0.35, 0.75)).toVar())

        const material = this.material = new MeshDefaultMaterial({
            colorNode: mix(color(colours[0]), color(colours[1]), patch.smoothstep(0.35, 0.65).mul(0.8).add(varying(random).clamp(0, 1).mul(0.3))).mul(varying(random.mul(17).fract()).clamp(0, 1).mul(0.45).add(0.78)).mul(high.mul(tint * 0.92).add(0.26)),
            normalNode: vec3(0, 1, 0), hasWater: false, hasLightBounce: false,
            shadowNode: max(high.oneMinus().mul(0.55), varying(wind.cloudNode(place)))
        })
        material.positionNode = Fn(() =>
        {
            const height = random.mul(0.75).add(0.25).mul(cloud.mul(1.5).add(0.15)).mul(grows).mul(size)
            const angle = atan(place.y.sub(cameraPosition.z), place.x.sub(cameraPosition.x)).add(- Math.PI * 0.5)
            const flat = rotateUV(vec2(across.mul(bladeWidth).mul(grows).mul(random.mul(0.22).add(0.26)), 0).add(place), angle, place).toVar()
            const lean = vec2(random.mul(47).sin(), random.mul(91).cos()).mul(random.mul(43).fract().mul(0.55).add(0.18)).add(wind.offsetNode(place).mul(1.6)).mul(tip).mul(height).toVar()
            // Where a car went it lies, see World/Bend.js
            const bent = getBend(place).toVar(), fold = bent.xy.add(bent.zw.mul(0.45)).toVar(), up = fold.length().min(1).mul(0.76).oneMinus()
            lean.addAssign(fold.mul(tip).mul(height))
            return vec3(flat.x.add(lean.x), data.x.add(level).add(height.mul(tip).mul(up)).sub(0.04).add(grows.lessThan(0.05).select(- 60, 0)), flat.y.add(lean.y))
        })()
        this.mesh = new THREE.Mesh(grass.geometry, material)
        this.mesh.frustumCulled = false
        this.mesh.receiveShadow = true
        this.mesh.visible = false
        game.scene.add(this.mesh)
        this.field = { land: land.image.data, rows, half, step, origin: world.origin, shore: shore[0], isRound: !!from }
    }

    // Whether a blade can stand anywhere around this place: the rule of the shader above, without its clouds and its trail. In the dunes of the
    // Safari none does, and all of them would be worked out for nothing
    canGrow(x, z)
    {
        const { land, rows, half, step, origin, shore, isRound } = this.field, { fromHalfFloat: read } = THREE.DataUtils, reach = Math.ceil((this.grass.size / 2 + STRIDE) / step)
        const a = Math.round((origin.x - x + half) / step), b = Math.round((origin.z - z + half) / step)
        for(let j = Math.max(0, b - reach); j <= Math.min(rows - 1, b + reach); j++)
            for(let i = Math.max(0, a - reach); i <= Math.min(rows - 1, a + reach); i++)
            {
                const k = (j * rows + i) * 4
                if(read(land[k]) > 3.9 && read(land[k + 1]) > shore && read(land[k + 2]) < 1.3 && (isRound || read(land[k + 3]) > 0.35))
                    return true
            }
        return false
    }

    show(isShown)
    {
        if(isShown)
        {
            const { x, y: z } = this.grass.center.value, { place } = this
            if(!place || Math.abs(place.x - x) > STRIDE || Math.abs(place.z - z) > STRIDE || place.size !== this.grass.size)
                this.place = { x, z, size: this.grass.size, isGreen: this.canGrow(x, z) }
        }
        this.mesh.visible = isShown && this.place.isGreen
        this.mesh.geometry = this.grass.geometry      // Another one after the window changed
    }
}
