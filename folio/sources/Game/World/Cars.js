import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { attribute, cameraPosition, color, float, Fn, If, mix, modelWorldMatrix, modelWorldMatrixInverse, normalLocal, normalWorld, positionLocal, positionWorld, reflect, smoothstep, step, texture, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { pictures } from './Wild.js'
import { CARS } from '../../data/offroad.js'

/**
 * Cars of the off-road game, from scripts/models.py: with all details for the garage, light for the ride, lighter for the others.
 * They stand on y = 0, forward is +x. "ink" is the colour (sRGB, alpha: how much of it is paint), "look" is gloss, metal, shade, light
 */
export const RADIUS = 0.46
// The bike is drawn 1.2 times as big as a real one, for the camera. Next to it the cars need the same
export const SIZE = 1.3
export const getWheels = (name) => { const [ x, z ] = CARS[name].place; return [ [ x, z ], [ x, - z ], [ - x, z ], [ - x, - z ] ] }
export const PAINTS = [ '#c9301c', '#e39a1b', '#2766a8', '#4a6b35', '#dcd8cd', '#3a3e44', '#aab2ba' ]
export const LOOSE = [ 'bar', 'load', 'spare' ]         // Tear off in this order

const VERSION = 6
const loads = new Map()
const cars = {}

// "kind" is '' for the ride, '-far' for the others and '-studio' for the garage
const load = (names, kind) => Promise.all(names.map((name) =>
{
    const key = name + kind
    if(!loads.has(key))
        loads.set(key, Game.getInstance().resourcesLoader.load([ [ 'car', `vehicle/${key}.glb?cb=${VERSION}`, 'gltf' ] ]).then(({ car }) =>
        {
            const parts = cars[key] = {}
            for(const part of [ 'body', 'wheel', ...LOOSE ])
            {
                const { index, attributes } = car.scene.getObjectByName(part).geometry
                const geometry = parts[part] = new THREE.BufferGeometry()
                geometry.setIndex(index)
                geometry.setAttribute('position', attributes.position)
                geometry.setAttribute('normal', attributes.normal)
                geometry.setAttribute('ink', attributes.color)
                geometry.setAttribute('look', attributes.color_1)
            }
            parts.body.userData.room = getRoom(parts.body)
            parts.mirrored = parts.wheel.clone().rotateY(Math.PI)       // Its outer side looks to +z
        }).catch((error) => { loads.delete(key); throw error }))
    return loads.get(key)
}))
// The one that is driven, and the others from far
export const loadCars = (name) => Promise.all([ load([ name ], ''), load(Object.keys(CARS), '-far') ])
export const loadLightCar = (name) => load([ name ], '-far')
export const loadStudioCar = (name) => load([ name ], '-studio')

export const getCar = (name, kind = '') => cars[name + kind]

// Stands in until the files are there, with the same attributes
export const getEmpty = () =>
{
    const geometry = new THREE.BoxGeometry(0.01, 0.01, 0.01), { count } = geometry.attributes.position
    geometry.deleteAttribute('uv')
    for(const name of [ 'ink', 'look' ])
        geometry.setAttribute(name, new THREE.BufferAttribute(new Uint8Array(count * 4), 4, true))
    return geometry
}

const painted = (geometry, paint) =>
{
    const { ink } = geometry.attributes, c = new THREE.Color(paint).getHex()
    for(let i = 0; i < ink.count; i++)
        if(ink.array[i * 4 + 3] > 127)
            ink.array.set([ c >> 16 & 255, c >> 8 & 255, c & 255, 0 ], i * 4)
    return geometry
}

// For the others: the body and two kinds of wheels, see OtherCar.js
export const buildParts = (paint = PAINTS[0], name = 'ridge', isFine = false) =>
{
    const car = isFine && getCar(name) || getCar(name, '-far')
    if(!car)
        return { body: getEmpty(), wheel: getEmpty(), mirrored: getEmpty() }
    return { room: car.body.userData.room, body: painted(mergeGeometries([ car.body, ...LOOSE.map(part => car[part]) ]), paint), wheel: painted(car.wheel.clone(), paint), mirrored: painted(car.mirrored.clone(), paint) }
}

// In one piece and with its own paint, standing. "height" is that of the ground
export const buildTruck = (paint = PAINTS[0], name = 'ridge', height = 0) =>
{
    const car = getCar(name, '-far')
    if(!car)
        return getEmpty()
    const geometry = mergeGeometries([ car.body, ...LOOSE.map(part => car[part]), ...getWheels(name).map(([ x, z ]) => (z > 0 ? car.wheel : car.mirrored).clone().translate(x, RADIUS, z)) ])
    return painted(geometry, paint).scale(SIZE, SIZE, SIZE).translate(0, height, 0)
}

/**
 * A tyre under load. Metal doesn't bend: only the rubber between the rim and the ground gives way, on the side where it stands, and
 * bulges there. "flat" is how far it is pressed in, "roll" how far the wheel has turned, "foot" the way to the ground
 */
const RIM = 0.6
const each = (read) => uniform(0).onObjectUpdate(({ object }) => read(object.userData) ?? 0)
export const getTyrePosition = () => Fn(() =>
{
    const flat = each(({ flat }) => flat), roll = each(({ roll }) => roll), foot = each(({ foot }) => foot)
    const p = positionLocal.toVar(), rim = RADIUS * RIM
    // Down, as the wheel itself sees it while it turns
    const angle = foot.sub(roll).sub(Math.PI / 2).toVar(), down = vec2(angle.cos(), angle.sin()).toVar(), side = vec2(down.y.negate(), down.x).toVar()
    const high = p.xy.dot(down).toVar(), wide = p.xy.dot(side).toVar()
    const edge = wide.mul(wide).oneMinus().add(RADIUS * RADIUS - 1).max(rim * rim).sqrt().toVar(), ground = flat.oneMinus().mul(RADIUS)
    const k = high.sub(rim).div(edge.sub(rim).max(0.001)).clamp(0, 1).toVar(), pressed = edge.sub(ground).max(0).toVar()
    const isRubber = p.xy.length().greaterThan(rim).and(high.greaterThan(rim))
    const give = isRubber.select(k.mul(pressed), 0)
    const bulge = isRubber.select(k.mul(k.oneMinus()).mul(4).mul(pressed).mul(1.1), 0)
    return vec3(p.xy.sub(down.mul(give)), p.z.add(p.z.sign().mul(bulge)))
})()

export const dirt = uniform(0.08)
// On the whole car, 0 to 1 each: mud, dust, snow, and how much of what lies open the rain has washed. See data/coat.js. Next to it how warm the bonnet is
export const cover = uniform(new THREE.Vector4(0.04, 0.05, 0, 0)), bonnet = uniform(0)
// Mud that is still wet: dark, and it shines. 0 to 1. And where the wheels are, for what they throw into the arches
export const damp = uniform(0)
export const arch = uniform(1.3)
// The simple axles and springs of the car itself are left out where the ones of Underbody.js are seen: 1
export const old = uniform(0)
// While one sits in the car that is driven, its shell is left out around the seat: behind the windscreen, in front of "box.x", above
// "box.z". Bonnet, bed and wheels stay, its shadow too. For the others nothing changes: only the material with axles asks
export const inside = { isOn: uniform(0), clear: uniform(0), box: uniform(new THREE.Vector4()), glass: uniform(new THREE.Vector4()), dirt }
const getShell = () => Fn(() =>
{
    const { x, y } = positionLocal, { isOn, box, glass } = inside
    const pane = mix(glass.x, glass.z, y.sub(glass.y).div(glass.w.sub(glass.y).max(0.01)).clamp(0, 1.2))
    // What stands on the roof reaches over the glass
    const isAbove = step(glass.w.sub(0.02), y).mul(step(x, glass.x.add(0.25)))
    return isOn.mul(step(box.x, x)).mul(step(box.z, y)).mul(step(x, pane.add(0.03)).max(isAbove)).oneMinus()
})()
const getHoles = (isOn) => step(0.985, attribute('look', 'vec4').x).mul(attribute('ink', 'vec4').a.step(0.5).oneMinus()).mul(isOn).oneMinus()
let clear = null
export const getClearMaterial = () => clear ??= getCarMaterial(null, false, true)
export const paint = uniform(new THREE.Color(PAINTS[0]))
export const getInk = () => { const ink = attribute('ink', 'vec4'); return mix(ink.rgb.max(0).pow(2.2), paint, ink.a.step(0.5)) }

/**
 * The panes are clear: behind each of them one looks into the cabin and out of the other side. There is one material and one draw, so the way
 * of the eye is followed here, through a room as large as the panes around it, with the seats and the wheel in it. What the file has painted
 * on the glass stays for cars that don't say where their panes are. "room" of a mesh: { low, high }, see getRoom()
 */
const getRoom = ({ attributes: { position, ink, look } }) =>
{
    const low = new THREE.Vector3(9, 9, 9), high = new THREE.Vector3(- 9, - 9, - 9), point = new THREE.Vector3()
    for(let i = 0; i < position.count; i++)
        if(look.array[i * 4] > 252 && ink.array[i * 4 + 3] < 128)
        {
            point.fromBufferAttribute(position, i)
            low.min(point)
            high.max(point)
        }
    return high.x > low.x ? { low, high } : null
}
const NOWHERE = new THREE.Vector3()
const roomSide = (side) => uniform(new THREE.Vector3()).onObjectUpdate(({ object }) => object.userData.room?.[side] ?? NOWHERE)
const getCabin = (behind, own, around = null) =>
{
    const low = roomSide('low'), high = roomSide('high')
    return Fn(() =>
    {
        const result = vec3(own).toVar()
        If(behind.greaterThan(0.5).and(high.y.greaterThan(0.5)), () =>
        {
            const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz, way = positionLocal.sub(eye).normalize().toVar(), belt = low.y.add(0.05)
            const floor = low.y.sub(0.62), least = vec3(low.x.sub(0.02), floor, low.z.sub(0.02)).toVar(), most = vec3(high.x.add(0.02), high.y.add(0.03), high.z.add(0.02)).toVar()
            const from = positionLocal.clamp(least, most).toVar(), one = way.abs().max(0.0001).mul(way.sign().add(0.0001).sign()).reciprocal().toVar()
            const ends = way.sign().mul(most.sub(least)).add(most.add(least)).mul(0.5).sub(from).mul(one).toVar(), far = ends.x.min(ends.y).min(ends.z).max(0).toVar(), hit = from.add(way.mul(far)).toVar()
            // Out of the panes on the other side: the land and the sky. Between them the pillars, below them the doors
            const across = step(ends.z, ends.x.min(ends.y)), along = step(ends.x, ends.z.min(ends.y)).mul(across.oneMinus())
            const middle = low.x.add(high.x).mul(0.5), pillar = hit.x.sub(middle).abs().smoothstep(0.035, 0.05).mul(hit.x.smoothstep(low.x.add(0.05), low.x.add(0.07))).mul(hit.x.smoothstep(high.x.sub(0.26), high.x.sub(0.28)))
            const isOpen = hit.y.smoothstep(belt, belt.add(0.02)).mul(hit.y.smoothstep(high.y.sub(0.02), high.y.sub(0.05))).mul(across.mul(pillar).add(along.mul(hit.z.abs().smoothstep(high.z.sub(0.08), high.z.sub(0.11)))))
            const high2 = way.y, world = Game.getInstance().fog.color
            const outside = around ?? mix(soil.mul(0.75), mix(world, world.mul(vec3(0.72, 0.82, 0.98)), high2.smoothstep(0.1, 0.7)), high2.smoothstep(- 0.1, 0.02))
            const roof = step(ends.y, ends.x.min(ends.z)).mul(step(0, way.y)), inner = mix(vec3(0.075, 0.07, 0.066).mul(hit.y.sub(floor).mul(0.8).add(0.45)), vec3(0.2, 0.195, 0.185), roof).toVar()
            inner.assign(mix(inner, outside, isOpen))
            // Two seats with their head rests, a bench behind them in a long car, the dashboard: boxes, the nearest one counts
            const depth = far.toVar(), side = high.z.mul(0.47), seat = high.x.sub(1.02)
            const add = (middleX, middleY, middleZ, x, y, z, tone) =>
            {
                const to = vec3(middleX, middleY, middleZ).sub(from), size = vec3(x, y, z).mul(one.abs()), into = to.mul(one).sub(size), out = to.mul(one).add(size)
                const near = into.x.max(into.y).max(into.z).toVar(), isHit = near.lessThan(out.x.min(out.y).min(out.z)).and(near.greaterThan(0)).and(near.lessThan(depth))
                If(isHit, () =>
                {
                    const at = from.add(way.mul(near))
                    depth.assign(near)
                    inner.assign(tone.mul(at.y.sub(floor).mul(0.75).add(0.4)).mul(into.x.greaterThan(into.y.max(into.z)).select(0.85, 1.15)))
                })
            }
            const cloth = vec3(0.17, 0.125, 0.1)
            for(const way of [ - 1, 1 ])
            {
                add(seat, belt.sub(0.12), side.mul(way), 0.08, 0.27, 0.2, cloth)
                add(seat.sub(0.03), belt.add(0.225), side.mul(way), 0.05, 0.07, 0.11, cloth.mul(0.8))
            }
            add(high.x.sub(0.14), belt.sub(0.1), float(0), 0.2, 0.12, high.z, vec3(0.06, 0.057, 0.055))
            // The wheel: a ring that leans towards the driver
            const lean = vec3(0.88, - 0.47, 0), hub = vec3(high.x.sub(0.46), belt.add(0.01), side.negate()), reach = hub.sub(from).dot(lean).div(way.dot(lean)).toVar(), ring = from.add(way.mul(reach)).sub(hub).length()
            If(reach.greaterThan(0).and(reach.lessThan(depth)).and(ring.sub(0.165).abs().lessThan(0.016)), () => { inner.assign(vec3(0.045)) })
            // A little green and dark, as car glass is
            result.assign(inner.mul(vec3(0.8, 0.86, 0.83)))
        })
        return result
    })()
}

// The colours of a car with clear panes, for a room with a light of its own: "around" is what one sees behind them
export const getClearInk = (around) => { const ink = attribute('ink', 'vec4'); return getCabin(smoothstep(0.965, 0.99, attribute('look', 'vec4').x).mul(ink.a.step(0.5).oneMinus()), getInk(), around) }

// What lies on the road, for the light and the mud below the car: see Underbody.js
export const soil = uniform(new THREE.Color('#8a7a66'))
// 1 in the night of the Dead Zone: there the sky is the only light, blue and weak, and every lamp is seen in the wet paint
export const gloom = uniform(0)

/**
 * Metal below a car. No sun gets there: the light comes in flat from all sides and from the road, and what is polished shows a bright
 * strip where the outside is. Mud from the road first, grease where it runs out
 */
export const getUnderMaterial = () =>
{
    const { fog } = Game.getInstance(), look = attribute('look', 'vec4'), gloss = look.x, metal = look.y, open = look.z
    const spots = texture(pictures.detail, positionLocal.xy.mul(0.61).add(positionLocal.z.mul(0.37))).rg, fine = texture(pictures.detail, positionLocal.xz.mul(2.3).add(positionLocal.y)).g
    const n = normalWorld, view = cameraPosition.sub(positionWorld).normalize(), mirrored = reflect(view.negate(), n), ink = attribute('ink', 'vec4').rgb.max(0).pow(2.2)
    const road = soil, day = fog.color
    // What looks forward and down is hit by what the tyres throw
    const cover = smoothstep(0.36, 0.7, spots.g.mul(0.6).add(fine.mul(0.2)).add(normalLocal.y.negate().max(0).mul(0.12)).add(dirt.mul(0.55)).sub(0.12)).mul(0.85).mul(mix(float(1), float(0.35), step(0.8, gloss)))
    const worn = mix(ink, ink.mul(fine.mul(0.6).add(0.62)), metal.mul(0.6).add(0.4)), base = mix(worn, road.mul(spots.g.mul(0.5).add(0.6)), cover)
    const side = n.y.abs().oneMinus(), light = mix(day.mul(0.16), road.mul(1.1).add(day.mul(0.24)), n.y.mul(- 0.5).add(0.5)).add(day.mul(side).mul(0.5)).mul(open.mul(open).mul(0.85).add(0.15))
    // Outside is a strip at the height of the eyes. Above it the floor, below it the road in the shade of the car
    const strip = smoothstep(- 0.16, - 0.02, mirrored.y).mul(smoothstep(0.42, 0.08, mirrored.y)), edge = n.dot(view).clamp(0, 1).oneMinus().pow(4)
    const mirror = mix(vec3(edge.mul(0.5).add(0.045)), ink.max(0.12), metal), shine = mix(road.mul(0.3).mul(step(mirrored.y, 0)), day.mul(1.25), strip).mul(mirror).mul(gloss).mul(cover.mul(0.85).oneMinus()).mul(open)
    return new MeshDefaultMaterial({ colorNode: base.mul(light).mul(1.55).add(shine), hasWater: false, hasLightBounce: false, hasCoreShadows: false, hasDropShadows: false })
}

let material = null
// "positionNode" is for the car that is driven, whose axles move: a second material, with the same paint
// "isClear": the panes are cut out, real glass and a real cabin are behind them, see Driver.js
// How the glass of a lamp bends the light, and how dark the bowl is there
export const getLens = (close) =>
{
    const wave = (at, size) => at.div(size).fract().sub(0.5).mul(2), across = wave(positionLocal.z, 0.0125), up = wave(positionLocal.y, 0.046)
    return { turn: modelWorldMatrix.mul(vec4(0, up.mul(0.55), across.mul(0.6), 0)).xyz.mul(close), deep: mix(float(0.62), across.abs().oneMinus().mul(0.45).add(0.3).mul(up.mul(0.25).add(0.8)), close) }
}

export const getCarMaterial = (positionNode = null, hasShell = false, isClear = false) =>
{
    if(material && !positionNode && !isClear)
        return material
    const { fog, lighting } = Game.getInstance()
    const look = attribute('look', 'vec4'), gloss = look.x, metal = look.y, open = look.z
    const spots = texture(pictures.detail, positionLocal.xy.mul(0.23).add(positionLocal.z.mul(0.11))).rg
    const low = smoothstep(1.55, 0.5, positionLocal.y), grain = texture(pictures.detail, positionLocal.xz.mul(1.7).add(positionLocal.y.mul(1.3))).rg
    // Never one brown coat: the sills are covered, the doors to the middle, the bonnet and the roof only get drops, the glass still less
    const isGlass = smoothstep(0.965, 0.99, gloss).mul(attribute('ink', 'vec4').a.step(0.5).oneMinus())
    // Rain and spray reach what is open and looks up
    const { x: mudded, y: dusty, z: snowy, w: washed } = cover, open2 = open.smoothstep(0.35, 0.8).mul(normalLocal.y.max(0).mul(0.75).add(0.25)), rinsed = washed.mul(open2).oneMinus().toVar()
    const film = smoothstep(0.42, 0.68, spots.g.mul(0.3).add(grain.r.mul(0.16)).add(low.mul(low).mul(0.5)).add(mudded.mul(0.4)).sub(0.2).sub(isGlass.mul(0.1))).mul(smoothstep(0, 0.12, mudded)).mul(0.93).mul(rinsed)
    // Dust lies on the sills and on what looks up. What the tyres throw hangs around the arches, first and thickest, in splashes
    const around = vec2(positionLocal.x.abs().sub(arch), positionLocal.y.sub(0.5)).length()
    const thrown = smoothstep(1.02, 0.5, around).mul(smoothstep(0.25, 0.55, positionLocal.z.abs()))
    const mud = smoothstep(0.4, 0.62, spots.r.mul(0.5).add(grain.r.mul(0.3)).add(thrown.mul(mudded.mul(0.75).add(0.1))).sub(0.12)).mul(thrown).mul(smoothstep(0.1, 0.4, mudded)).toVar()
    // Out of the wind it stays: in every corner, and on the back where the air turns behind the car
    const lee = open.smoothstep(0.85, 0.3).mul(0.6).add(normalLocal.x.negate().smoothstep(0.4, 0.9).mul(positionLocal.x.smoothstep(- 1, - 1.5)).mul(0.9))
    const dust = low.mul(low).mul(0.55).add(normalLocal.y.max(0).mul(0.3)).add(lee).add(0.08).min(1).mul(grain.g.mul(0.5).add(0.5)).mul(dusty.mul(1.6).min(1)).mul(0.95).mul(rinsed).mul(isGlass.mul(0.6).oneMinus()).toVar()
    // Snow lies on what is level, never on glass or lamps. Over a warm engine it goes first
    const isLamp = look.w.step(0.02), hot = positionLocal.x.smoothstep(0.25, 0.7).mul(positionLocal.y.smoothstep(1.62, 1.4)).mul(bonnet)
    const snow = smoothstep(0.42, 0.6, spots.g.mul(0.3).add(grain.r.mul(0.2)).add(snowy.mul(0.85)).sub(hot.mul(0.85)).sub(0.08)).mul(normalWorld.y.smoothstep(0.55, 0.8)).mul(positionLocal.y.smoothstep(0.85, 1)).mul(smoothstep(0.02, 0.15, snowy)).mul(isGlass.oneMinus()).mul(isLamp.oneMinus()).mul(open.smoothstep(0.2, 0.45)).toVar()
    // Lacquer is never as flat as glass: it runs a little while it dries, and what is mirrored in it runs with it
    const isPaint = attribute('ink', 'vec4').a.step(0.5), peel = grain.sub(0.5).mul(isPaint).mul(0.022)
    // The glass of a lamp is fluted, and behind it lies a polished bowl: both bend what one sees in it. From afar it is one bright disc again
    const close = cameraPosition.sub(positionWorld).length().smoothstep(11, 4), isLens = isLamp.mul(normalLocal.x.abs().smoothstep(0.5, 0.8)), { turn, deep } = getLens(close)
    const n = normalWorld.add(vec3(peel.x, peel.y.mul(0.5), peel.y.negate())).add(turn.mul(isLens)).normalize(), view = cameraPosition.sub(positionWorld).normalize(), mirrored = reflect(view.negate(), n)
    // Some thin parts have a normal that looks away: they are no mirrors for that
    const facing = n.dot(view).abs().clamp(0, 1), edge = facing.oneMinus().pow(5)
    // The lacquer shows the land: the ground below, a dark line of trees and rocks at the horizon, the sky that gets darker above
    const hills = texture(pictures.detail, vec2(mirrored.x.div(mirrored.z.abs().add(0.35)).mul(0.028), mirrored.y.mul(0.02).add(0.37))).g.sub(0.5).mul(0.2)
    const ridge = mirrored.y.sub(hills).toVar()
    const sky = mix(soil.mul(0.34), mix(fog.color.mul(0.3), mix(fog.color.mul(1.05), fog.color.mul(vec3(0.5, 0.63, 0.86)), mirrored.y.smoothstep(0.2, 0.95)), ridge.smoothstep(0.02, 0.17)), ridge.smoothstep(- 0.12, 0.03))
        // Beside a trail stand trees and slopes: only what looks up mirrors the open sky. Without this red doors were chalk in bright mist
        .mul(mirrored.y.smoothstep(0.08, 0.7).mul(0.95).add(0.05))
    const sun = mirrored.dot(lighting.directionUniform).max(0)
    let ink = getCabin(isGlass, getInk())
    const floor = hasShell ? step(normalLocal.y, - 0.55).mul(step(positionLocal.y, 1.12)).mul(step(positionLocal.z.abs(), 0.74)) : float(0)
    // Nobody paints a floor from below: undercoat
    if(hasShell)
        ink = mix(ink, color('#17181a'), floor.mul(attribute('ink', 'vec4').a.step(0.5)))
    // The flakes lie almost level: they catch the sun in a wide soft patch around the sharp one of the lacquer, and single ones sparkle close by
    const near = cameraPosition.sub(positionWorld).length().smoothstep(9, 3), spark = texture(pictures.detail, positionLocal.xy.mul(7.3).add(positionLocal.z.mul(5.1))).r.smoothstep(0.66, 0.8).mul(near)
    const flop = sun.pow(7).mul(spark.mul(0.7).add(0.34))
    // Fine lines of years of washing show only around the sun
    const swirl = texture(pictures.detail, vec2(positionLocal.x.add(positionLocal.z).mul(0.35), positionLocal.y.mul(6.1).add(positionLocal.z.mul(4.7)))).g.smoothstep(0.6, 0.72).mul(sun.pow(26)).mul(isPaint).mul(near).mul(0.16)
    // Paint in layers: flakes that are lighter towards the eye and deeper at the side, and lacquer above. Rubber and black plastic are matt, grey where they are worn
    const isMatt = smoothstep(0.62, 0.4, gloss).mul(metal.oneMinus()).mul(isPaint.oneMinus())
    ink = mix(ink.mul(mix(float(1), facing.mul(0.58).add(0.56).add(flop).mul(grain.r.sub(0.5).mul(0.06).add(1)), isPaint)), ink.add(facing.oneMinus().pow(3).mul(0.05)).mul(grain.g.mul(0.7).add(0.68)), isMatt)
    ink = ink.mul(mix(float(1), deep, isLens))
    const clean = film.max(mud).max(snow).oneMinus().mul(dust.mul(0.85).oneMinus()).toVar(), wet = mud.mul(damp)
    const mirror = mix(vec3(edge.mul(mix(float(0.62), float(0.8), isPaint)).add(mix(float(0.042), float(0.06), isPaint)).add(isLens.mul(0.34))), ink, metal.mul(0.8))
    let shine = sky.mul(mirror).mul(gloss.mul(gloss)).add(sun.pow(gloss.mul(110).add(8)).mul(gloss.pow(3)).mul(1.5)).add(sun.pow(420).mul(gloss.pow(6)).mul(3)).add(swirl).mul(clean).add(sky.mul(edge.mul(0.6).add(0.07)).add(sun.pow(40).mul(0.35)).mul(wet)).mul(open.mul(0.7).add(0.3)).mul(floor.mul(0.9).oneMinus())
    let base = mix(ink.mul(metal.mul(0.45).oneMinus()), mix(color('#4a3422'), color('#7a5b3c'), spots.g), film)
    base = mix(mix(base, soil.mul(1.05), dust), soil.mul(spots.g.mul(0.35).add(0.38)).mul(damp.mul(0.45).oneMinus()), mud)
    base = mix(base, vec3(0.8, 0.85, 0.92).mul(grain.g.mul(0.18).add(0.86)), snow).mul(open.mul(0.8).add(0.2))
    // From the seat the bonnet is right in front of the eyes: less flat colour, more of the sky in its paint
    if(hasShell)
    {
        const near = inside.isOn, coat = edge.mul(0.2).add(0.018).mul(gloss).mul(clean).mul(near), high = mirrored.y.smoothstep(0, 0.7)
        base = base.mul(mix(float(1), high.mul(0.1).add(0.66), near))
        shine = shine.mul(near.mul(0.6).oneMinus()).add(fog.color.mul(mix(float(0.75), float(1.35), high)).mul(coat))
    }
    // Under a blue sky at night red and yellow go dark first. The paint itself stays what it is: all of this is light
    const grey = base.dot(vec3(0.3, 0.5, 0.2)), lampWay = lighting.workPosition.sub(positionWorld).toVar(), lampFar = lampWay.length().toVar()
    base = mix(base, mix(base, vec3(grey), 0.2).mul(vec3(0.36, 0.5, 0.66)), gloom)
    // Drops stand on what the rain reaches, each with a little sky in it
    const drops = texture(pictures.detail, positionLocal.xy.mul(9.7).add(positionLocal.zx.mul(7.9))).g.smoothstep(0.6, 0.7).mul(near).mul(damp).mul(open2.mul(0.7).add(0.3)).mul(gloss).mul(isMatt.oneMinus())
    const glint = mirrored.dot(lampWay.div(lampFar)).max(0), lamp = glint.pow(70).mul(1.6).add(glint.pow(9).mul(0.16)).mul(lampFar.smoothstep(24, 5)).mul(lighting.workPower.mul(0.4)).mul(gloss.mul(gloss)).mul(clean.mul(0.7).add(0.3))
    shine = shine.mul(gloom.mul(0.5).add(1)).add(fog.color.mul(drops.mul(0.55).add(edge.mul(0.35))).add(vec3(1, 0.5, 0.17).mul(lamp.mul(drops.add(1)))).mul(gloom))
    // The road throws its own light up against the sides and the sills. The one of the island has the colour of its ground, whatever map it is
    const lit = base.mul(soil).mul(normalWorld.y.smoothstep(0.35, - 0.8)).mul(positionLocal.y.smoothstep(1.7, 0.4)).mul(0.9)
    const made = new MeshDefaultMaterial({ colorNode: (positionNode && !hasShell ? base.mul(old.mul(1.1).add(1)) : base).add(shine).add(ink.mul(look.w).mul(clean.max(0.6)).mul(1.2)).add(lit), hasWater: false, hasLightBounce: false, ...hasShell || isClear ? { alphaNode: hasShell ? getShell().mul(getHoles(inside.clear)) : getHoles(float(1)) } : {} })
    if(positionNode)
        made.positionNode = positionNode
    else if(!isClear)
        material = made
    return made
}
