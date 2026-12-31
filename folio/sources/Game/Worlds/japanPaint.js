import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, float, Fn, frontFacing, If, mix, normalWorld, positionWorld, screenCoordinate, smoothstep, texture, time, uniform, varying, vec2, vec3, vec4 } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { AIR, FAR } from '../../data/japanAir.js'

/**
 * Japan as if it were painted: one ramp of light for everything that grows, lies or was built there, and the painted sky and mountains
 * behind it. The cars keep the light of the rest of the game. The pictures are made by scripts/japansky.py
 */
const picture = (file) => Object.assign(new THREE.Texture(), { flipY: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping, userData: { file } })
export const views = { far: Object.assign(picture('far'), { colorSpace: THREE.SRGBColorSpace }), clouds: picture('clouds') }

export const dim = uniform(0), cover = uniform(0), high = uniform(0)        // How dark it is, how much the sky is covered, and how far above the clouds one is
export const haze = uniform(0)      // The mist of the way, see data/weather.js
export const tone = uniform(new THREE.Color(1, 1, 1)), flash = uniform(0)     // What night and rain leave of the painted colours

// How much the lamps matter: at night all of it, in a storm half
export const shining = dim.max(cover.mul(0.55))

// The haze between the hills. A covered sky takes its light from it
export const getMist = () => vec3(Game.getInstance().fog.color).mul(mix(vec3(1), vec3(0.5, 0.58, 0.7), cover.mul(dim.oneMinus())))

// The moon stands still, high on one side. Its light is blue and faint, and a covered sky takes half of it
export const MOON = new THREE.Vector3(0.5, 0.6, - 0.62).normalize()
const moonlight = dim.mul(cover.mul(0.5).oneMinus())

const hex = (value) => vec3(...new THREE.Color(value).toArray())

// Both pictures go around half of the horizon, so that where the angle starts anew nothing jumps
const around = (way) => way.x.atan(way.z).div(Math.PI)
const upTo = (way) => way.y.clamp(- 1, 1).asin().mul(180 / Math.PI)

const getClouds = (at, up, isBank) =>
{
    const v = up.div(FAR.cloudTop).oneMinus()
    return texture(views.clouds, vec2(at, v.clamp(0.002, 0.998))).rgb.mul(isBank ? smoothstep(0, 0.02, v) : 1)
}

/**
 * The sky in a direction, with the mountains when "hasLand". The puddles show the same one
 */
