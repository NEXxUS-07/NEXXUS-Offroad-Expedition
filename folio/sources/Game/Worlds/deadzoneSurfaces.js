import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, color, cross, dFdx, dFdy, float, Fn, If, mix, normalGeometry, normalize, normalWorldGeometry, positionGeometry, positionWorld, property, reflect, smoothstep, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { pictures, sendPicture, wildGround } from '../World/Wild.js'
import { soaked } from '../World/Wet.js'
import { loadPicture } from '../utilities/picture.js'
import { mirror } from './deadzoneLight.js'

/**
 * What the Dead Zone is made of: fractured asphalt, broken rock, old concrete and rusted steel. Each is a picture of its colour and one of its
 * relief (how it leans, and how high it lies), made by scripts/deadtextures.py. They are only loaded for this map
 */
const picture = (name, linear = false) => Object.assign(new THREE.Texture(), { flipY: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4, colorSpace: linear ? THREE.NoColorSpace : THREE.SRGBColorSpace, userData: { name } })
// Metres of one side of a picture, and how far its relief leans at most
const KINDS = { road: [ 14, 0.55 ], rock: [ 9, 0.85 ], concrete: [ 6, 0.5 ], steel: [ 3, 0.35 ], slate: [ 3.4, 1 ] }
export const surfaces = Object.fromEntries(Object.entries(KINDS).map(([ name, [ size, lean ] ]) => [ name, { size, lean, colour: picture(`${name}-colour`), relief: picture(`${name}-relief`, true) } ]))
let loading = null
export const loadSurfaces = () => loading ??= Promise.all(Object.values(surfaces).flatMap(({ colour, relief }) => [ colour, relief ]).map(async (item) =>
{
    const { isMobile } = Game.getInstance().quality
    item.anisotropy = isMobile ? 2 : 6
    item.image = await loadPicture(`terrain/dead-${item.userData.name}${isMobile ? '-small' : ''}.webp?cb=1`)
    item.needsUpdate = true
    await sendPicture(item)
})).catch((error) => { loading = null; throw error })

// How the surface looks here, for the light. Written by the colour of the ground
const lean = property('vec3', 'deadzoneLean')

// A lamp shows what stands up against it: the light of the map has no direction of its own, here it gets one
const getRelief = (n, from, flat, most) => { const way = from.sub(positionWorld).normalize(); return n.dot(way).sub(flat.dot(way)).mul(most).add(1).clamp(0.15, 2.6) }

export const getGroundLight = (soil) =>
{
    const { lighting } = Game.getInstance(), up = vec3(0, 1, 0)
    const warm = vec3(1, 0.5, 0.17).mul(soil.w.mul(soil.w.mul(0.5).add(0.5)).mul(6)).mul(lean.y.mul(1.5).sub(0.42).clamp(0.2, 1.1)).mul(normalWorldGeometry.y.smoothstep(0.3, 0.85).mul(0.75).add(0.25))
    return { litNode: lean, beamNode: lighting.ownNode.mul(getRelief(lean, lighting.lampPosition, up, 3.2)).add(warm) }
}

/**
 * The ground of a wood in late autumn, the rock the road was cut from, and the road: plates of tar with open cracks between them, holes down to the
 * gravel, water where it has sunk, mud and leaves from both sides
 */
