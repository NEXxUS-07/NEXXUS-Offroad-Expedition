import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import places from '../../data/underbody.json'
import { getUnderMaterial, old, RADIUS, soil } from './Cars.js'
import { aim, getStretch, swing } from './underbody-math.js'
import { drop } from '../utilities/drop.js'

const VERSION = 1
const KEPT = 1                          // Of these models, beside the one in use
const SEEN = [ 'underbody', 'wheel' ]   // The views that come near enough
export const SOILS = { peak: '#75695a', amazon: '#5e4128', safari: '#9a6b3c', redrock: '#94472b', japan: '#5a4838', deadzone: '#453d35' }
const RATIO = 4                         // A shaft turns faster than its wheels. Whole, so that it doesn't jump when a wheel is around
const PITMAN = 0.14                     // Metres of the arm below the steering box

/**
 * What is below the car that is driven, from scripts/underbody.py: axles, dampers, springs, links, steering, shafts and brakes. One mesh
 * with a bone for each part, one draw. Nothing is simulated here: the bones follow the hubs, the turn of the wheels and their roll as
 * Truck.js has them. Springs, leaves and hoses hang between two bones, so they bend and their wire stays as thick as it is
 */
export class Underbody
{
    constructor(truck)
    {
        this.game = Game.getInstance()
        this.truck = truck
        this.kept = new Map()
        this.coming = new Map()
        this.item = null
        this.matrix = new THREE.Matrix4()
        this.a = new THREE.Vector3()
        this.b = new THREE.Vector3()
        this.c = new THREE.Vector3()
    }

    get isWanted()
    {
        const { chase } = this.game.view
        return this.truck.isOn && SEEN.includes(chase.carView) && chase.active && !chase.isDrone
    }

    // In a quiet moment. Nothing waits for it: until it is there, or when it doesn't come, the simple parts of the car are seen
    load(name)
    {
        if(this.kept.has(name) || !places[name])
            return Promise.resolve(this.kept.get(name))
        if(!this.coming.has(name))
            this.coming.set(name, this.game.resourcesLoader.load([ [ 'model', `vehicle/under/${name}.glb?cb=${VERSION}`, 'gltf' ] ]).then(({ model }) =>
            {
                const item = this.build(name, model.scene)
                this.kept.set(name, item)
                this.evict(name)
                return item
            }).catch((error) => { console.warn(`The underside of ${name} did not load`, error.message); this.missing = name }).finally(() => { this.coming.delete(name) }))
        return this.coming.get(name)
    }

    evict(last)
    {
        for(const [ name, item ] of [ ...this.kept ])
            if(this.kept.size > KEPT + 1 && item !== this.item && name !== last && name !== this.truck.name)
            {
                this.kept.delete(name)
                drop(item.mesh)
                item.mesh.skeleton.dispose()
            }
    }

