import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, color, dFdx, dFdy, float, Fn, If, max, mix, normalWorldGeometry, positionLocal, positionView, positionWorld, reflect, smoothstep, texture, time, uniform, uv, varying, vec2, vec3, vec4, vertexColor } from 'three/tsl'
import { Game } from '../Game.js'
import { getBend, getTouch } from '../World/Bend.js'
import { getRings, soaked } from '../World/Wet.js'
import { pictures, sendPicture } from '../World/Wild.js'
import { loadPicture } from '../utilities/picture.js'
import { cover, dim, getSky, MOON, PaintMaterial, shining, tone, views } from './japanPaint.js'

/**
 * How Japan looks close by: earth with stones in it, puddles with the sky in them, paving and rock with moss, leaves the sun shines through.
 * All of it in the light of japanPaint.js. The pictures are made by scripts/japanground.py and scripts/japanleaves.py and are only loaded
 * by who drives there
 */
export { cover, dim, getSky }

const picture = (file, change) => Object.assign(new THREE.Texture(), { flipY: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4, ...change, userData: { file } })
export const sheets = {
    road: picture('road', { colorSpace: THREE.SRGBColorSpace }), floor: picture('floor', { colorSpace: THREE.SRGBColorSpace }), paving: picture('paving', { colorSpace: THREE.SRGBColorSpace }), cliff: picture('cliff', { colorSpace: THREE.SRGBColorSpace }),
    leaves: picture('leaves', { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, anisotropy: 4 }),
    flowers: picture('flowers', { colorSpace: THREE.SRGBColorSpace, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, anisotropy: 4 })
}
let loading = null
export const loadLook = () => loading ??= (async () =>
{
    const { quality } = Game.getInstance(), { isMobile } = quality
    size.isLarge = isLarge(quality)
    for(const [ name, sheet ] of Object.entries({ ...views, ...sheets }))
    {
        if(isMobile)
            sheet.anisotropy = Math.min(3, sheet.anisotropy)
        sheet.image = await loadPicture(getUrl(name, quality))
        sheet.needsUpdate = true
        await sendPicture(sheet)
    }
})().catch((error) => { loading = null; throw error })

// Far from Japan for a while: the card has its memory back. "loadLook" fetches them again, mostly out of the cache of the browser
export const releaseLook = () =>
{
    for(const sheet of Object.values({ ...views, ...sheets }))
    {
        sheet.dispose()
        // Should anything ask for it nevertheless, it gets one grey point
        sheet.image = Object.assign(document.createElement('canvas'), { width: 1, height: 1 })
        sheet.needsUpdate = true
    }
    loading = null
}

/**
 * Road and meadow are the two pictures that fill the screen, and the two largest. 2048 points on High, a half of that on Low, which is what a chip
 * that is part of the processor gets: 34 MB less. Measured on the same views, 1080 lines: 3 points in 10000 clearly differ. 4096 points
 * showed nothing more at 1440 lines either, for 134 MB. Whoever changes the graphics during a drive gets the others on the side
 */
const SIZED = [ 'road', 'floor' ]
export const isLarge = ({ isMobile, tier }) => !isMobile && tier === 1
const size = { isLarge: false, state: 'ready' }
const getUrl = (name, { isMobile }) => `japan/${name}${isMobile && name !== 'leaves' || SIZED.includes(name) && !size.isLarge ? '-small' : ''}.webp?cb=8`
export const fitLook = async () =>
{
    const { quality } = Game.getInstance(), round = loading
    if(!round || size.state !== 'ready' || size.isLarge === isLarge(quality))
        return
    size.state = 'coming'
    size.isLarge = !size.isLarge
    try
    {
        const images = await Promise.all(SIZED.map(name => loadPicture(getUrl(name, quality))))
        for(const [ i, name ] of SIZED.entries())
        {
            // Left in the meantime: then nobody needs them
            if(round !== loading)
            {
                images[i].close?.()
                continue
            }
            const sheet = sheets[name]
            // Another size is another texture for the card
            sheet.dispose()
            sheet.image = images[i]
            sheet.needsUpdate = true
            await sendPicture(sheet)
        }
    }
    // What is there stays, and is not asked for again until the next choice
    catch(error) {}
    size.state = 'ready'
}
export const getSize = () => ({ ...size })

