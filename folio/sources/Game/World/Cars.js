import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { attribute, cameraPosition, color, float, Fn, mix, normalLocal, normalWorld, positionLocal, positionWorld, reflect, smoothstep, step, texture, uniform, vec2, vec3 } from 'three/tsl'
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

const VERSION = 3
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
    return { body: painted(mergeGeometries([ car.body, ...LOOSE.map(part => car[part]) ]), paint), wheel: painted(car.wheel.clone(), paint), mirrored: painted(car.mirrored.clone(), paint) }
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
// Mud that is still wet: dark, and it shines. 0 to 1. And where the wheels are, for what they throw into the arches
export const damp = uniform(0)
export const arch = uniform(1.3)
// The simple axles and springs of the car itself are left out where the ones of Underbody.js are seen: 1
export const old = uniform(0)
// While one sits in the car that is driven, its shell is left out around the seat: behind the windscreen, in front of "box.x", above
// "box.z". Bonnet, bed and wheels stay, its shadow too. For the others nothing changes: only the material with axles asks
export const inside = { isOn: uniform(0), box: uniform(new THREE.Vector4()), glass: uniform(new THREE.Vector4()), dirt }
const getShell = () => Fn(() =>
{
    const { x, y } = positionLocal, { isOn, box, glass } = inside
    const pane = mix(glass.x, glass.z, y.sub(glass.y).div(glass.w.sub(glass.y).max(0.01)).clamp(0, 1.2))
    // What stands on the roof reaches over the glass
    const isAbove = step(glass.w.sub(0.02), y).mul(step(x, glass.x.add(0.25)))
    return isOn.mul(step(box.x, x)).mul(step(box.z, y)).mul(step(x, pane.add(0.03)).max(isAbove)).oneMinus()
})()
export const paint = uniform(new THREE.Color(PAINTS[0]))
export const getInk = () => { const ink = attribute('ink', 'vec4'); return mix(ink.rgb.max(0).pow(2.2), paint, ink.a.step(0.5)) }