export const getDeadGround = ({ p, away, soil, side, colours }) => Fn(() =>
{
    const { quality: { isMobile } } = Game.getInstance(), { road, rock } = surfaces
    const far = texture(pictures.detail, p.mul(0.0437).add(0.37)).rgb.toVar(), near = texture(pictures.detail, p.mul(0.43)).rgb.toVar()
    const result = vec3(0).toVar(), n = side.toVar(), shine = vec3(0).toVar()
    // Rock where it is steep, earth and leaves on its ledges
    const wall = smoothstep(0.84, 0.7, side.y.add(near.r.sub(0.5).mul(0.14)).add(far.g.sub(0.45).mul(0.16))).max(soil.z.sub(0.55).mul(2.4).mul(smoothstep(0.95, 0.85, side.y))).clamp(0, 1).toVar()
    If(wall.lessThan(0.99), () =>
    {
        result.assign(wildGround({ p, away, wet: soil.x, stone: float(0), sand: float(0), colours, side }))
        // Stones and roots show in the light of the lamps
        n.xz.addAssign(near.rb.sub(0.5).mul(0.34))
        const mud = soil.x.smoothstep(0.35, 0.9).mul(away.smoothstep(5.4, 2.6)).toVar(), low = far.b.mul(0.7).add(near.g.mul(0.4)).toVar(), pool = low.smoothstep(0.5, 0.6).mul(away.smoothstep(6.5, 4)).mul(soaked.smoothstep(0.1, 0.6)).toVar()
        result.mulAssign(mud.max(pool).mul(0.42).oneMinus())
        n.assign(mix(n, side, pool))
        shine.assign(vec3(mud.mul(0.35).max(pool.mul(0.9)).add(soaked.mul(0.07)), near.g.sub(0.5).mul(pool.oneMinus()), near.r.sub(0.5).mul(pool.oneMinus())))
        // Where the road is of earth, the wheels have pressed two ruts into it. Their walls are trodden mud, and the rain stands in the deeper places
        const lane = away.add(far.r.sub(0.45).mul(0.9)).toVar(), rut = lane.sub(1.15).div(0.46).pow(2).negate().exp().mul(soil.y.smoothstep(0.62, 0.4)).toVar()
        If(rut.greaterThan(0.02), () =>
        {
            const bar = p.x.add(p.y).mul(17).sin().mul(p.x.sub(p.y).mul(17).sin()).mul(0.5).add(0.5), full = rut.add(far.b.mul(0.9)).add(near.g.mul(0.22)).smoothstep(1.16, 1.24).mul(soaked.smoothstep(0.05, 0.5)).toVar()
            result.mulAssign(rut.mul(bar.mul(0.2).add(0.52)).oneMinus())
            result.assign(mix(result, result.mul(0.4).add(vec3(0.004, 0.006, 0.007)), full))
            n.xz.addAssign(vec2(bar.sub(0.5), near.g.sub(0.5)).mul(rut).mul(0.7).mul(full.oneMinus()))
            n.assign(mix(n, side, full))
            shine.assign(mix(shine, vec3(full.mul(1.1).max(rut.mul(0.34)), bar.sub(0.5).mul(full.oneMinus()).mul(0.8), near.g.sub(0.5).mul(full.oneMinus())), rut))
        })
    })
    If(wall.greaterThan(0.01), () =>
    {
        const isX = side.x.abs().add(near.r.sub(0.4).mul(0.5)).add(far.b.sub(0.55).mul(0.7)).greaterThan(side.z.abs()), flat = side.y.add(near.g.sub(0.45).mul(0.5)).add(far.r.sub(0.45).mul(0.35)).greaterThan(0.84), at = flat.select(p, isX.select(positionWorld.zy, positionWorld.xy.add(3.7))).div(rock.size).toVar()
        at.mulAssign(0.62)
        const tone = mix(texture(rock.colour, at).rgb, texture(rock.colour, at).bias(5).rgb, 0.4).toVar(), cut = texture(rock.relief, at).rgb.toVar(), wide = texture(rock.relief, at.mul(0.27).add(0.31)).rgb.toVar()
        const slope = cut.xy.sub(0.5).mul(1.9).add(wide.xy.sub(0.5).mul(2.1)).toVar()
        const stone = normalize(side.sub(flat.select(vec3(slope.x, 0, slope.y), isX.select(vec3(0, slope.y, slope.x), vec3(slope.x, slope.y, 0))))).toVar()
        tone.mulAssign(wide.z.smoothstep(0.1, 0.6).mul(0.7).add(0.34)).mulAssign(far.b.mul(0.6).add(0.5)).mulAssign(vec3(0.86, 0.84, 0.8))
        // Moss and needles lie on what looks up, water runs down in lines
        const shelf = smoothstep(0.72, 0.94, stone.y.add(near.g.sub(0.5).mul(0.5)))
        tone.assign(mix(tone, mix(vec3(0.05, 0.062, 0.022), vec3(0.1, 0.08, 0.05), near.r), shelf.mul(0.5)))
        const run = texture(pictures.detail, vec2(isX.select(p.y, p.x).mul(0.11), positionWorld.y.mul(0.012))).r.smoothstep(0.5, 0.7).toVar()
        tone.mulAssign(run.mul(0.4).oneMinus())
        result.assign(mix(result, tone, wall))
        n.assign(mix(n, stone, wall))
        shine.assign(mix(shine, vec3(run.mul(0.5).add(0.16).mul(soaked.max(0.4)), 0, 0), wall))
    })
    const there = away.smoothstep(7.4, 5.2).mul(soil.y.smoothstep(0.5, 0.72)).toVar()
    If(there.greaterThan(0.01), () =>
    {
        const at = p.div(road.size).toVar(), tone = texture(road.colour, at).rgb.toVar(), cut = texture(road.relief, at).rgb.toVar()
        // A road of plates: they end along their cracks, not along a line. In the middle and at the sides some are gone altogether
        const edge = away.add(far.r.sub(0.45).mul(2.2)).add(cut.z.sub(0.5).mul(1.8)), left = edge.smoothstep(4.75, 4.5).mul(soil.y.smoothstep(0.55, 0.75)).toVar()
        left.mulAssign(far.g.mul(0.75).add(near.r.mul(0.16)).add(cut.z.oneMinus().mul(0.16)).smoothstep(0.7, 0.64))
        // Nothing repeats where one sees far: wide patches, and the paths of the wheels, smooth and dark
        const path = away.sub(1.05).div(0.5).pow(2).negate().exp().toVar()
        tone.assign(tone.mul(tone).mul(2.2).add(tone.mul(0.3)))
        tone.mulAssign(far.b.mul(0.8).add(0.42)).mulAssign(path.mul(0.2).oneMinus())
        // No light reaches the bottom of a crack, and the rim of a plate is worn pale
        tone.mulAssign(cut.z.smoothstep(0.02, 0.36).mul(0.72).add(0.28)).mulAssign(cut.z.smoothstep(0.55, 0.85).mul(0.25).add(1))
        const slope = cut.xy.sub(0.5).mul(1.5).toVar()
        // What is left of the white line at both edges, and the repairs: a strip of younger tar here and there
        const worn = near.b.mul(0.7).add(cut.z.mul(0.5)).smoothstep(0.58, 0.78), line = smoothstep(0.11, 0.05, away.sub(3.72).abs()).mul(far.r.smoothstep(0.24, 0.4)).mul(worn)
        tone.assign(mix(tone, vec3(0.27, 0.275, 0.26), line.mul(0.8)))
        const patch = texture(pictures.detail, p.mul(0.0123).add(0.11)).g.smoothstep(0.52, 0.535).toVar()
        tone.assign(mix(tone, vec3(0.03, 0.031, 0.034).mul(near.g.mul(0.7).add(0.65)), patch.mul(0.6)))
        // Mud that the wheels brought, in two bands with the marks of the tyres, and what ran in from the sides
        const tread = p.x.add(p.y).mul(21).sin().mul(p.x.sub(p.y).mul(21).sin()).mul(0.5).add(0.5), brought = far.r.mul(0.8).add(near.r.mul(0.35)).smoothstep(0.55, 0.78).mul(path.mul(0.75).add(away.smoothstep(2.9, 4.4).mul(0.9)).add(0.08)).clamp(0, 1).toVar()
        brought.mulAssign(cut.z.smoothstep(0.75, 0.45))
        tone.assign(mix(tone, mix(vec3(0.052, 0.042, 0.033), vec3(0.11, 0.088, 0.068), near.g.mul(0.8).add(tread.mul(0.25))), brought.mul(0.85)))
        // Leaves that the rain washed together
        tone.assign(mix(tone, mix(color(colours.litter[0]), color(colours.litter[1]), near.r.mul(near.r)), far.r.mul(0.55).add(near.r.mul(0.6)).smoothstep(0.78, 0.9).mul(0.65)))
        // Water finds the lowest places first: the line of a pool is that of the plates below it
        const level = far.b.mul(1.9).add(away.smoothstep(2, 4.6).mul(0.2)).add(path.mul(0.1)).add(soaked.mul(0.16)).sub(1.43).toVar(), deep = level.sub(cut.z.sub(0.36).mul(0.8)).sub(near.r.mul(0.07)).toVar(), pool = deep.smoothstep(0.0, 0.07).toVar()
        // Around a pool the tar is soaked, on the crown of a plate the wind has dried it
        const wet = soaked.max(0.62).toVar(), damp = deep.smoothstep(- 0.55, 0.02).mul(0.8).add(path.mul(0.12)).add(near.r.sub(0.4).mul(0.35)).clamp(0, 1).toVar()
        tone.mulAssign(wet.mul(damp.mul(0.5).add(0.12)).oneMinus())
        tone.assign(mix(tone, tone.mul(0.34).add(vec3(0.004, 0.006, 0.007)), pool.mul(deep.smoothstep(0, 0.25).mul(0.5).add(0.5))))
        slope.mulAssign(pool.oneMinus())
        result.assign(mix(result, tone, left))
        n.assign(mix(n, normalize(vec3(side.x.sub(slope.x), side.y, side.z.sub(slope.y))), left))
        shine.assign(mix(shine, vec3(pool.mul(1.2).max(damp.mul(damp).mul(0.4).add(0.05)).mul(wet), slope.x.mul(2.4), slope.y.mul(2.4)), left))
    })
    lean.assign(isMobile ? mix(side, n, 0.7).normalize() : n.normalize())
    mirror.assign(shine)
    return result
})()