// What a place is made of, painted. "soil" is how wet and how stony it is, and how damp the wood
const paintGround = ({ p, away, soil, side, fall }) => Fn(() =>
{
    const { lighting, quality: { isMobile } } = Game.getInstance(), wet = soil.x, stone = soil.y, map = pictures.detail
    const far = texture(map, p.mul(0.031).add(0.37)).rgb.toVar(), wide = texture(map, p.mul(0.0083).add(0.11)).rgb.toVar(), depth = positionView.z.negate().toVar()
    const isWall = side.y.add(far.b.sub(0.5).mul(0.1)).lessThan(0.74).toVar(), wall = side.x.abs().greaterThan(side.z.abs()).select(positionWorld.zy, positionWorld.xy).mul(vec2(1, - 1)), at = p.mul(1 / 5.6).toVar()

    // The meadow, twice: larger and turned, so that nothing comes again. Far away its strokes run together to a warm green
    const floor = texture(sheets.floor, at.mul(0.83)).rgb.toVar(), other = texture(sheets.floor, vec2(p.y, p.x.negate()).mul(0.041)).rgb.toVar()
    floor.assign(mix(floor, other, smoothstep(0.35, 0.65, far.b).mul(0.45).add(depth.smoothstep(22, 80).mul(0.4))))
    // Sunny here, damp and blue there
    floor.mulAssign(mix(vec3(1.42, 0.98, 0.72), vec3(0.42, 0.6, 0.92), smoothstep(0.3, 0.7, wide.r.mul(0.7).add(far.g.mul(0.2)).add(soil.z.mul(0.2)))))

    // The way. Its edge is made of the blades that hang into it
    const line = away.add(far.g.sub(0.5).mul(0.35)).toVar(), blade = floor.g.sub(0.18).mul(1.6)
    const way = smoothstep(3.75, 3.1, away.add(far.r.sub(0.4).mul(1.5)).add(blade)).mul(isWall.select(0.12, 1)).toVar()
    const rut = line.sub(0.92).div(0.36).pow(2).negate().exp().mul(way).toVar(), bank = line.sub(1.62).div(0.24).pow(2).negate().exp().mul(way)
    const road = texture(sheets.road, at.mul(0.8)).toVar(), earth = road.rgb.toVar()
    earth.assign(mix(earth, texture(sheets.road, vec2(p.x.mul(0.57).sub(p.y.mul(0.82)), p.x.mul(0.82).add(p.y.mul(0.57))).mul(0.109)).rgb, smoothstep(0.44, 0.56, far.b.mul(0.7).add(wide.g.mul(0.3)))))
    earth.assign(mix(vec3(earth.dot(vec3(0.3, 0.55, 0.15))), earth, 0.62))
    earth.mulAssign(mix(vec3(1.2, 1.1, 0.98), vec3(0.86, 0.86, 0.9), smoothstep(0.35, 0.65, wide.b)))
    // Pressed by the wheels: smooth and dark
    earth.assign(mix(earth, vec3(0.105, 0.078, 0.06).mul(far.r.mul(0.5).add(0.75)), rut.mul(0.68)).mul(bank.mul(0.24).add(1)))
    // Fine ribs along them where tyres went, here clear and there washed out
    const lane = away.add(far.g.sub(0.5).mul(0.1)).toVar(), ribs = lane.mul(58).sin().mul(0.5).add(0.5).mul(smoothstep(0.64, 0.72, lane)).mul(smoothstep(1.2, 1.12, lane)).mul(far.b.smoothstep(0.34, 0.5)).mul(depth.smoothstep(30, 9))
    earth.mulAssign(ribs.mul(0.34).mul(isWall.select(0, 1)).oneMinus())
    earth.assign(mix(earth, floor, smoothstep(0.36, 0.1, away.add(far.r.mul(0.3)).add(blade.mul(0.4))).mul(0.85).mul(wet.oneMinus())))

    // Fitted stones on the streets and where water ran, broken rock on the banks. Each picture is only read where some of it is seen
    const flagsAt = p.mul(1 / 6.4), cliffAt = wall.mul(1 / 8.4), overAt = wall.mul(1 / 31).add(0.3), flagsStep = [ dFdx(flagsAt).toVar(), dFdy(flagsAt).toVar() ], cliffStep = [ dFdx(cliffAt).toVar(), dFdy(cliffAt).toVar() ], overStep = [ dFdx(overAt).toVar(), dFdy(overAt).toVar() ]
    const isStone = smoothstep(0.42, 0.62, stone.add(road.a.sub(0.5).mul(0.3)).add(far.r.sub(0.45).mul(0.4))).toVar(), isCliff = smoothstep(0.9, 0.74, side.y).max(smoothstep(4.4, 6, away)).toVar(), rocky = p.sub(vec2(fall.x, fall.z)).length().smoothstep(19, 11).mul(side.y.smoothstep(0.985, 0.9)).toVar()
    const paved = isStone.mul(isCliff.oneMinus()).toVar(), broken = isCliff.mul(isStone.max(smoothstep(0.8, 0.66, side.y))).mul(smoothstep(0.82, 0.7, side.y).max(isStone)).toVar(), bare = rocky.mul(far.g.smoothstep(0.75, 0.45)).toVar()
    const result = mix(floor, earth, way).toVar()
    If(paved.greaterThan(0.002), () =>
    {
        const flags = texture(sheets.paving, flagsAt).grad(...flagsStep).rgb.mul(mix(vec3(1.1, 1.05, 0.96), vec3(0.84, 0.91, 1), smoothstep(0.3, 0.7, wide.r.mul(0.6).add(far.r.mul(0.4)))))
        result.assign(mix(result, flags.mul(rut.mul(0.25).oneMinus()), paved))
    })
    If(broken.max(bare).greaterThan(0.002), () =>
    {
        const cliff = texture(sheets.cliff, cliffAt).grad(...cliffStep).rgb.toVar()
        cliff.assign(mix(cliff, texture(sheets.cliff, overAt).grad(...overStep).rgb, depth.smoothstep(14, 50).mul(0.8)))
        cliff.assign(mix(cliff, floor, smoothstep(0.42, 0.6, far.g.mul(0.6).add(side.y.mul(0.45)).sub(stone.mul(0.18)))))
        result.assign(mix(result, cliff, broken))
        // The walls beside the falls are bare and wet
        result.assign(mix(result, cliff.mul(vec3(0.72, 0.8, 0.9)), bare))
    })

    // Water stands where it is low: in the ruts first, along them, and in holes. Around it the earth is dark
    const low = far.g.oneMinus().mul(0.5).add(wide.r.mul(0.2)).add(rut.mul(0.44)).add(wet.mul(0.2)).add(soaked.mul(0.2)).sub(road.a.mul(0.16)).sub(isStone.mul(0.12)).toVar(), flat = side.y.smoothstep(0.955, 0.985)
    const damp = smoothstep(0.48, 0.72, low).mul(way).max(soaked.mul(0.75)).max(wet.mul(0.55).mul(way)).toVar(), pool = smoothstep(0.73, 0.76, low).mul(way).mul(flat).toVar()
    result.mulAssign(damp.mul(0.42).oneMinus())
    return vec4(result, pool.max(damp.mul(0.36).mul(way)))
})()