// What lies on the road, for the light and the mud below the car: see Underbody.js
export const soil = uniform(new THREE.Color('#8a7a66'))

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
export const getCarMaterial = (positionNode = null, hasShell = false) =>
{
    if(material && !positionNode)
        return material
    const { fog, lighting } = Game.getInstance()
    const look = attribute('look', 'vec4'), gloss = look.x, metal = look.y, open = look.z
    const spots = texture(pictures.detail, positionLocal.xy.mul(0.23).add(positionLocal.z.mul(0.11))).rg
    const low = smoothstep(1.55, 0.5, positionLocal.y), grain = texture(pictures.detail, positionLocal.xz.mul(1.7).add(positionLocal.y.mul(1.3))).rg
    // Never one brown coat: the sills are covered, the doors to the middle, the bonnet and the roof only get drops, the glass still less
    const isGlass = smoothstep(0.965, 0.99, gloss).mul(attribute('ink', 'vec4').a.step(0.5).oneMinus())
    const cover = smoothstep(0.42, 0.68, spots.g.mul(0.3).add(grain.r.mul(0.16)).add(low.mul(low).mul(0.5)).add(dirt.mul(0.4)).sub(0.2).sub(isGlass.mul(0.1))).mul(smoothstep(0, 0.12, dirt)).mul(0.93)
    // Dust lies on the sills and on what looks up. What the tyres throw hangs around the arches, first and thickest, in splashes
    const around = vec2(positionLocal.x.abs().sub(arch), positionLocal.y.sub(0.5)).length()
    const thrown = smoothstep(1.02, 0.5, around).mul(smoothstep(0.25, 0.55, positionLocal.z.abs()))
    const mud = smoothstep(0.4, 0.62, spots.r.mul(0.5).add(grain.r.mul(0.3)).add(thrown.mul(dirt.mul(0.75).add(0.1))).sub(0.12)).mul(thrown).mul(smoothstep(0.1, 0.4, dirt)).toVar()
    const dust = low.mul(low).mul(0.55).add(normalLocal.y.max(0).mul(0.3)).add(0.08).mul(grain.g.mul(0.5).add(0.5)).mul(dirt.mul(2.4).min(1)).mul(0.62).toVar()
    const n = normalWorld, view = cameraPosition.sub(positionWorld).normalize(), mirrored = reflect(view.negate(), n)
    const facing = n.dot(view).clamp(0, 1), edge = facing.oneMinus().pow(5)
    // The lacquer shows the land: the ground below, a dark line of trees and rocks at the horizon, the sky that gets darker above
    const hills = texture(pictures.detail, vec2(mirrored.x.div(mirrored.z.abs().add(0.35)).mul(0.028), mirrored.y.mul(0.02).add(0.37))).g.sub(0.5).mul(0.2)
    const ridge = mirrored.y.sub(hills).toVar()
    const sky = mix(soil.mul(0.34), mix(fog.color.mul(0.3), mix(fog.color.mul(1.05), fog.color.mul(vec3(0.5, 0.63, 0.86)), mirrored.y.smoothstep(0.2, 0.95)), ridge.smoothstep(0.02, 0.17)), ridge.smoothstep(- 0.12, 0.03))
    const sun = mirrored.dot(lighting.directionUniform).max(0), isPaint = attribute('ink', 'vec4').a.step(0.5)
    let ink = getInk()
    const floor = hasShell ? step(normalLocal.y, - 0.55).mul(step(positionLocal.y, 1.12)).mul(step(positionLocal.z.abs(), 0.74)) : float(0)
    // Nobody paints a floor from below: undercoat
    if(hasShell)
        ink = mix(ink, color('#17181a'), floor.mul(attribute('ink', 'vec4').a.step(0.5)))
    // Paint in layers: flakes that are lighter towards the eye and deeper at the side, and lacquer above. Rubber and black plastic are matt, grey where they are worn
    const isMatt = smoothstep(0.62, 0.4, gloss).mul(metal.oneMinus()).mul(isPaint.oneMinus())
    ink = mix(ink.mul(mix(float(1), facing.mul(0.5).add(0.68).mul(grain.r.sub(0.5).mul(0.1).add(1)), isPaint)), ink.add(facing.oneMinus().pow(3).mul(0.05)).mul(grain.g.mul(0.7).add(0.68)), isMatt)
    const clean = cover.max(mud).oneMinus().mul(dust.mul(0.85).oneMinus()).toVar(), wet = mud.mul(damp)
    const mirror = mix(vec3(edge.mul(0.62).add(0.042)), ink, metal.mul(0.8))
    let shine = sky.mul(mirror).mul(gloss.mul(gloss)).add(sun.pow(gloss.mul(110).add(8)).mul(gloss.pow(3)).mul(1.5)).add(sun.pow(420).mul(gloss.pow(6)).mul(3)).mul(clean).add(sky.mul(edge.mul(0.6).add(0.07)).add(sun.pow(40).mul(0.35)).mul(wet)).mul(open.mul(0.7).add(0.3)).mul(floor.mul(0.9).oneMinus())
    let base = mix(ink.mul(metal.mul(0.45).oneMinus()), mix(color('#4a3422'), color('#7a5b3c'), spots.g), cover)
    base = mix(mix(base, soil.mul(1.05), dust), soil.mul(spots.g.mul(0.35).add(0.38)).mul(damp.mul(0.45).oneMinus()), mud).mul(open.mul(0.8).add(0.2))
    // From the seat the bonnet is right in front of the eyes: less flat colour, more of the sky in its paint
    if(hasShell)
    {
        const near = inside.isOn, coat = edge.mul(0.2).add(0.018).mul(gloss).mul(clean).mul(near), high = mirrored.y.smoothstep(0, 0.7)
        base = base.mul(mix(float(1), high.mul(0.1).add(0.66), near))
        shine = shine.mul(near.mul(0.6).oneMinus()).add(fog.color.mul(mix(float(0.75), float(1.35), high)).mul(coat))
    }
    const made = new MeshDefaultMaterial({ colorNode: (positionNode && !hasShell ? base.mul(old.mul(1.1).add(1)) : base).add(shine).add(ink.mul(look.w).mul(clean).mul(1.2)), hasWater: false, ...positionNode && hasShell ? { alphaNode: getShell() } : {} })
    if(positionNode)
        made.positionNode = positionNode
    else
        material = made
    return made
}
