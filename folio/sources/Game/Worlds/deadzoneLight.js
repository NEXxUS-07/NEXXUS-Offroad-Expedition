import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, cameraWorldMatrix, color, float, Fn, If, mix, normalWorldGeometry, normalize, positionGeometry, positionWorld, property, reflect, smoothstep, texture, time, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { Game } from '../Game.js'
import { getRings } from '../World/Wet.js'
import { loadPicture } from '../utilities/picture.js'
import { sendPicture } from '../World/Wild.js'
import { DEADZONE } from '../../data/lands.js'

/**
 * The light of the Dead Zone at little cost: no lamp has a shadow or a light of the engine. What the lamps throw on the ground is worked out
 * once for its corners (Land.js), what one sees of them in the wet road is a few numbers for the nearest ones, and each lamp far away is a glow
 */

// Lamp of a part: metres across, up and to the front, how far it shines, how strong it is
export const LIGHTS = {
    lamp: [ 0, 4.4, 0.2, 17, 1 ], streetlamp: [ 0, 6.7, 1.78, 17, 0.95 ], booth: [ 0, 2.5, 1.6, 12, 0.9 ], hospital: [ 0, 3.4, 4.4, 16, 0.9 ], tents: [ 0, 2.9, 3.4, 13, 0.7 ],
    stall: [ 0, 4, 3, 20, 1 ], crane: [ - 5.5, 8, 0.6, 18, 0.9 ], pier: [ 0, 7.6, 1.35, 17, 0.9 ], covered: [ - 3.4, 6.75, 3.2, 17, 1 ], signalbox: [ 0, 4.6, 0.4, 11, 0.5 ], busstop: [ - 0.6, 2.3, 0.4, 9, 0.7 ], depot: [ 0, 4.6, 1.5, 15, 0.9 ]
}
// The station stands beyond the land, out of reach. The road goes round the whole world and then back, so no fixed place is in front of it for long:
// the station goes round with whoever drives, behind the next bends and a little outside, far more slowly than one could see
export const STATION = { high: 75, away: 1250, out: 0.4, turns: [ 7300, 8600 ] }
export const getStation = (x, z, metres) =>
{
    const way = 1 - 2 * THREE.MathUtils.smoothstep(metres, ...STATION.turns), turn = Math.atan2(DEADZONE.z - z, DEADZONE.x - x) + way * (Math.PI / 2 - STATION.out)
    return [ - Math.cos(turn), - Math.sin(turn) ]
}

// How wet the ground is here, and how the water on it leans. Written by the colour of the ground
export const mirror = property('vec3', 'deadzoneMirror')
// The rear lamps of the own car, then the nearest lamps: place and power
export const TAILS = Array.from({ length: 5 }, () => new THREE.Vector4())
const WARM = [ 1, 0.5, 0.17 ], RED = [ 1, 0.035, 0.02 ]

/** The lamps in water, drawn out towards the eye as on every wet road. look: from the eye to here, back: where the mirror looks, edge: how much it mirrors */
const getStreaks = (back, edge) =>
{
    const { quality: { isMobile } } = Game.getInstance(), result = vec3(0).toVar(), flat = normalize(back.xz).toVar()
    TAILS.slice(0, isMobile ? 3 : 5).map(value => uniform(value)).forEach((lamp, i) =>
    {
        const way = lamp.xyz.sub(positionWorld).toVar(), far = way.length().toVar()
        way.divAssign(far)
        const aside = normalize(way.xz).dot(flat).oneMinus().mul(i ? 460 : 210).negate().exp(), high = way.y.sub(back.y).mul(i ? 3.1 : 2.2).pow(2).negate().exp()
        result.addAssign(vec3(...i ? WARM : RED).mul(aside.mul(high).mul(lamp.w).mul(edge.add(0.12)).mul(far.div(i ? 70 : 16).oneMinus().clamp(0, 1)).mul(i ? 3.6 : 1.6)))
    })
    return result
}
// The same in the streams and on the flooded road, for World/River.js: the sky over the hills, and the lamps
export const getWaterShine = ({ look, n }) =>
{
    const { fog } = Game.getInstance(), back = reflect(look.negate(), n).toVar(), edge = look.dot(n).clamp(0, 1).oneMinus().pow(2.7).mul(0.9).add(0.07).toVar()
    return fog.plain.mul(back.y.smoothstep(0.04, 0.5).mul(1.1).add(0.35)).mul(edge).mul(1.25).add(getStreaks(back, edge))
}

export const getWetness = (soil) =>
{
    const { lighting, fog, quality: { isMobile } } = Game.getInstance()
    const shineNode = Fn(() =>
    {
        const result = vec3(0).toVar()
        If(mirror.x.greaterThan(0.03).and(fog.strength.lessThan(0.97)), () =>
        {
            const look = positionWorld.sub(cameraPosition).toVar(), away = look.length().toVar()
            look.divAssign(away)
            const calm = away.smoothstep(4, 50).mul(0.5).add(0.5), rings = isMobile ? float(0) : getRings(positionWorld.xz).mul(away.smoothstep(26, 6)).mul(0.09)
            const n = normalize(normalWorldGeometry.add(vec3(mirror.y.mul(0.12).add(rings), 0, mirror.z.mul(0.12).add(rings)).div(calm.mul(1.4)))).toVar()
            const back = reflect(look, n).toVar(), edge = look.dot(n).negate().clamp(0, 1).oneMinus().pow(2.7).mul(0.9).add(0.07).toVar()
            result.assign(fog.plain.mul(back.y.smoothstep(0, 0.5).mul(0.9).add(0.9)).mul(edge).mul(1.5))
            result.addAssign(getStreaks(back, edge))
            result.mulAssign(mirror.x)
        })
        return result
    })()
    return { shineNode }
}