    build(name, scene)
    {
        const spot = places[name], bones = new Map(), parts = [], x = spot.axle, low = spot.shaftF[0][1] + 0.05
        const bone = (key) => bones.get(key) ?? bones.set(key, bones.size).get(key)
        bone('frame'); bone('axleF'); bone('axleR')
        // "weigh" gives the second bone and how much it holds a point
        const add = (part, key, isMirrored = false, weigh = null) =>
        {
            const { geometry } = scene.getObjectByName(part)
            parts.push({ geometry, first: bone(key), isMirrored, weigh })
        }
        add('fixed', 'frame')
        add('front', 'axleF')
        add('rear', 'axleR')
        add('soft', 'frame', false, (px, py, pz) =>
        {
            const end = px > 0 ? 1 : 2
            // A leaf is held in its middle and gives way towards its ends, a hose from one end to the other
            if(spot.leaf && px < 0 && Math.abs(pz) > spot.leaf - 0.09 && Math.abs(pz) < spot.leaf + 0.09)
            {
                const t = Math.min(1, Math.abs(px + x) / 0.71)
                return [ end, 1 - t * t ]
            }
            return [ end, Math.min(1, Math.max(0, (low + 0.06 - py) / (low + 0.06 - RADIUS - 0.14))) ]
        })
        for(const [ side, isLeft ] of [ [ 'L', true ], [ 'R', false ] ])
        {
            // Made for the left side
            add('knuckle', `hubF${side}`, !isLeft)
            add('bearing', `hubR${side}`, !isLeft)
            add('disc', `discF${side}`, !isLeft)
            add('disc', `discR${side}`, !isLeft)
            for(const end of [ 'F', 'R' ])
            {
                add(`sleeve${end}`, `sleeve${end}${side}`)
                add(`stick${end}`, `stick${end}${side}`)
                for(const key of [ 'low', 'high', 'radius' ])
                    if(spot[key + end])
                        add(key + end, `${key}${end}${side}`)
                const coil = spot[`coil${end}`]
                if(coil)
                {
                    const [ cx, cy, foot, top ] = coil
                    parts.push({ geometry: scene.getObjectByName(`coil${end}`).geometry, first: 0, isMirrored: false, move: [ cx, foot, isLeft ? - cy : cy ], weigh: (px, py) => [ end === 'F' ? 1 : 2, Math.min(1, Math.max(0, 1 - (py - foot) / (top - foot))) ] })
                }
            }
        }
        for(const key of [ 'trackF', 'trackR', 'drag', 'tie', 'shaftF', 'shaftR' ])
            spot[key] && add(key, key)
        add('pitman', 'pitman')

        const count = parts.reduce((sum, { geometry }) => sum + geometry.attributes.position.count, 0), indices = parts.reduce((sum, { geometry }) => sum + geometry.index.count, 0)
        const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), ink = new Uint8Array(count * 4), look = new Uint8Array(count * 4), skin = new Uint8Array(count * 4), weight = new Float32Array(count * 4), index = new Uint32Array(indices)
        let v = 0, t = 0
        for(const { geometry, first, isMirrored, weigh, move = [ 0, 0, 0 ] } of parts)
        {
            const { position: p, normal: n, color, color_1: shade } = geometry.attributes, flip = isMirrored ? - 1 : 1, from = geometry.index
            for(let i = 0; i < p.count; i++)
            {
                const at = v + i, px = p.getX(i) + move[0], py = p.getY(i) + move[1], pz = p.getZ(i) * flip + move[2]
                // Number by number: a list for each point held up the ride for a moment when a car came
                position[at * 3] = px
                position[at * 3 + 1] = py
                position[at * 3 + 2] = pz
                normal[at * 3] = n.getX(i)
                normal[at * 3 + 1] = n.getY(i)
                normal[at * 3 + 2] = n.getZ(i) * flip
                ink[at * 4] = Math.round(color.getX(i) * 255)
                ink[at * 4 + 1] = Math.round(color.getY(i) * 255)
                ink[at * 4 + 2] = Math.round(color.getZ(i) * 255)
                look[at * 4] = Math.round(shade.getX(i) * 255)
                look[at * 4 + 1] = Math.round(shade.getY(i) * 255)
                look[at * 4 + 2] = Math.round(shade.getZ(i) * 255)
                look[at * 4 + 3] = Math.round(shade.getW(i) * 255)
                const held = weigh?.(px, py, pz)
                skin[at * 4] = first
                skin[at * 4 + 1] = held ? held[0] : first
                weight[at * 4] = held ? 1 - held[1] : 1
                weight[at * 4 + 1] = held ? held[1] : 0
            }
            for(let i = 0; i < from.count; i += 3)
            {
                index[t + i] = v + from.getX(i)
                index[t + i + 1] = v + from.getX(i + (isMirrored ? 2 : 1))
                index[t + i + 2] = v + from.getX(i + (isMirrored ? 1 : 2))
            }
            v += p.count
            t += from.count
        }
        scene.traverse(({ geometry }) => { geometry?.dispose() })
        const geometry = new THREE.BufferGeometry()
        geometry.setIndex(new THREE.BufferAttribute(index, 1))
        geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
        geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
        geometry.setAttribute('ink', new THREE.BufferAttribute(ink, 4, true))
        geometry.setAttribute('look', new THREE.BufferAttribute(look, 4, true))
        geometry.setAttribute('skinIndex', new THREE.BufferAttribute(skin, 4))
        geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4))
        const mesh = new THREE.SkinnedMesh(geometry, this.material ??= getUnderMaterial())
        // The bones are places in the car, not in the world: far from the middle of the map a float is too coarse for a bolt
        const list = [ ...bones.keys() ].map(() => Object.assign(new THREE.Bone(), { matrixAutoUpdate: false, matrixWorldAutoUpdate: false }))
        mesh.bindMode = THREE.DetachedBindMode
        mesh.bind(new THREE.Skeleton(list, list.map(() => new THREE.Matrix4())), new THREE.Matrix4())
        mesh.frustumCulled = false
        mesh.visible = false
        this.truck.group.add(mesh)
        return { name, spot, mesh, triangles: indices / 3, at: (key) => list[bones.get(key)]?.matrixWorld }
    }

    // After Truck.js has placed the body and the wheels
    update()
    {
        const { truck } = this, { name } = truck
        if(truck.isOn && this.asked !== name)
        {
            this.asked = name
            const later = window.requestIdleCallback ?? ((run) => setTimeout(run, 800))
            later(() => { truck.name === name && this.load(name) }, { timeout: 6000 })
        }
        const isWanted = this.isWanted
        if(isWanted && !this.kept.has(name) && this.missing !== name)
            this.load(name)
        const item = isWanted ? this.kept.get(name) ?? null : null
        if(item !== this.item)
        {
            this.item && (this.item.mesh.visible = false)
            this.item = item
            item && (item.mesh.visible = true)
            soil.value.set(SOILS[this.game.world.trail?.map.name] ?? SOILS.peak)
            this.evict(name)
        }
        old.value = item ? 1 : 0
        item && this.pose(item)
    }

    pose({ spot, at })
    {
        const { truck, matrix, a, b } = this, { body, wheels } = truck, holders = wheels.map(({ parent }) => parent)
        body.updateMatrix()
        at('frame').copy(body.matrix)
        // An axle: up and down with the middle of its hubs, and it leans with them
        for(const [ key, i ] of [ [ 'axleF', 0 ], [ 'axleR', 2 ] ])
            at(key).makeTranslation(0, (holders[i].position.y + holders[i + 1].position.y) / 2, 0).multiply(matrix.makeRotationX(Math.atan2(holders[i + 1].position.y - holders[i].position.y, 2 * holders[i].position.z))).multiply(matrix.makeTranslation(0, - RADIUS, 0))
        const ends = [ [ 'FR', 0 ], [ 'FL', 1 ], [ 'RR', 2 ], [ 'RL', 3 ] ]
        for(const [ key, i ] of ends)
        {
            holders[i].updateMatrix()
            at(`hub${key}`).copy(holders[i].matrix)
            at(`disc${key}`).copy(holders[i].matrix).multiply(matrix.makeRotationZ(wheels[i].userData.roll))
        }
        const bar = (key, from, to, isStiff = false) =>
        {
            const goal = at(key)
            aim(goal, from, to)
            // Bars keep their length but for the last bit that a real one takes from its rubber
            return isStiff ? goal : goal.multiply(matrix.makeScale(getStretch(from, to, spot, key), 1, 1))
        }
        for(const [ side, way ] of [ [ 'L', 1 ], [ 'R', - 1 ] ])
            for(const end of [ 'F', 'R' ])
                for(const key of [ 'damper', 'low', 'high', 'radius' ])
                {
                    const place = spot[key + end]
                    if(!place)
                        continue
                    const from = a.set(place[0][0], place[0][1], place[0][2] * way).applyMatrix4(at('frame')), to = b.set(place[1][0], place[1][1], place[1][2] * way).applyMatrix4(at(`axle${end}`))
                    if(key === 'damper')
                    {
                        // One slides in the other
                        bar(`stick${end}${side}`, from, to, true)
                        bar(`sleeve${end}${side}`, to, from, true)
                    }
                    else
                        bar(`${key}${end}${side}`, from, to)
                }
        for(const end of [ 'F', 'R' ])
        {
            const track = spot[`track${end}`]
            track && bar(`track${end}`, a.fromArray(track[0]).applyMatrix4(at('frame')), b.fromArray(track[1]).applyMatrix4(at(`axle${end}`)))
            const shaft = spot[`shaft${end}`], i = end === 'F' ? 0 : 2
            bar(`shaft${end}`, a.fromArray(shaft[0]).applyMatrix4(at('frame')), b.fromArray(shaft[1]).applyMatrix4(at(`axle${end}`))).multiply(matrix.makeRotationX((wheels[i].userData.roll + wheels[i + 1].userData.roll) * RATIO / 2 * (end === 'F' ? - 1 : 1)))
        }
        // The steering: the long rod ties both knuckles together, the other one goes to the arm of the box
        const track = holders[0].position.z, onHub = (out, [ x, y, z ], i) => out.set(x - spot.axle, y - RADIUS, z - (i ? - 1 : 1) * track).applyMatrix4(holders[i].matrix)
        bar('tie', onHub(a, spot.tie[0], 1), onHub(b, spot.tie[1], 0))
        const [ x, y, z ] = spot.drag[0], turn = swing(holders[0].rotation.y, spot.drag[1][0] - spot.axle, PITMAN)
        at('pitman').copy(at('frame')).multiply(matrix.makeTranslation(x - PITMAN, y, z)).multiply(matrix.makeRotationY(turn))
        bar('drag', a.set(PITMAN, 0, 0).applyMatrix4(at('pitman')), onHub(b, spot.drag[1], 0))
    }
}
