import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, color, float, Fn, If, max, mix, normalWorldGeometry, positionLocal, positionView, positionWorld, reflect, smoothstep, texture, time, uniform, uv, varying, vec2, vec3, vec4, vertexColor } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { getBend, getTouch } from '../World/Bend.js'
import { getRings, soaked } from '../World/Wet.js'
import { pictures, sendPicture } from '../World/Wild.js'

/**
 * How Japan looks: earth with stones and leaves in it, puddles with the sky in them, paving and rock with moss, leaves the sun shines through,
 * a low sun, and clouds over the mountains. The pictures are made by scripts/japanground.py and scripts/japanleaves.py and are only
 * loaded by who drives there
 */
const picture = (file, change) => Object.assign(new THREE.Texture(), { flipY: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8, ...change, userData: { file } })
const sheets = {
    road: picture('road', { colorSpace: THREE.SRGBColorSpace }), floor: picture('floor', { colorSpace: THREE.SRGBColorSpace }), paving: picture('paving', { colorSpace: THREE.SRGBColorSpace }), relief: picture('relief'),
    leaves: picture('leaves', { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, anisotropy: 4 })
}
export const dim = uniform(0), cover = uniform(0)          // How dark it is, and how much the sky is covered

let loading = null
export const loadLook = () => loading ??= (async () =>
{
    const { isMobile } = Game.getInstance().quality
    for(const [ name, sheet ] of Object.entries(sheets))
    {
        if(isMobile)
            sheet.anisotropy = Math.min(3, sheet.anisotropy)
        sheet.image = await new THREE.ImageLoader().loadAsync(`japan/${name}${isMobile && name !== 'leaves' ? '-small' : ''}.webp?cb=1`)
        sheet.needsUpdate = true
        await sendPicture(sheet)
    }
})().catch((error) => { loading = null; throw error })

/**
 * The sky in a direction: blue above, warm around the sun, clouds with a light and a dark side over the mountains. The puddles show the same one
 */
export const getSky = (way, isSmall = false) =>
{
    const game = Game.getInstance(), { fog, lighting, noises } = game, high = way.y.max(0).toVar(), sun = way.dot(lighting.directionUniform).clamp(0, 1).toVar()
    const result = mix(vec3(0.6, 0.79, 0.9), vec3(0.13, 0.37, 0.72), smoothstep(0.02, 0.5, high)).toVar()
    result.addAssign(vec3(1, 0.7, 0.36).mul(sun.pow(5).mul(0.32).add(sun.pow(60).mul(0.6))))
    // As if on a ceiling: small ones far away over the hills, large ones above
    const at = way.xz.div(high.add(0.22)).mul(0.19).add(vec2(time.mul(0.0012), 0.31)).toVar(), big = texture(noises.perlin, at).r.toVar(), small = isSmall ? float(0.5) : texture(noises.perlin, at.mul(3.3).add(0.4)).r.toVar()
    const thick = big.mul(0.74).add(small.mul(0.3)).toVar(), veil = isSmall ? thick : thick.add(texture(noises.perlin, at.mul(9.1)).r.sub(0.5).mul(0.12)), edge = smoothstep(0.53, 0.64, veil).mul(smoothstep(0.02, 0.1, high)).toVar()
    const lit = thick.sub(texture(noises.perlin, at.add(lighting.directionUniform.xz.mul(0.05))).r.mul(0.74).add(small.mul(0.3))).mul(2.4).add(0.72).clamp(0, 1)
    result.assign(mix(result, mix(vec3(0.62, 0.68, 0.78), vec3(1.06, 1, 0.92), lit), edge.mul(0.94)))
    return mix(result, fog.color, max(cover, dim.mul(0.96)))
}

