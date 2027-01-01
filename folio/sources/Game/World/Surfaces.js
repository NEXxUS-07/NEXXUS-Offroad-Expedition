import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, color, Fn, mix, normalWorldGeometry, positionView, positionWorld, smoothstep, texture, varying, vec2, vec3, vertexColor } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { pictures } from './Wild.js'

/**
 * Sheets that lie on the ground: ice, and the firmer lines of data/recovery.js. Their edges are not cut but run out into what lies below.
 * Only the look is made here: what the tyres find is in the data, the same at every quality
 */
const materials = {}

// The sun in a wet or frozen face, and the sky at a flat angle. "bump" -0.5 to 0.5 on both ways of the ground
const getShine = (bump, sharp) =>
{
    const { lighting } = Game.getInstance(), look = cameraPosition.sub(positionWorld).normalize().toVar(), n = varying(normalWorldGeometry).normalize().add(vec3(bump.x, 0, bump.y)).normalize().toVar()
    const facing = look.dot(n).clamp(0, 1), sky = facing.oneMinus().pow(4).mul(0.9).add(0.06)
    const sun = look.add(lighting.directionUniform).normalize().dot(n).clamp(0, 1).pow(sharp)
    return { sky, sun: sun.mul(lighting.intensityUniform), look }
}

// A sheet of five metres, thin at its edge. Red of the colour is how far inside
export const buildIce = () =>
{
    const position = [ 0, 0.05, 0 ], colour = [ 1, 0, 0 ], index = [], around = 32, rings = 5
    for(let r = 1; r <= rings; r++)
        for(let i = 0; i < around; i++)
        {
            const a = i / around * Math.PI * 2, k = r / rings, far = 2.75 * k * (1 + (Math.sin(a * 2 + 1) * 0.1 + Math.sin(a * 3 + 2.2) * 0.09 + Math.sin(a * 7) * 0.035) * k)
            position.push(Math.cos(a) * far, 0.05 - k ** 4 * 0.04, Math.sin(a) * far)
            colour.push(1 - k, 0, 0)
            const next = (i + 1) % around, on = 1 + (r - 1) * around, before = on - around
            r === 1 ? index.push(0, 1 + next, 1 + i) : index.push(before + i, before + next, on + i, on + i, before + next, on + next)
        }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => i % 3 === 1 ? 1 : 0), 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3))
    g.setIndex(index)
    return g
}

// Clear and dark where it is thick, with cracks at two depths, white with frost at the edge
export const getIceMaterial = () => materials.ice ??= (() =>
{
    const { fog, quality } = Game.getInstance(), p = positionWorld.xz, map = pictures.surface, inside = vertexColor().r
    const frost = texture(pictures.detail, p.mul(0.33)).rgb.toVar(), hoar = smoothstep(0.62, 0.2, inside.mul(1.5).add(frost.b.sub(0.5).mul(0.7))).toVar()
    const material = new MeshDefaultMaterial({
        colorNode: Fn(() =>
        {
            const { sky, sun, look } = getShine(texture(pictures.detail, p.mul(0.21)).rg.sub(0.5).mul(0.09), 240)
            const crack = texture(map, p.mul(0.17)).b, deep = quality.isMobile ? crack : texture(map, p.sub(look.xz.div(look.y.max(0.25)).mul(0.14)).mul(0.29).add(0.4)).b
            const result = mix(vec3(0.2, 0.31, 0.37), vec3(0.36, 0.5, 0.56), frost.r).toVar()
            result.addAssign(smoothstep(0.34, 0.1, deep).mul(vec3(0.16, 0.2, 0.22)))
            result.addAssign(smoothstep(0.4, 0.12, crack).mul(vec3(0.42, 0.47, 0.5)))
            result.addAssign(smoothstep(0.78, 0.9, frost.g).mul(0.14))
            result.assign(mix(result, fog.color, sky))
            result.addAssign(sun.mul(1.5))
            return mix(result, vec3(0.8, 0.86, 0.94).mul(texture(map, p.mul(0.47)).g.mul(0.5).add(0.7)), hoar.mul(0.85))
        })(),
        alphaNode: smoothstep(0.02, 0.2, inside.add(frost.g.sub(0.5).mul(0.16))).mul(0.94),
        transparent: true, depthWrite: false, hasWater: false, hasLightBounce: false, alphaTest: 0.02
    })
    material.polygonOffset = true
    material.polygonOffsetFactor = material.polygonOffsetUnits = - 1
    return material
})()