/**
 * The ground of a place, see Worlds/Land.js, as a material of its own: painted, and with the sky in its puddles
 */
export const car = { place: uniform(new THREE.Vector2()), way: uniform(new THREE.Vector2(1, 0)), much: uniform(0) }
export const getGround = (place) =>
{
    const { lighting, fog, quality: { isMobile }, wind } = Game.getInstance(), seen = paintGround(place).toVar(), pool = seen.a
    // Where the car stands on it the ground is dark, softly at the edge and darkest in the middle
    const from = positionWorld.xz.sub(car.place), way = vec2(from.dot(car.way), from.dot(vec2(car.way.y.negate(), car.way.x))).abs(), beside = max(way.sub(vec2(1.75, 0.6)), 0).length()
    const below = smoothstep(0.75, 0, beside).mul(0.62).mul(car.much).oneMinus()
    // Under the crowns: dabs of sun between dabs of shade, and close to a trunk or a stone nothing but shade
    const spots = texture(pictures.detail, place.p.mul(0.115)).r.mul(0.6).add(texture(pictures.detail, place.p.mul(0.31).add(0.2)).g.mul(0.4)), dapple = smoothstep(- 0.09, 0.09, place.shade.x.mul(0.95).sub(spots)).mul(0.36)
    const shine = Fn(() =>
    {
        const result = vec3(0).toVar()
        If(pool.greaterThan(0.02), () =>
        {
            const look = positionWorld.sub(cameraPosition).normalize().toVar(), far = texture(pictures.detail, place.p.mul(0.21)).rgb, n = vec3(far.r.sub(0.5).mul(0.05), 1, far.b.sub(0.5).mul(0.05)).toVar()
            isMobile || n.xz.addAssign(getRings(place.p).mul(0.16))
            const back = reflect(look, n.normalize()).toVar(), graze = look.y.abs().clamp(0, 1).oneMinus()
            back.y.assign(back.y.abs())
            // Above the trees that stand around it
            result.assign(mix(vec3(0.03, 0.09, 0.05).mul(dim.mul(0.8).oneMinus()), mix(getSky(back, { isSmall: true, hasLand: false }), vec3(0.56, 0.74, 0.9).mul(vec3(tone)), 0.3), smoothstep(0.06, 0.3, back.y.add(far.b.sub(0.5).mul(0.2)))).mul(graze.pow(1.6).mul(0.85).add(0.1)))
            result.addAssign(vec3(1, 0.86, 0.56).mul(back.dot(lighting.directionUniform).clamp(0, 1).pow(160)).mul(cover.oneMinus()).mul(dim.oneMinus()).mul(1.4))
            // The moon is a broad pale shine
            result.addAssign(vec3(0.42, 0.56, 0.8).mul(back.dot(vec3(MOON)).clamp(0, 1).pow(26)).mul(dim).mul(cover.mul(0.5).oneMinus()).mul(0.5))
            // A lantern beside it is a long warm streak in it
            result.addAssign(vec3(2.4, 1.2, 0.36).mul(place.shade.y.pow(1.4)).mul(shining).mul(graze.pow(1.4)).mul(far.g.mul(0.9).add(0.35)).mul(1.5))
            result.mulAssign(smoothstep(0.02, 0.7, pool).mul(fog.strength.oneMinus()))
        })
        result.addAssign(seen.rgb.mul(vec3(3, 1.6, 0.6)).mul(place.shade.y).mul(shining).mul(fog.strength.oneMinus()))
        return result
    })()
    return new PaintMaterial({ colorNode: seen.rgb.mul(below).mul(smoothstep(0.4, 0.9, pool).mul(0.55).oneMinus()), normalNode: normalWorldGeometry, glowNode: shine.mul(below), shadeNode: dapple, cloudNode: wind.cloudNode(place.p), deep: 0.8 })
}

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
    material.positionNode = place.xyz.add(sun.mul(positionLocal.y.add(0.42).mul(place.w).mul(1.5))).add(across.mul(positionLocal.x.mul(seed.mul(2.4).add(1.8))))
    material.outputNode = Fn(() =>
    {
        const x = at.x.mul(2).sub(1), soft = x.mul(x).oneMinus().pow(1.6), stripes = at.x.mul(11).add(seed.mul(20)).sin().mul(0.28).add(at.x.mul(27).add(seed.mul(9)).sin().mul(0.14)).add(0.62)
        const light = soft.mul(stripes).mul(smoothstep(0, 0.3, at.y)).mul(smoothstep(1, 0.55, at.y)).mul(smoothstep(4, 11, away)).mul(smoothstep(62, 34, away)).mul(time.mul(0.25).add(seed.mul(30)).sin().mul(0.25).add(0.75))
        return vec4(vec3(1, 0.86, 0.55).mul(light).mul(0.52).mul(cover.oneMinus()).mul(dim.oneMinus()), 1)
    })()
    const mesh = new THREE.Mesh(geometry, material)
    mesh.frustumCulled = false
    mesh.renderOrder = 3
    return mesh
}