// The ground of a place, see Worlds/Land.js. "soil" is how wet and how stony it is, and how much sand there is
export const japanGround = ({ p, away, soil, side }) => Fn(() =>
{
    const game = Game.getInstance(), { lighting, fog, quality: { isMobile } } = game, wet = soil.x, stone = soil.y, map = pictures.detail
    const far = texture(map, p.mul(0.031).add(0.37)).rgb.toVar(), wide = texture(map, p.mul(0.0083).add(0.11)).rgb.toVar(), depth = positionView.z.negate().toVar(), close = depth.smoothstep(64, 22).toVar()
    // On a bank the picture lies along it
    const isWall = side.y.add(far.b.sub(0.5).mul(0.12)).lessThan(0.72).toVar(), wall = side.x.abs().greaterThan(side.z.abs()).select(positionWorld.zy, positionWorld.xy)
    const at = p.mul(1 / 5.6).toVar(), relief = texture(sheets.relief, at).rgb.toVar(), sun = lighting.directionUniform

    // Moss, needles and leaves below the trees. The same picture twice, larger and turned: nothing comes again
    const floor = texture(sheets.floor, at.mul(1.21).add(0.3)).rgb.toVar(), other = texture(sheets.floor, vec2(p.y, p.x.negate()).mul(0.071)).rgb
    floor.assign(mix(floor, other.mul(1.15), smoothstep(0.35, 0.65, far.b).mul(0.42).add(depth.smoothstep(30, 90).mul(0.3))))
    // Greener here, more leaves there
    floor.mulAssign(mix(vec3(1.14, 1.2, 0.8), vec3(0.88, 1.34, 0.86), smoothstep(0.32, 0.66, wide.r)).mul(far.r.mul(0.5).add(1.02)))
    const drift = smoothstep(0.56, 0.76, far.g.mul(0.6).add(wide.g.mul(0.42)))
    floor.assign(mix(floor, floor.dot(vec3(0.3, 0.6, 0.1)).mul(vec3(2.3, 0.95, 0.42)).add(vec3(0.03, 0.01, 0.004)), drift.mul(0.5)))

    const way = smoothstep(3.9, 2.9, away.add(relief.b.sub(0.5).mul(0.9)).add(far.r.sub(0.4).mul(1.5))).toVar()
    way.mulAssign(isWall.select(0.2, 1))
    // Two ruts, pressed and dark, with a bank of earth beside each
    const line = away.add(far.g.sub(0.5).mul(0.35)).toVar(), rut = line.sub(0.92).div(0.36).pow(2).negate().exp().mul(way).toVar(), bank = line.sub(1.62).div(0.24).pow(2).negate().exp().mul(way).add(smoothstep(0.42, 0.1, line).mul(way).mul(0.6))
    const earth = texture(sheets.road, at).rgb.toVar()
    earth.assign(mix(earth, texture(sheets.road, vec2(p.y.negate(), p.x).mul(0.063)).rgb.mul(1.08), depth.smoothstep(18, 70).mul(0.5).add(0.16)))
    earth.mulAssign(mix(vec3(1.24, 1.1, 0.98), vec3(1.05, 0.98, 0.94), wide.b).mul(far.b.mul(0.42).add(0.84)))
    // Pressed by the wheels: the small things are gone, it is smooth and dark
    const smoothed = earth.dot(vec3(0.3, 0.6, 0.1)).mul(0.35).add(0.07).mul(vec3(1.5, 0.98, 0.66))
    earth.assign(mix(earth, smoothed, rut.mul(0.62)).mul(rut.mul(0.36).oneMinus()).mul(bank.mul(0.22).add(1)))
    earth.assign(mix(earth, floor, smoothstep(0.3, 0.04, away.add(far.r.mul(0.3))).mul(0.5).mul(wet.oneMinus())))

    // Fitted stones on the streets and where water ran, rock with moss on the banks
    const flags = texture(sheets.paving, isWall.select(wall.mul(vec2(1 / 6.2, 1 / 4.6)), p.mul(1 / 5.2))).rgb.toVar()
    flags.mulAssign(far.b.mul(0.5).add(0.86))
    // A cliff is no pavement: large faces with cracks and layers, and moss wherever something can lie on it
    const face = texture(map, wall.mul(vec2(0.052, 0.13))).rgb.toVar(), crack = texture(map, wall.mul(vec2(0.21, 0.34)).add(0.5)).rgb.toVar()
    const cliff = mix(vec3(0.07, 0.075, 0.07), vec3(0.4, 0.38, 0.33), face.b.mul(0.7).add(crack.b.mul(0.5)).sub(0.12).clamp(0, 1)).toVar()
    cliff.assign(mix(cliff, floor.mul(vec3(0.95, 1.15, 0.8)), smoothstep(0.38, 0.62, face.g.mul(0.55).add(far.g.mul(0.4)).add(side.y.mul(0.35)).sub(0.08))))
    flags.assign(mix(flags, cliff, side.y.smoothstep(0.93, 0.84).max(smoothstep(4.6, 6.5, away))))
    const result = mix(floor, earth, way).toVar(), isStone = smoothstep(0.42, 0.62, stone.add(relief.b.sub(0.5).mul(0.3)).add(far.r.sub(0.45).mul(0.4))).toVar()
    result.assign(mix(result, flags.mul(mix(float(1), rut.mul(0.2).oneMinus(), way)), isStone))

    // The sun over all the small things
    const loose = isStone.oneMinus().mul(isWall.select(0, 1)).toVar(), slope = relief.xy.sub(0.5).mul(2)
    result.mulAssign(slope.dot(sun.xz).mul(- 1.15).mul(close).mul(way.mul(0.5).add(0.5)).mul(loose).mul(rut.mul(0.6).oneMinus()).add(1).max(0.3))

    // Water stands where it is low: in the ruts first, along them, and in holes. Around it the earth is dark
    const low = far.g.oneMinus().mul(0.5).add(wide.r.mul(0.2)).add(rut.mul(0.44)).add(wet.mul(0.2)).add(soaked.mul(0.16)).sub(relief.b.mul(0.2)).sub(isStone.mul(0.16)).toVar(), flat = side.y.smoothstep(0.955, 0.985)
    const damp = smoothstep(0.5, 0.74, low).mul(way).max(soaked.mul(0.7)).max(wet.mul(0.55).mul(way)).toVar(), pool = smoothstep(0.745, 0.775, low).mul(way).mul(flat).toVar()
    result.mulAssign(damp.mul(0.4).oneMinus())
    const look = positionWorld.sub(cameraPosition).normalize().toVar(), graze = look.y.abs().clamp(0, 1).oneMinus().toVar()
    // What is wet shines a little, seen flat
    result.addAssign(vec3(0.5, 0.62, 0.74).mul(damp).mul(graze.pow(5)).mul(0.26).mul(dim.mul(0.9).oneMinus()))
    If(pool.greaterThan(0.01), () =>
    {
        const n = vec3(far.r.sub(0.5).mul(0.02), 1, far.b.sub(0.5).mul(0.02)).toVar()
        isMobile || n.xz.addAssign(getRings(p).mul(0.16))
        const back = reflect(look, n.normalize()).toVar()
        back.y.assign(back.y.abs())
        // Above the trees that stand around it. Divided by the light that is multiplied later
        const seen = mix(vec3(0.11, 0.13, 0.06), getSky(back, isMobile), smoothstep(0.1, 0.34, back.y.add(far.b.sub(0.5).mul(0.3))))
        const shine = graze.pow(2.2).mul(0.78).add(0.2)
        result.assign(mix(result, mix(vec3(0.085, 0.055, 0.032), seen.mul(0.86), shine), pool.mul(0.96)))
        result.addAssign(vec3(1, 0.8, 0.5).mul(back.dot(sun).clamp(0, 1).pow(220)).mul(pool).mul(cover.oneMinus()).mul(dim.oneMinus()).mul(1.6))
    })
    return result
})()