const LINES = {
    // Snow that cars have pressed: two smooth lanes with the bars of the tread, loose snow between and beside them
    snow: ({ near, layer, place, p }) =>
    {
        const lane = place.y.abs().sub(0.72).div(0.36).pow(2).negate().exp().toVar(), bars = place.x.mul(26).add(place.y.abs().mul(9)).sin().mul(0.5).add(0.5)
        const result = vec3(0.72, 0.78, 0.87).mul(layer.g.sub(0.55).mul(1.1).add(0.96)).toVar()
        result.assign(mix(result, vec3(0.52, 0.6, 0.7).mul(bars.mul(0.16).add(near.g.mul(0.24)).add(0.8)), lane.mul(0.8)))
        result.assign(mix(result, vec3(0.3, 0.29, 0.28).mul(near.g.add(0.5)), smoothstep(0.66, 0.8, near.g).mul(lane.mul(0.5).add(0.12))))
        const { sun } = getShine(texture(pictures.detail, p.mul(1.7)).rg.sub(0.5).mul(1.3), 60)
        return result.add(sun.mul(0.35).mul(positionView.z.negate().smoothstep(16, 3)))
    },
    // Powder the wind has laid down in ripples, and two lanes where wheels have dug: darker below, with the crumbs at their edges
    deepsand: ({ near, layer, place }) =>
    {
        const tint = varying(attribute('color', 'vec3')), side = place.y.abs().sub(0.72).toVar(), lane = side.div(0.3).pow(2).negate().exp().mul(near.r.mul(0.5).add(0.65)).toVar()
        const ripple = place.x.mul(9).add(place.y.mul(1.7).sin().mul(1.6)).add(near.g.mul(3.4)).sin().toVar(), result = tint.mul(layer.g.mul(0.5).add(0.72)).toVar()
        result.mulAssign(ripple.mul(0.085).mul(lane.oneMinus()).add(1))
        result.mulAssign(place.x.mul(17).add(near.r.mul(4)).sin().mul(0.1).sub(0.27).mul(lane).add(1))
        return result.mul(side.abs().sub(0.36).div(0.09).pow(2).negate().exp().mul(near.g).mul(0.22).add(1))
    },
    // Mud that never dries: churned to a paste, and the sky in the water of the ruts
    swamp: ({ near, far, layer, place, p }) =>
    {
        const tint = varying(attribute('color', 'vec3')), lane = place.y.abs().sub(0.72).div(0.34).pow(2).negate().exp().toVar(), churn = place.x.mul(12).add(near.g.mul(9)).sin().mul(0.5).add(0.5)
        const result = tint.mul(near.g.mul(0.55).add(layer.g.mul(0.35)).add(0.35)).mul(churn.mul(lane).mul(0.3).add(0.8)).toVar(), pool = smoothstep(0.62, 0.8, lane.mul(0.55).add(far.g.mul(0.5)).sub(near.r.mul(0.16))).toVar()
        const { sky, sun } = getShine(texture(pictures.detail, p.mul(1.3)).rg.sub(0.5).mul(pool.oneMinus().mul(1.1).add(0.12)), 90)
        result.assign(mix(result, vec3(0.1, 0.085, 0.06), pool.mul(0.75)))
        return result.add(vec3(0.62, 0.7, 0.72).mul(sky).mul(pool.mul(0.5).add(0.09))).add(sun.mul(pool.mul(0.6).add(0.22)))
    },
    // Clay the rain has washed over the road: smooth, with the water that runs down in it, and pressed flat where wheels go
    mud: ({ near, far, layer, place, p }) =>
    {
        const tint = varying(attribute('color', 'vec3')), lane = place.y.abs().sub(0.72).div(0.34).pow(2).negate().exp().toVar()
        const result = tint.mul(near.g.mul(0.4).add(layer.g.mul(0.35)).add(0.55)).mul(lane.mul(- 0.22).add(1)).toVar(), wet = smoothstep(0.45, 0.75, far.g.mul(0.6).add(near.b.oneMinus().mul(0.45))).toVar()
        const { sky, sun } = getShine(texture(pictures.detail, p.mul(vec2(0.5, 1.6))).rg.sub(0.5).mul(wet.oneMinus().mul(0.8).add(0.1)), 70)
        result.assign(mix(result, result.mul(0.68), wet))
        return result.add(vec3(0.66, 0.68, 0.64).mul(sky).mul(wet.mul(0.34).add(0.07))).add(sun.mul(wet.mul(0.4).add(0.16)))
    },
    // Crushed stone, rolled into the earth: lighter where nobody drives, the ground comes through at the edges
    gravel: ({ near, layer, place, p }) =>
    {
        const tint = varying(attribute('color', 'vec3')), fine = texture(pictures.detail, p.mul(1.1)).rgb, stones = smoothstep(0.38, 0.72, fine.g.mul(0.65).add(fine.r.mul(0.35))), lane = place.y.abs().sub(0.72).div(0.34).pow(2).negate().exp()
        const result = tint.mul(stones.mul(0.62).add(0.5)).mul(layer.g.mul(0.4).add(0.75)).toVar()
        result.assign(mix(result, vec3(0.2, 0.14, 0.09), smoothstep(0.55, 0.75, near.g).mul(0.45)))
        return result.mul(lane.mul(- 0.16).add(1))
    },
    // The floor of an old pool: plates of clay, with sand blown over them
    sand: ({ near, far, layer }) =>
    {
        const result = mix(color('#a97443'), color('#dcb27c'), near.g.mul(0.5).add(far.r.mul(0.45))).mul(layer.b.mul(1.3).add(0.3)).toVar()
        return mix(result, color('#dcae74').mul(near.g.mul(0.5).add(0.7)), smoothstep(0.42, 0.7, far.g.mul(0.7).add(near.g.mul(0.35))).mul(0.85))
    },
    // Wet sandstone: the same beds and cracks as around it, darker, with water in the hollows
    slickrock: ({ near, far, p, sandstone }) =>
    {
        const { fog } = Game.getInstance(), result = sandstone({ p, side: varying(normalWorldGeometry).normalize(), near, far }).mul(vec3(0.6, 0.54, 0.52)).toVar()
        const pool = smoothstep(0.5, 0.62, far.g.mul(0.7).add(near.b.oneMinus().mul(0.4))).toVar(), { sky, sun } = getShine(near.rg.sub(0.5).mul(pool.oneMinus().mul(0.5).add(0.03)), 90)
        result.assign(mix(result, result.mul(0.5), pool))
        result.assign(mix(result, fog.color.mul(0.95), sky.mul(pool.mul(0.75).add(0.16))))
        return result.add(sun.mul(pool.mul(0.6).add(0.14)))
    }
}

// "place" on the corners: metres along, metres across, and 1 inside to 0 at the edge
// "sandstone" of redrocks.js is handed in: the props of that land need this file
export const getLineMaterial = (kind, sandstone) => kind === 'ice' ? getIceMaterial() : materials[kind] ??= (() =>
{
    const p = positionWorld.xz, place = varying(attribute('place', 'vec3')), near = texture(pictures.detail, p.mul(0.27)).rgb.toVar(), far = texture(pictures.detail, p.mul(0.041).add(0.2)).rgb.toVar(), layer = texture(pictures.surface, p.mul(0.36)).rgb.toVar()
    const material = new MeshDefaultMaterial({
        colorNode: Fn(() => LINES[kind]({ p, place, near, far, layer, sandstone }))(),
        alphaNode: smoothstep(0.05, 0.75, place.z.add(near.g.sub(0.5).mul(0.55)).add(far.r.sub(0.5).mul(0.3))),
        transparent: true, depthWrite: false, hasWater: false, hasLightBounce: false, alphaTest: 0.02
    })
    material.polygonOffset = true
    material.polygonOffsetFactor = material.polygonOffsetUnits = - 1
    return material
})()