// A glow where each lamp hangs. One draw, also for those far behind the land one can see
export const addGlows = (lamps, shown) =>
{
    const geometry = new THREE.BufferGeometry(), place = [], corner = [], index = []
    lamps.forEach(({ x, y, z, power }, i) =>
    {
        for(const [ u, v ] of [ [ - 1, - 1 ], [ 1, - 1 ], [ 1, 1 ], [ - 1, 1 ] ])
        {
            place.push(x, y, z)
            corner.push(u, v, power)
        }
        index.push(...[ 0, 1, 2, 0, 2, 3 ].map(k => i * 4 + k))
    })
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(place, 3))
    geometry.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 3))
    geometry.setIndex(index)
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), at = attribute('corner', 'vec3')
    const way = positionGeometry.sub(cameraPosition), away = way.length(), near = away.min(176)
    // Never larger than the mist around it
    const wide = near.div(away).mul(away.mul(0.012).add(1.5)), middle = cameraPosition.add(way.div(away.max(0.1)).mul(near))
    material.positionNode = middle.add(cameraWorldMatrix.mul(vec4(at.xy.mul(wide), 0, 0)).xyz)
    const strength = away.negate().div(420).exp().mul(smoothstep(1500, 900, away)).mul(at.z).toVarying()
    material.outputNode = Fn(() =>
    {
        const r = at.xy.length(), halo = r.oneMinus().clamp(0, 1)
        return vec4(vec3(1, 0.5, 0.17).mul(halo.pow(3).mul(0.42)).add(vec3(1, 0.78, 0.45).mul(smoothstep(0.13, 0.03, r).mul(1.5))).mul(strength).mul(shown), 1)
    })()
    const mesh = new THREE.Mesh(geometry, material)
    mesh.frustumCulled = mesh.visible = false
    mesh.renderOrder = 6
    mesh.name = 'lamps of the Dead Zone'
    return mesh
}

/**
 * What one sees behind the land: mountains with forest, the closed power station, the road that climbs to it with its lamps. One picture all the way
 * round, drawn by scripts/deadhorizon.py, whose colours are parts of that of the mist. Above it low cloud goes over
 */
export const horizon = { LOW: - 14, HIGH: 30, way: uniform(new THREE.Vector2(1, 0)), picture: Object.assign(new THREE.Texture(), { flipY: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, colorSpace: THREE.SRGBColorSpace }) }
export const loadHorizon = async () =>
{
    horizon.picture.image = await loadPicture(`terrain/dead-horizon${Game.getInstance().quality.isMobile ? '-small' : ''}.webp?cb=1`)
    horizon.picture.needsUpdate = true
    await sendPicture(horizon.picture)
}
export const buildDome = (shown) =>
{
    const { fog, noises } = Game.getInstance(), { LOW, HIGH, way: ahead, picture } = horizon
    const dome = new THREE.Mesh(new THREE.SphereGeometry(176, 32, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false }))
    dome.material.outputNode = Fn(() =>
    {
        const way = positionWorld.sub(cameraPosition).normalize().toVar(), flat = way.xz.div(way.y.max(0.02).add(0.16)), drift = vec2(time.mul(0.006), time.mul(0.0035))
        const big = texture(noises.perlin, flat.mul(0.075).add(drift)).r, small = texture(noises.perlin, flat.mul(0.23).add(drift.mul(2.2)).add(0.4)).r, fine = texture(noises.perlin, flat.mul(0.71).add(drift.mul(3.1)).add(0.17)).r
        const cloud = big.mul(0.62).add(small.mul(0.27)).add(fine.mul(0.11)).smoothstep(0.32, 0.66).toVar()
        const colour = mix(vec3(0.034, 0.053, 0.082), vec3(0.122, 0.19, 0.295), cloud).mul(way.y.smoothstep(0.9, 0).mul(0.75).add(0.5)).toVar()
        colour.assign(mix(fog.plain.mul(1.08), colour, way.y.smoothstep(- 0.02, 0.3)))
        const level = way.y.asin().mul(180 / Math.PI), side = way.z.mul(ahead.x).sub(way.x.mul(ahead.y)).atan(way.x.mul(ahead.x).add(way.z.mul(ahead.y))).div(Math.PI * 2).add(0.5)
        const far = texture(picture, vec2(side, float(HIGH).sub(level).div(HIGH - LOW).clamp(0.002, 0.998))).toVar()
        const seen = far.rgb.mul(0.5).mul(fog.plain.div(vec3(0.0352, 0.0599, 0.0898)))
        colour.assign(mix(colour, seen, far.a.mul(level.smoothstep(HIGH, HIGH - 1))))
        colour.assign(mix(fog.plain, colour, level.smoothstep(LOW, LOW + 7)))
        return vec4(colour, shown)
    })()
    dome.renderOrder = - 2
    dome.frustumCulled = dome.visible = false
    dome.name = 'horizon of the Dead Zone'
    return dome
}
