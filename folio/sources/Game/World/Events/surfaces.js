import { cameraPosition, Fn, normalWorldGeometry, positionWorld, smoothstep, texture, varying, vec3, vertexColor } from 'three/tsl'
import { Game } from '../../Game.js'
import { MeshDefaultMaterial } from '../../Materials/MeshDefaultMaterial.js'
import { pictures } from '../Wild.js'

let black = null

// A skin of ice nobody sees from above: the ground is only darker. Against the light and at a flat angle it shines, and that gives it away
export const getBlackIce = () => black ??= (() =>
{
    const { fog, lighting } = Game.getInstance(), p = positionWorld.xz, inside = vertexColor().r, frost = texture(pictures.detail, p.mul(0.33)).rgb.toVar()
    const shine = Fn(() =>
    {
        const look = cameraPosition.sub(positionWorld).normalize(), bump = texture(pictures.detail, p.mul(0.21)).rg.sub(0.5).mul(0.05), n = varying(normalWorldGeometry).normalize().add(vec3(bump.x, 0, bump.y)).normalize().toVar()
        const sky = look.dot(n).clamp(0, 1).oneMinus().pow(3).mul(0.85).add(0.05), sun = look.add(lighting.directionUniform).normalize().dot(n).clamp(0, 1).pow(180).mul(lighting.intensityUniform)
        return vec3(0.055, 0.07, 0.09).add(fog.color.mul(sky)).add(sun.mul(1.4)).add(smoothstep(0.8, 0.92, frost.g).mul(0.1))
    })
    const material = new MeshDefaultMaterial({
        colorNode: shine(), alphaNode: smoothstep(0.02, 0.45, inside.add(frost.g.sub(0.5).mul(0.3))).mul(0.8),
        transparent: true, depthWrite: false, hasWater: false, hasLightBounce: false, alphaTest: 0.02
    })
    material.polygonOffset = true
    material.polygonOffsetFactor = material.polygonOffsetUnits = - 1
    return material
})()