/**
 * All that people built in the Dead Zone. The parts of scripts/landmarks.py say by their place in the picture of strips what they are of: 2 is concrete, 4 iron
 * and steel, 6 rock, and those get the surface of that, laid on from the side they look to. Anything below 1 is a strip as on the other maps
 */
export const getDeadMaterial = (strips, night, moss) =>
{
    const { lighting, fog, quality: { isMobile } } = Game.getInstance(), { rock, concrete, steel } = surfaces
    const own = attribute('color', 'vec4').rgb, more = attribute('color_1', 'vec4'), side = varying(normalWorldGeometry).normalize(), p = varying(positionGeometry), flat = varying(normalGeometry), place = uv()
    const look = property('vec3', 'deadzoneSolid'), gloss = property('float', 'deadzoneGloss'), grime = property('float', 'deadzoneGrime')
    const colorNode = Fn(() =>
    {
        const kind = place.y.mul(0.5).add(0.01).floor().toVar(), isX = flat.x.abs().greaterThan(flat.z.abs()), at = flat.y.abs().greaterThan(0.72).select(p.xz, isX.select(p.zy, p.xy)).toVar()
        const result = vec3(0).toVar(), slope = vec2(0).toVar(), wet = soaked.max(0.55).toVar(), lie = side.y.smoothstep(0.55, 0.85).toVar()
        const spot = texture(pictures.detail, at.mul(0.083).add(0.21)).rgb.toVar(), grow = float(0).toVar(), path = at.toVar()
        gloss.assign(0.1)
        grime.assign(1)
        If(kind.lessThan(0.5), () =>
        {
            const strip = texture(strips, place).toVar()
            result.assign(own.mul(strip.z.mul(1.35).add(0.28)))
            grime.assign(strip.z.mul(0.8).add(0.35).mul(spot.r.mul(0.9).add(0.5)))
            slope.assign(strip.xy.sub(0.5).mul(1.2))
            path.assign(place)
            // A dark pane, black water, glass: what is as dark as that shines
            gloss.assign(own.x.add(own.y).add(own.z).smoothstep(0.16, 0.05).mul(0.8).add(0.12))
        }).ElseIf(kind.lessThan(1.5), () =>
        {
            const q = at.div(concrete.size).toVar(), tone = texture(concrete.colour, q).rgb.toVar(), cut = texture(concrete.relief, q).rgb.toVar()
            result.assign(own.mul(1.45).mul(tone.div(vec3(0.222, 0.225, 0.199)).pow(vec3(1.35))))
            slope.assign(cut.xy.sub(0.5).mul(1.25))
            // Rain of thirty years ran down it, black below every edge, brown where iron lies in it
            const run = texture(pictures.detail, vec2(at.x.mul(0.105).add(spot.b.mul(0.03)), at.y.mul(0.013))).rgb.toVar(), down = lie.oneMinus()
            result.mulAssign(run.r.smoothstep(0.4, 0.66).mul(down).mul(spot.g.smoothstep(0.3, 0.65)).mul(0.36).oneMinus())
            result.assign(mix(result, vec3(0.105, 0.05, 0.022).mul(tone.g.mul(3).add(0.3)), run.b.smoothstep(0.56, 0.7).mul(spot.r.smoothstep(0.4, 0.62)).mul(down).mul(0.72)))
            result.mulAssign(spot.b.mul(0.55).add(0.68))
            grow.assign(spot.g.smoothstep(0.42, 0.6))
            gloss.assign(run.r.smoothstep(0.4, 0.6).mul(0.16).add(0.1))
        }).ElseIf(kind.lessThan(2.5), () =>
        {
            const q = at.div(steel.size).toVar(), tone = texture(steel.colour, q).rgb.toVar(), cut = texture(steel.relief, q).rgb.toVar()
            // Paint is left where the rust has not come through
            const light = tone.g.div(0.36), rust = cut.z.add(spot.r.sub(0.42).mul(1.5)).add(more.a.oneMinus().mul(0.3)).smoothstep(0.2, 0.55).toVar()
            result.assign(mix(own.mul(light.mul(0.55).add(0.5)), mix(vec3(0.1, 0.038, 0.016), vec3(0.235, 0.088, 0.03), tone.r.mul(1.5).mul(spot.b.add(0.35)).clamp(0, 1)).mul(more.a.mul(0.75).add(0.25)), rust.mul(0.9)))
            slope.assign(cut.xy.sub(0.5).mul(0.9))
            gloss.assign(rust.oneMinus().mul(0.34).add(0.12))
        }).Else(() =>
        {
            const q = at.div(rock.size).mul(1.3).toVar(), tone = texture(rock.colour, q).rgb.toVar(), cut = texture(rock.relief, q).rgb.toVar()
            result.assign(own.mul(tone.div(0.12).mul(0.95).add(0.14)))
            slope.assign(cut.xy.sub(0.5).mul(1.6))
            grow.assign(spot.g.smoothstep(0.4, 0.6))
            gloss.assign(0.22)
        })
        const n = side.toVar()
        if(!isMobile)
        {
            const across = dFdx(positionWorld).toVar(), down = dFdy(positionWorld).toVar(), a = dFdx(path).toVar(), b = dFdy(path).toVar(), first = cross(down, n).toVar(), second = cross(n, across).toVar()
            const u = first.mul(a.x).add(second.mul(b.x)).toVar(), v = first.mul(a.y).add(second.mul(b.y)).toVar(), size = u.dot(u).max(v.dot(v)).max(1e-9).inverseSqrt()
            n.assign(n.sub(u.mul(size).mul(slope.x)).sub(v.mul(size).mul(slope.y)).normalize())
        }
        else
            result.mulAssign(slope.y.mul(- 0.55).add(1))
        result.assign(mix(result, moss.mul(more.a.mul(0.6).add(0.4)).mul(spot.r.add(0.4)), lie.mul(more.g.mul(1.3)).mul(grow.mul(0.7).add(0.3)).clamp(0, 1)))
        result.mulAssign(wet.mul(more.r.mul(0.5).add(0.5)).mul(0.34).oneMinus())
        gloss.mulAssign(wet)
        look.assign(n)
        return mix(result, result.mul(vec3(0.42, 0.44, 0.5)), more.b.mul(night.oneMinus()))
    })()
    // Lamps show its shape: what looks away from them stays dark
    const facing = (from) => look.dot(from.sub(positionWorld).normalize()).mul(0.95).add(0.14).clamp(0.03, 1.1)
    const beamNode = lighting.ownNode.mul(facing(lighting.lampPosition)).add(lighting.beamNode.sub(lighting.ownNode).max(0).mul(facing(lighting.workPosition)).mul(1.5))
    const shineNode = Fn(() =>
    {
        const eye = positionWorld.sub(cameraPosition).normalize().toVar(), edge = eye.dot(look).negate().clamp(0, 1).oneMinus().pow(3).toVar(), back = reflect(eye, look).toVar()
        const warm = lighting.workPosition.sub(positionWorld).toVar(), far = warm.length().toVar(), hit = back.dot(warm.div(far)).clamp(0, 1).pow(26).mul(far.smoothstep(19, 3)).mul(lighting.workPower)
        return fog.plain.mul(edge.mul(0.9).add(0.05)).mul(back.y.smoothstep(- 0.2, 0.7)).add(vec3(1, 0.5, 0.17).mul(hit).mul(0.5)).mul(gloss)
    })()
    const material = new MeshDefaultMaterial({ hasWater: false, hasLightBounce: false, colorNode, normalNode: side, litNode: look, beamNode, shineNode }), seen = material.outputNode
    // Lamps and windows are lit from inside
    material.outputNode = Fn(() =>
    {
        const result = vec4(seen).toVar()
        return vec4(result.rgb.add(own.mul(more.b).mul(more.b.greaterThan(0.9).select(1, grime)).mul(night.mul(1.5).add(0.12)).mul(fog.strength.oneMinus())), result.a)
    })()
    return material
}