export const getSky = (way, { isSmall = false, hasLand = true } = {}) =>
{
    const { lighting } = Game.getInstance(), up = upTo(way).toVar(), at = around(way).toVar(), sun = way.dot(lighting.directionUniform).clamp(0, 1).toVar()
    const result = mix(hex(AIR.low), hex(AIR.middle), smoothstep(- 2, 11, up)).toVar()
    result.assign(mix(result, hex(AIR.top), smoothstep(8, 40, up)))
    result.addAssign(vec3(1, 0.86, 0.5).mul(sun.pow(9).mul(0.16).add(sun.pow(90).mul(0.5))))
    // A bank of heaps that stands along the horizon and hardly moves, and smaller ones that pass over it
    const drift = time.mul(0.00042), open = float(1).toVar()
    const paint = (cloud, much) =>
    {
        const light = smoothstep(- 0.3, 0.72, cloud.r).toVar(), body = mix(hex(AIR.cloudShade), hex(AIR.cloudLight), light)
        result.assign(mix(result, body.add(vec3(1, 0.9, 0.7).mul(sun.pow(6)).mul(light).mul(0.12)), cloud.g.mul(much)))
        open.mulAssign(cloud.g.mul(much).mul(0.92).oneMinus())
    }
    if(!isSmall)
        result.assign(mix(result, hex(AIR.cloudLight), getClouds(at.add(0.37).sub(drift.mul(1.7)), up.mul(0.62)).b.mul(smoothstep(12, 30, up)).mul(0.16)))
    // Half as wide and high as they are painted, so that there is blue over every one of them
    paint(getClouds(at.mul(2).sub(drift), up.div(0.56), true).toVar(), smoothstep(- 1, 1, up).mul(smoothstep(FAR.cloudTop * 0.56, FAR.cloudTop * 0.56 - 3, up)))
    if(hasLand)
    {
        const land = texture(views.far, vec2(at.add(0.13), up.sub(FAR.low).div(FAR.high - FAR.low).oneMinus().clamp(0.001, 0.999))).toVar()
        // Above the clouds: only what is high looks out of them
        result.assign(mix(result, land.rgb, land.a.mul(smoothstep(high.mul(4).sub(1.5), high.mul(4.5).add(0.5), up).max(high.oneMinus()))))
        open.mulAssign(land.a.oneMinus())
        // Their feet stand in the haze that lies over the valleys
        result.assign(mix(result, hex(AIR.low).mul(vec3(0.84, 0.93, 1)), smoothstep(8, - 0.5, up.add(at.mul(18.85).sin().mul(0.7)).add(at.mul(50.27).sin().mul(0.4))).mul(0.8).mul(high.oneMinus())))
        If(high.greaterThan(0.01).and(up.lessThan(7)), () =>
        {
            // A sea of clouds below: rows of the same heaps, each closer one larger and lower, with haze between them
            const line = up.add(at.mul(43.98).sin().mul(0.4)).add(at.mul(100.5).sin().mul(0.25)).toVar(), sea = mix(hex(AIR.cloudShade), hex(AIR.cloudLight), 0.62).toVar()
            for(const [ i, [ from, size, often ] ] of [ [ 2.6, 1.9, 3 ], [ 1.2, 2.5, 2 ], [ - 0.8, 3.4, 2 ], [ - 3.6, 5, 1 ], [ - 7.5, 6.5, 1 ], [ - 13, 9, 1 ] ].entries())
            {
                const row = texture(views.clouds, vec2(at.mul(often).sub(drift.mul(3 + i)).add(i * 0.37), line.sub(from).div(size).oneMinus().mul(0.115).add(0.855).clamp(0.86, 0.965))).rg
                sea.assign(mix(sea, mix(hex(AIR.cloudShade), hex(AIR.cloudLight), smoothstep(- 0.35, 0.7, row.r)), smoothstep(size, size * 0.7, line.sub(from)).mul(row.g).mul(smoothstep(size * 0.08, size * 0.42, line.sub(from)))))
            }
            result.assign(mix(result, sea, smoothstep(4.6, 2.6, line).mul(high).mul(0.97)))
        })
    }
    // Rain and night: less light and less colour, but the shapes stay
    const grey = result.dot(vec3(0.3, 0.55, 0.15))
    result.assign(mix(result, vec3(grey), cover.mul(0.62).add(dim.mul(0.3)).min(0.85)).mul(vec3(tone)))
    const moon = way.dot(vec3(MOON)).clamp(0, 1).toVar()
    result.addAssign(vec3(0.78, 0.87, 1).mul(smoothstep(0.99955, 0.9997, moon).mul(0.8).add(moon.pow(180).mul(0.09))).mul(open).mul(moonlight))
    result.addAssign(vec3(0.5, 0.58, 0.75).mul(flash))
    // Thick mist takes the mountains first
    return mix(result, getMist(), smoothstep(34, 0, up).mul(haze))
}

// Three soft steps, as with a broad brush. 0 in the deepest shade, 1 in full sun
export const ramp = (t) => smoothstep(0.24, 0.36, t).mul(0.3).add(smoothstep(0.46, 0.58, t).mul(0.34)).add(smoothstep(0.68, 0.84, t).mul(0.36))