/**
 * Light that falls through the stems and crowns: slanted sheets between the trees that turn to the eye, faint, only where it is dry and
 * light. One draw, "places" are [ x, y, z, height ] of the world
 */
export const buildShafts = (places) =>
{
    const { lighting } = Game.getInstance(), geometry = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(1, 1)
    geometry.setIndex(plane.index)
    geometry.setAttribute('position', plane.attributes.position)
    geometry.setAttribute('uv', plane.attributes.uv)
    geometry.setAttribute('place', new THREE.InstancedBufferAttribute(new Float32Array(places.flat()), 4))
    geometry.instanceCount = places.length
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
    const place = attribute('place', 'vec4'), sun = lighting.directionUniform, look = cameraPosition.sub(place.xyz), away = varying(look.length()), across = look.cross(sun).normalize(), at = uv(), seed = varying(place.x.mul(0.37).add(place.z.mul(0.71)).fract())
    material.positionNode = place.xyz.add(sun.mul(positionLocal.y.add(0.42).mul(place.w).mul(1.5))).add(across.mul(positionLocal.x.mul(seed.mul(1.6).add(1.1))))
    material.outputNode = Fn(() =>
    {
        const x = at.x.mul(2).sub(1), soft = x.mul(x).oneMinus().pow(1.6), stripes = at.x.mul(11).add(seed.mul(20)).sin().mul(0.28).add(at.x.mul(27).add(seed.mul(9)).sin().mul(0.14)).add(0.62)
        const light = soft.mul(stripes).mul(smoothstep(0, 0.3, at.y)).mul(smoothstep(1, 0.55, at.y)).mul(smoothstep(4, 11, away)).mul(smoothstep(62, 34, away)).mul(time.mul(0.25).add(seed.mul(30)).sin().mul(0.25).add(0.75))
        return vec4(vec3(1, 0.86, 0.55).mul(light).mul(0.17).mul(cover.oneMinus()).mul(dim.oneMinus()), 1)
    })()
    const mesh = new THREE.Mesh(geometry, material)
    mesh.frustumCulled = false
    mesh.renderOrder = 3
    return mesh
}