/**
 * What lies across the road to climb over: fractured slate instead of the brown earth of the other maps. Only the surface, the shape and what the
 * wheels feel stay. It is laid out in the world, so no two of them show the same cracks
 */
let slate = null
export const getSlateMaterial = () =>
{
    if(slate)
        return slate
    const { lighting, fog } = Game.getInstance(), { size, colour, relief } = surfaces.slate
    const side = varying(normalWorldGeometry).normalize(), high = varying(positionGeometry.y), look = property('vec3', 'deadzoneSlate'), gloss = property('float', 'deadzoneSlateGloss')
    const colorNode = Fn(() =>
    {
        const p = positionWorld, n = side.toVar(), isTop = n.y.greaterThan(0.6), isX = n.x.abs().greaterThan(n.z.abs())
        const at = isTop.select(p.xz, isX.select(p.zy, p.xy)).div(size).toVar(), along = isTop.or(isX.not()).select(vec3(1, 0, 0), vec3(0, 0, 1)), down = isTop.select(vec3(0, 0, 1), vec3(0, 1, 0))
        const tone = texture(colour, at).rgb.toVar(), cut = texture(relief, at).rgb.toVar(), spot = texture(pictures.detail, p.xz.mul(0.19)).rgb.toVar(), lean = cut.xy.sub(0.5).mul(2.4).toVar()
        const rough = texture(pictures.detail, p.xz.mul(0.61).add(0.3)).rgb.toVar(), low = high.add(spot.g.sub(0.5).mul(0.34)).add(rough.r.sub(0.5).mul(0.3)).toVar()
        const result = tone.mul(attribute('tint', 'vec3').y.mul(0.6).add(0.3)).mul(spot.r.mul(1.3).add(0.3)).mul(1.15).toVar()
        // Cracks are deep and hold water. Some pieces have broken away and lean another way
        result.mulAssign(tone.g.smoothstep(0.012, 0.05).mul(0.75).add(0.25))
        lean.addAssign(rough.gb.sub(0.5).mul(0.9).add(spot.br.sub(0.5).mul(0.8)))
        // The mud of the track lies on its foot, in an uneven line, black with water above that
        const mud = low.smoothstep(0.15, 0.07).toVar()
        result.mulAssign(low.smoothstep(0.34, 0.12).mul(0.45).oneMinus())
        result.assign(mix(result, vec3(0.05, 0.041, 0.031).mul(rough.b.add(0.5)), mud))
        n.assign(n.sub(along.mul(lean.x)).sub(down.mul(lean.y)).normalize())
        look.assign(n)
        gloss.assign(cut.z.smoothstep(0.75, 0.25).mul(0.75).add(0.2).mul(soaked.max(0.6)).mul(spot.b.add(0.4)).mul(mud.mul(0.6).oneMinus()))
        return result
    })()
    const facing = from => look.dot(from.sub(positionWorld).normalize()).mul(0.95).add(0.14).clamp(0.03, 1.1)
    const beamNode = lighting.ownNode.mul(facing(lighting.lampPosition)).add(lighting.beamNode.sub(lighting.ownNode).max(0).mul(facing(lighting.workPosition)).mul(1.5))
    const shineNode = Fn(() =>
    {
        const eye = positionWorld.sub(cameraPosition).normalize().toVar(), edge = eye.dot(look).negate().clamp(0, 1).oneMinus().pow(3).toVar(), back = reflect(eye, look).toVar()
        const warm = lighting.workPosition.sub(positionWorld).toVar(), far = warm.length().toVar(), hit = back.dot(warm.div(far)).clamp(0, 1).pow(22).mul(far.smoothstep(19, 3)).mul(lighting.workPower)
        return fog.plain.mul(edge.mul(0.9).add(0.06)).mul(back.y.smoothstep(- 0.2, 0.7)).add(vec3(1, 0.5, 0.17).mul(hit).mul(0.6)).mul(gloss)
    })()
    return slate = new MeshDefaultMaterial({ hasWater: false, hasLightBounce: false, colorNode, normalNode: side, litNode: look, beamNode, shineNode })
}