// A plant close by and the plain one for far away change over within a few metres, point by point, so that nothing jumps. "home" is [ x, z, metres ] of
// each plant, the metres below zero for the plain one and 0 for one without another
export const FADE = 1.6
const isOther = () =>
{
    const home = attribute('home', 'vec3'), away = varying(home.xy.sub(cameraPosition.xz).length()), kind = varying(home.z), far = away.sub(kind.abs()).div(FADE * 2).add(0.5)
    const grain = screenCoordinate.xy.dot(vec2(0.06711056, 0.00583715)).fract().mul(52.9829189).fract()
    return kind.greaterThan(0.5).and(far.greaterThan(grain)).or(kind.lessThan(- 0.5).and(far.lessThanEqual(grain)))
}

// The same picture and shape as another material of the game has, in the light of this one
export const repaint = (material, change = {}) => new PaintMaterial({ colorNode: material._colorNode, normalNode: material._normalNode, side: material.side, ...change })

/**
 * The material of everything painted. "light": how the sun meets it, - 1 to 1, the normal if there is none. "warm" and "cool": what sun and
 * shade do to its colour, "deep": how dark the deepest shade is, "glow": what shines by itself
 */
export class PaintMaterial extends THREE.MeshLambertNodeMaterial
{
    constructor({ colorNode, normalNode = normalWorld, lightNode = null, alphaNode = null, shadeNode = null, glowNode = null, positionNode = null, maskShadowNode = null, cloudNode = null, alphaTest = 0.1, side = THREE.FrontSide, isTurned = false, warm = [ 1.08, 1.03, 0.86 ], cool = [ 0.74, 0.98, 1.1 ], deep = 0.72, hasShadows = true, hasFog = true, hasLevels = false } = {})
    {
        super()
        const { lighting, fog } = this.game = Game.getInstance()
        this.side = side
        this.shadowSide = side === THREE.DoubleSide ? THREE.DoubleSide : THREE.FrontSide
        this.normalNode = normalNode
        this.alphaTest = alphaTest
        positionNode && (this.positionNode = positionNode)
        maskShadowNode && (this.maskShadowNode = maskShadowNode)
        // As in MeshDefaultMaterial: the shadow is caught, and used by the ramp below
        const shadow = float(1).toVar()
        if(hasShadows)
            this.receivedShadowNode = Fn(([ seen ]) => { shadow.mulAssign(seen.r); return float(1) })
        this.outputNode = Fn(() =>
        {
            alphaNode && alphaNode.lessThan(alphaTest).discard()
            hasLevels && isOther().discard()
            const base = vec3(colorNode).toVar(), n = vec3(normalNode).toVar()
            if(isTurned && side === THREE.DoubleSide)
                If(frontFacing.not(), () => { n.mulAssign(- 1) })
            const t = (lightNode ?? n.dot(lighting.directionUniform)).mul(0.5).add(0.5).toVar()
            shadeNode && t.subAssign(shadeNode)
            cloudNode && shadow.mulAssign(float(cloudNode).clamp(0, 1).oneMinus())
            const lit = ramp(t).mul(shadow).toVar(), below = smoothstep(0.1, 0.5, t).mul(1 - deep).add(deep)
            const result = mix(base.mul(vec3(...cool)).mul(vec3(lighting.shadowColor)).mul(below), base.mul(vec3(...warm)).mul(vec3(lighting.colorUniform)).mul(lighting.intensityUniform), lit).toVar()
            result.addAssign(base.mul(vec3(0.4, 0.58, 0.96)).mul(ramp(n.dot(vec3(MOON)).mul(0.5).add(0.5)).mul(0.26).add(0.07)).mul(moonlight))
            result.addAssign(base.mul(lighting.beamNode))
            glowNode && result.addAssign(glowNode)
            hasFog && result.assign(fog.strength.mix(result, getMist()))
            result.assign(MeshDefaultMaterial.revealDiscardNodeBuilder(this.game, result))
            return vec4(result, 1)
        })()
    }
}