let leafMaterial = null, culmMaterial = null, stoneMaterial = null

// Leaves with two colours each. Seen against the sun they glow
export const getLeaves = () =>
{
    if(leafMaterial)
        return leafMaterial
    const game = Game.getInstance(), leaf = texture(sheets.leaves, uv()), top = varying(normalWorldGeometry.y).smoothstep(- 0.4, 0.9), look = varying(positionWorld.sub(cameraPosition).normalize())
    const glow = look.dot(game.lighting.directionUniform).clamp(0, 1).pow(3).mul(dim.oneMinus()).mul(cover.mul(0.8).oneMinus())
    leafMaterial = new MeshDefaultMaterial({
        colorNode: Fn(() =>
        {
            const base = vertexColor().rgb.mul(attribute('tint', 'vec3')).mul(leaf.g.mul(1.62).add(0.12)).mul(top.mul(0.5).add(0.68)).toVar()
            // One leaf is older than the other
            base.mulAssign(mix(vec3(0.8, 0.92, 0.9), vec3(1.26, 1.1, 0.86), leaf.b))
            return base.mul(glow.mul(0.5).add(1)).add(base.mul(vec3(1, 0.86, 0.3)).mul(glow).mul(0.7))
        })(),
        normalNode: varying(normalWorldGeometry).normalize(),
        alphaNode: leaf.r.sub(0.36).mul(positionView.z.negate().smoothstep(1.2, 3.2).mul(1.2).sub(0.1)),
        side: THREE.DoubleSide, shadowSide: THREE.DoubleSide, hasWater: false, hasLightBounce: false, isTurned: false
    })
    const sway = game.wind.offsetNode(positionLocal.xz.mul(0.6)).mul(attribute('sway', 'float')), bent = getBend(positionLocal.xz), push = bent.zw.mul(0.62).add(bent.xy.mul(0.2)).mul(getTouch(positionLocal.y))
    leafMaterial.positionNode = positionLocal.add(vec3(sway.x.add(push.x), sway.length().mul(- 0.25).sub(push.length().mul(0.45)), sway.y.add(push.y)))
    leafMaterial.maskShadowNode = texture(sheets.leaves, uv()).r.greaterThan(0.42)
    return leafMaterial
}