// The ground is never as even as the foot of a shape: a rim that goes on down into it, so that nothing floats. Nothing above the ground is changed
export const addFoot = (geometry, deep = 0.3) =>
{
    const { position } = geometry.attributes, lowest = Array.from({ length: position.count }, (_, i) => position.getY(i)).reduce((a, b) => Math.min(a, b)), edges = []
    for(let i = 0; i < position.count; i += 3)
        for(const [ a, b ] of [ [ 0, 1 ], [ 1, 2 ], [ 2, 0 ] ])
            if([ a, b ].every(k => position.getY(i + k) < lowest + 0.001))
                edges.push([ i + a, i + b ])
    const rim = new THREE.BufferGeometry()
    for(const [ name, { array, itemSize, normalized } ] of Object.entries(geometry.attributes))
    {
        const more = new array.constructor(array.length + edges.length * 6 * itemSize)
        more.set(array)
        edges.flatMap(([ a, b ]) => [ b, a, a, b, a, b ]).forEach((from, k) =>
        {
            const isLow = [ 2, 4, 5 ].includes(k % 6), x = position.getX(from), z = position.getZ(from), far = Math.hypot(x, z) || 1
            for(let n = 0; n < itemSize; n++)
                more[array.length + k * itemSize + n] = name === 'position' && isLow ? [ x * 1.06, lowest - deep, z * 1.06 ][n] : name === 'normal' ? [ x / far * 0.9, 0.43, z / far * 0.9 ][n] : array[from * itemSize + n]
        })
        rim.setAttribute(name, new THREE.BufferAttribute(more, itemSize, normalized))
    }
    return rim
}