let leafMaterial = null, culmMaterial = null, stoneMaterial = null

// Leaves in clusters: yellow-green where the sun meets the crown, teal in its shade, each leaf a little different. Seen against the sun they glow
export const getLeaves = () =>
{
    if(leafMaterial)
        return leafMaterial
    const game = Game.getInstance(), { lighting } = game, leaf = texture(sheets.leaves, uv()), n = varying(normalWorldGeometry), look = varying(positionWorld.sub(cameraPosition).normalize())
    const glow = look.dot(lighting.directionUniform).clamp(0, 1).pow(4).mul(dim.oneMinus()).mul(cover.mul(0.8).oneMinus())
    const own = vertexColor().rgb, inner = varying(own.r.max(own.g).max(own.b).sqrt())
    const sway = game.wind.offsetNode(positionLocal.xz.mul(0.6)).mul(attribute('sway', 'float')), bent = getBend(positionLocal.xz), push = bent.zw.mul(0.62).add(bent.xy.mul(0.2)).mul(getTouch(positionLocal.y))
    leafMaterial = new PaintMaterial({
        hasLevels: true,
        colorNode: Fn(() =>
        {
            const base = own.mul(attribute('tint', 'vec3')).mul(leaf.g.mul(1.1).add(0.42)).toVar()
            base.mulAssign(mix(vec3(0.78, 0.94, 1), vec3(1.3, 1.1, 0.8), leaf.b))
            // Blossom stays pink in the warm light
            base.b.mulAssign(own.b.div(own.r.max(own.g).max(0.01)).smoothstep(0.3, 0.8).mul(0.75).add(1))
            return base.mul(glow.mul(0.45).add(1))
        })(),
        normalNode: n.normalize(),
        // The light side of each leaf, and of the whole crown
        lightNode: n.normalize().dot(lighting.directionUniform).mul(0.95).add(leaf.g.sub(0.4).mul(1.5)).add(inner.sub(0.55).mul(1.4)).sub(0.42).add(glow.mul(0.3)),
        alphaNode: leaf.r.sub(0.44).mul(positionView.z.negate().smoothstep(1.2, 3.2).mul(1.2).sub(0.1)),
        positionNode: positionLocal.add(vec3(sway.x.add(push.x), sway.length().mul(- 0.25).sub(push.length().mul(0.45)), sway.y.add(push.y))),
        maskShadowNode: leaf.r.greaterThan(0.42), side: THREE.DoubleSide, warm: [ 0.86, 0.8, 0.52 ], cool: [ 0.62, 1.04, 1.3 ], deep: 0.5
    })
    return leafMaterial
}