// Stems of bamboo: smooth, with a ring at every knot, white dust below it, and a streak of light along them
export const getCulms = () =>
{
    if(culmMaterial)
        return culmMaterial
    const { lighting } = Game.getInstance(), grain = varying(attribute('grain', 'vec3')), n = varying(normalWorldGeometry).normalize(), look = varying(cameraPosition.sub(positionWorld).normalize())
    culmMaterial = new MeshDefaultMaterial({
        colorNode: Fn(() =>
        {
            const along = grain.y.mul(1.05).fract().toVar(), ring = smoothstep(0.035, 0.012, along.sub(0.5).abs()), dust = smoothstep(0.1, 0.0, along.sub(0.53)).mul(along.greaterThan(0.53).select(1, 0)), foot = smoothstep(0.4, 0.46, along).mul(along.lessThan(0.5).select(1, 0))
            const fibre = texture(pictures.wood, vec2(grain.x.mul(0.9), grain.y.mul(0.12))).r
            const base = vertexColor().rgb.mul(attribute('tint', 'vec3')).mul(fibre.mul(0.36).add(0.98)).toVar()
            base.assign(mix(base, vec3(0.62, 0.66, 0.46), dust.mul(0.42)))
            base.mulAssign(foot.mul(0.32).oneMinus().mul(ring.mul(0.66).oneMinus()))
            const shine = n.dot(look.add(lighting.directionUniform).normalize()).clamp(0, 1).pow(18).mul(dim.oneMinus())
            return base.add(vec3(0.75, 0.86, 0.5).mul(shine).mul(0.3))
        })(),
        normalNode: n, hasWater: false, hasLightBounce: false
    })
    return culmMaterial
}

// Round stones: moss on what looks up, thick in the shade, and leaves that fell on it
export const getMossStones = () =>
{
    if(stoneMaterial)
        return stoneMaterial
    const p = positionWorld, n = varying(normalWorldGeometry).normalize(), hasTint = attribute('tint', 'vec3')
    stoneMaterial = new MeshDefaultMaterial({
        colorNode: Fn(() =>
        {
            const size = n.abs(), isTop = size.y.greaterThan(max(size.x, size.z)), place = isTop.select(p.xz, size.x.greaterThan(size.z).select(p.zy, p.xy)).toVar()
            const near = texture(pictures.detail, place.mul(0.42)).rgb.toVar(), far = texture(pictures.detail, place.mul(0.13).add(0.3)).rgb.toVar(), light = near.b.sub(texture(pictures.detail, place.mul(0.42).add(vec2(0.007, 0.009))).b).mul(1.8).add(1)
            const rock = mix(vec3(0.13, 0.135, 0.125), vec3(0.46, 0.44, 0.39), near.b.mul(0.62).add(far.b.mul(0.42)).clamp(0, 1)).mul(vertexColor().rgb.dot(vec3(0.33)).mul(1.1).add(0.45)).mul(light).toVar()
            const moss = texture(sheets.floor, place.mul(0.62)).rgb.mul(vec3(1.25, 1.5, 0.9)), green = smoothstep(0.32, 0.62, n.y.mul(0.72).add(far.g.sub(0.45).mul(0.9)).add(near.g.mul(0.2)))
            return mix(rock, moss, green).mul(hasTint).mul(soaked.mul(0.25).oneMinus())
        })(),
        normalNode: n, hasWater: false, hasLightBounce: false
    })
    return stoneMaterial
}