// Stems of bamboo: smooth, with a ring at every knot, white dust below it, and a streak of light along them
export const getCulms = () =>
{
    if(culmMaterial)
        return culmMaterial
    const { lighting } = Game.getInstance(), grain = varying(attribute('grain', 'vec3')), n = varying(normalWorldGeometry).normalize(), look = varying(cameraPosition.sub(positionWorld).normalize())
    culmMaterial = new PaintMaterial({
        hasLevels: true,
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
        normalNode: n, warm: [ 1.16, 1.12, 0.8 ], cool: [ 0.66, 1, 1.1 ]
    })
    return culmMaterial
}

// Round stones: moss on what looks up, thick in the shade, and leaves that fell on it
export const getMossStones = () =>
{
    if(stoneMaterial)
        return stoneMaterial
    const p = positionWorld, n = varying(normalWorldGeometry).normalize(), hasTint = attribute('tint', 'vec3')
    stoneMaterial = new PaintMaterial({
        colorNode: Fn(() =>
        {
            const size = n.abs(), isTop = size.y.greaterThan(max(size.x, size.z)), place = isTop.select(p.xz, size.x.greaterThan(size.z).select(p.zy, p.xy)).toVar()
            // The same broken faces as on the cliffs
            const far = texture(pictures.detail, place.mul(0.13).add(0.3)).rgb.toVar(), rock = texture(sheets.cliff, place.mul(vec2(0.3, - 0.3)).add(positionWorld.xz.dot(vec2(0.13, 0.21)).mul(0.07))).rgb.toVar(), grey = rock.dot(vec3(0.3, 0.5, 0.2))
            rock.assign(mix(rock, vec3(grey).mul(vec3(0.95, 1, 1.08)), 0.75).mul(vertexColor().rgb.dot(vec3(0.33)).mul(1.3).add(0.75)))
            const moss = texture(sheets.floor, place.mul(0.5)).rgb.mul(vec3(1.3, 1.1, 0.8)), green = smoothstep(0.42, 0.62, n.y.mul(0.72).add(far.g.sub(0.45).mul(0.9)))
            return mix(rock, moss, green).mul(hasTint).mul(soaked.mul(0.25).oneMinus())
        })(),
        normalNode: n
    })
    return stoneMaterial
}
