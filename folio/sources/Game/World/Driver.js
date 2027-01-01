import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, color, Fn, mix, normalWorld, positionWorld, reflect, uniform, vec3 } from 'three/tsl'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { getGrip, getReachShare, STEERING } from '../../data/cabin.js'
import { Occupant } from '../../data/occupant.js'
import { BONES, getBelt, getHeld, getSeat, pose, SIZES } from '../../data/posture.js'
import { clamp, smoothstep } from '../utilities/maths.js'
import { Warmup } from '../Warmup.js'
import { getIndoors, getMechanicMaterial, Mechanic } from './Mechanic.js'
import { getClearMaterial, inside, soil } from './Cars.js'

const VERSION = 1
const TURNS = [ 0.95, 1.15 ]                    // As in CabinHands.js
const MOVES = [ 'steering_wheel', 'gear_selector', 'accelerator_pedal', 'brake_pedal', 'cushion_driver', 'door_left' ]
const FAR = 45, SIMPLE = 14                     // Metres: from here on nobody sees who sits in there, or how many fingers
const HEAD = /^(head|neck|eye|lid)/, ARMS = /^(upperArm|elbow|lowerArm|hand|finger|thumb|grip)/
const FINE = 4                                  // Pieces of the belt between two of its points
const WIDE = 0.024                              // Half of the belt, in the space of the car
const Z = new THREE.Vector3(0, 0, 1), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0)
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3()
const q = new THREE.Quaternion(), r = new THREE.Quaternion(), s = new THREE.Quaternion()

/**
 * Panes: cut out of the car, and put back as real glass
 */
let glass = null
const getGlassMaterial = () =>
{
    if(glass)
        return glass
    const { fog, lighting } = Game.getInstance(), n = normalWorld, view = cameraPosition.sub(positionWorld).normalize(), mirrored = reflect(view.negate(), n), edge = n.dot(view).abs().clamp(0, 1).oneMinus().pow(4)
    const sky = mix(soil.mul(0.3), fog.color, mirrored.y.smoothstep(- 0.05, 0.12)), sun = mirrored.dot(lighting.directionUniform).max(0).pow(420).mul(2), alpha = edge.mul(0.55).add(0.16)
    glass = new MeshDefaultMaterial({ colorNode: sky.mul(edge.mul(0.9).add(0.28)).mul(vec3(0.85, 0.95, 0.9)).add(sun), alphaNode: alpha.add(sun).min(0.9), transparent: true, depthWrite: false, hasWater: false, hasCoreShadows: false, hasDropShadows: false, hasLightBounce: false, alphaTest: 0 })
    return glass
}
const isPane = ({ ink, look }, i) => look.getX(i) > 0.985 && ink.getW(i) < 0.5
// The triangles of the panes, with the points of the car: a dent moves both
export const getPanes = (geometry) =>
{
    const { index, attributes } = geometry, list = [], made = new THREE.BufferGeometry(), count = index ? index.count : attributes.position.count
    for(let i = 0; i < count; i += 3)
    {
        const one = [ 0, 1, 2 ].map(k => index ? index.getX(i + k) : i + k)
        one.every(at => isPane(attributes, at)) && list.push(...one)
    }
    for(const name of [ 'position', 'normal' ])
        made.setAttribute(name, attributes[name])
    made.setIndex(list)
    return made
}

/**
 * The cabin as one sees it from outside: world/vehicle/interior/<car>-room.glb, one mesh with a bone for each part that moves
 */
const rooms = new Map()
let paint = null
const getRoomMaterial = () =>
{
    if(paint)
        return paint
    const ink = attribute('color', 'vec4'), base = ink.rgb.max(0).pow(2.2), made = paint = new MeshDefaultMaterial({ colorNode: base.mul(ink.a.mul(1.15).add(0.3)), hasWater: false, hasLightBounce: false }), output = made.outputNode
    made.outputNode = Fn(() => { const result = output.toVar(); result.rgb.addAssign(getIndoors(base, ink.a.mul(2.4).add(0.25).min(1.3))); return result })()
    return made
}
// The lining of the doors must not stand out through their metal (the Ridge Crawler: by 7 mm): half the width of the body there
const METAL = { ridge: 0.695 }
const joinRoom = (scene, metal = Infinity) =>
{
    const root = scene.getObjectByName('room_root'), nodes = root.children, names = [ 'static', ...MOVES ], count = nodes.reduce((sum, { geometry }) => sum + geometry.attributes.position.count, 0), geometry = new THREE.BufferGeometry()
    const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), ink = new Uint8Array(count * 4), bone = new Uint8Array(count * 4), weight = new Uint8Array(count * 4), index = []
    let at = 0
    for(const { name, position: { x: aside }, geometry: { attributes, index: own } } of nodes)
    {
        const middle = - root.position.z - aside
        for(let i = 0; i < attributes.position.count; i++)
        {
            for(let k = 0; k < 3; k++)
            {
                position[(at + i) * 3 + k] = attributes.position.getComponent(i, k)
                normal[(at + i) * 3 + k] = attributes.normal.getComponent(i, k)
            }
            const side = position[(at + i) * 3] - middle
            if(Math.abs(side) > metal && Math.abs(side) < metal + 0.045)
                position[(at + i) * 3] = middle + Math.sign(side) * metal
            for(let k = 0; k < 4; k++)
                ink[(at + i) * 4 + k] = Math.round(attributes.color.getComponent(i, k) * 255)
            bone[(at + i) * 4] = Math.max(0, names.indexOf(name))
            weight[(at + i) * 4] = 255
        }
        for(let i = 0; i < own.count; i++)
            index.push(own.getX(i) + at)
        at += attributes.position.count
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(ink, 4, true))
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(bone, 4))
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true))
    geometry.setIndex(index)
    return { geometry, root: { position: root.position.clone(), quaternion: root.quaternion.clone() }, bones: names.map(name => { const node = nodes.find(node => node.name === name); return { name, position: node?.position.clone() ?? new THREE.Vector3(), quaternion: node?.quaternion.clone() ?? new THREE.Quaternion() } }) }
}
const loadRoom = (name) =>
{
    if(!rooms.has(name))
    {
        const { resourcesLoader } = Game.getInstance(), file = `vehicle/interior/${name}-room.glb?cb=${VERSION}`
        // Joined it is kept here: the file itself is of no more use
        rooms.set(name, resourcesLoader.load([ [ 'model', file, 'gltf' ] ]).then(({ model }) => joinRoom(model.scene, METAL[name])).catch((error) => { rooms.delete(name); throw error }).finally(() => { resourcesLoader.cache.delete(file) }))
    }
    return rooms.get(name)
}

// Everything somebody in the seat of this car needs, before the drive is seen
export const loadSeat = (name) => Promise.all([ Mechanic.load(), loadRoom(name) ])

// Which triangles belong to the head and which to the arms, once for each piece of the figure: from the seat they are not drawn
const cuts = new WeakMap()
const getCut = (mesh) =>
{
    const { geometry, skeleton } = mesh
    if(!cuts.has(geometry))
    {
        const { skinIndex, skinWeight } = geometry.attributes, { index } = geometry, isOwn = skeleton.bones.map(({ name }) => HEAD.test(name) || ARMS.test(name)), list = [], made = new THREE.BufferGeometry()
        const isAway = (i) => { let sum = 0; for(let k = 0; k < 4; k++) isOwn[skinIndex.getComponent(i, k)] && (sum += skinWeight.getComponent(i, k)); return sum > 0.5 }
        for(let i = 0; i < index.count; i += 3)
            [ 0, 1, 2 ].some(k => isAway(index.getX(i + k))) || list.push(index.getX(i), index.getX(i + 1), index.getX(i + 2))
        for(const name in geometry.attributes)
            made.setAttribute(name, geometry.attributes[name])
        made.setIndex(list)
        cuts.set(geometry, made)
    }
    return cuts.get(geometry)
}

let webbing = null
const getWebbing = () => webbing ??= new MeshDefaultMaterial({ colorNode: color('#26282b').mul(attribute('across', 'float').mul(60).sin().mul(0.12).add(1)), side: THREE.DoubleSide, hasWater: false, hasLightBounce: false })

/**
 * Somebody in the seat of a car, with the cabin around: "parent" is its body, "own" when it is the car that is driven here. Everything hangs on
 * the car and follows it, nothing of it is in the physics
 */
export class Seated
{
    constructor(name, parent, own = false)
    {
        this.game = Game.getInstance()
        this.name = name
        this.parent = parent
        this.own = own
        this.seat = getSeat(name)
        this.group = new THREE.Group()
        this.group.name = 'driver'
        this.group.visible = false
        this.isInside = false
        this.isReady = false
        this.worn = 1
        this.state = { turned: 0, held: [ 0, 0 ], gas: 0, brake: 0, reach: 0, chest: [ 0, 0, 0 ], look: [ 0, 0 ], breath: 0, blink: 0 }
        this.grips = [ 0, 0 ]
        // Late files of a car that is gone are thrown away
        this.coming = loadSeat(name).then(([ model, room ]) =>
        {
            if(this.isGone)
                return
            this.build(model, room)
            this.isReady = true
            parent.add(this.group)
        })
        this.coming.catch((error) => { console.warn('The driver did not load:', error.message) })
    }

    build(model, room)
    {
        const bones = room.bones.map(({ name, position, quaternion }) => { const bone = new THREE.Bone(); bone.name = name; bone.position.copy(position); bone.quaternion.copy(quaternion); return bone })
        const mesh = this.room = new THREE.SkinnedMesh(room.geometry, getRoomMaterial()), frame = new THREE.Group()
        frame.position.copy(room.root.position)
        frame.quaternion.copy(room.root.quaternion)
        frame.add(...bones, mesh)
        mesh.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4())
        mesh.frustumCulled = false
        mesh.receiveShadow = true
        this.parts = Object.fromEntries(room.bones.map(({ name, quaternion }, i) => [ name, { bone: bones[i], rest: quaternion } ]))
        this.frame = frame

        this.figure = clone(model.scene)
        this.figure.scale.setScalar(this.seat.size)
        this.meshes = [ [], [] ]
        this.bones = {}
        this.figure.traverse((child) =>
        {
            if(!child.isSkinnedMesh)
            {
                this.bones[child.name] = child
                return
            }
            const isLite = child.name.startsWith('mechanic_lite')
            child.material = getMechanicMaterial(child.material, true)
            child.castShadow = child.receiveShadow = !child.material.transparent
            child.frustumCulled = false
            this.meshes[isLite ? 1 : 0].push({ mesh: child, whole: child.geometry, cut: null })
        })
        this.made = pose(this.seat, this.state)
        this.setBelt()
        this.group.add(frame, this.figure, this.belt)
        this.setDetail(!this.own)
    }

    setDetail(isLite)
    {
        this.isLite = isLite
        this.meshes.forEach((list, i) => { for(const { mesh } of list) mesh.visible = !!i === isLite })
    }

    // From the seat only what is below the chin, the gloves of the cabin take the place of the arms. "inside" off: all of it
    setInside(isInside)
    {
        if(this.isInside === isInside || !this.isReady)
            return
        this.isInside = isInside
        for(const item of this.meshes[0])
        {
            item.mesh.geometry = isInside ? item.cut ??= getCut(item.mesh) : item.whole
            item.mesh.visible = !this.isLite && item.mesh.geometry.index.count > 0
        }
        this.frame.visible = !isInside
    }

    // Two bands: over the shoulder, over the lap
    setBelt()
    {
        const lines = getBelt(this.seat, this.made), many = [ lines.shoulder, lines.lap ].map(line => (line.length - 1) * FINE + 1), count = many.reduce((x, y) => x + y) * 2, index = [], across = new Float32Array(count), geometry = new THREE.BufferGeometry()
        let at = 0
        for(const long of many)
        {
            for(let i = 0; i < long; i++, at += 2)
            {
                across.set([ - 1, 1 ], at)
                i < long - 1 && index.push(at, at + 1, at + 2, at + 1, at + 3, at + 2)
            }
        }
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage))
        geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage))
        geometry.setAttribute('across', new THREE.BufferAttribute(across, 1))
        geometry.setIndex(index)
        this.belt = new THREE.Mesh(geometry, getWebbing())
        this.belt.name = 'belt'
        this.belt.frustumCulled = false
        this.belt.receiveShadow = true
    }

    // "worn" 1 around the body, 0 back at the pillar
    showBelt()
    {
        // As long as the body stays within a third of a millimetre it lies where it lay
        const { chest } = this.state, { was = [ 9, 9, 9, 9 ] } = this
        if(Math.abs(chest[0] - was[0]) + Math.abs(chest[1] - was[1]) + Math.abs(chest[2] - was[2]) < 0.0003 && this.worn === was[3])
            return
        this.was = [ ...chest, this.worn ]
        const lines = getBelt(this.seat, this.made), { position, normal } = this.belt.geometry.attributes, k = smoothstep(this.worn, 0, 1), { guide, outer } = lines, mid = this.made.at.spine
        let at = 0
        for(const line of [ lines.shoulder, lines.lap ])
        {
            const last = line.length - 1, isLap = line === lines.lap
            if(k < 1)
                line.forEach((point, i) =>
                {
                    // Hangs down from its guide
                    const t = isLap ? 0 : i / last
                    for(let n = 0; n < 3; n++)
                        point[n] += ((isLap ? outer : guide)[n] + (outer[n] - (isLap ? outer : guide)[n]) * t - point[n]) * (1 - k)
                })
            const get = (i, out) => out.fromArray(line[clamp(i, 0, last)])
            for(let i = 0; i < last * FINE + 1; i++)
            {
                const n = Math.min(last - 1, Math.floor(i / FINE)), t = i / FINE - n
                get(n - 1, a)
                get(n, b)
                get(n + 1, c)
                get(n + 2, d)
                // A curve through all of them
                const ka = ((2 - t) * t - 1) * t / 2, kb = ((3 * t - 5) * t * t + 2) / 2, kc = ((4 - 3 * t) * t + 1) * t / 2, kd = (t - 1) * t * t / 2
                const x = a.x * ka + b.x * kb + c.x * kc + d.x * kd, y = a.y * ka + b.y * kb + c.y * kc + d.y * kd, z = a.z * ka + b.z * kb + c.z * kc + d.z * kd
                const way = c.sub(b)
                way.lengthSq() < 1e-8 ? way.set(0, 1, 0) : way.normalize()
                // Flat on the body: its outside looks away from the spine
                const out = d.set(x - mid[0], isLap ? 0.02 : y > this.made.at.upperArm_l[1] ? 0.25 : 0, z - mid[2]).addScaledVector(way, - d.dot(way)).normalize()
                const side = b.crossVectors(way, out).multiplyScalar(WIDE)
                for(const sign of [ - 1, 1 ])
                {
                    position.setXYZ(at, x + side.x * sign, y + side.y * sign, z + side.z * sign)
                    normal.setXYZ(at++, out.x, out.y, out.z)
                }
            }
        }
        position.needsUpdate = normal.needsUpdate = true
    }

    // The wheel in the hands: each goes along, lets go and takes it anew
    turn(turned, delta)
    {
        const { state, grips } = this
        state.turned = turned
        for(let i = 0; i < 2; i++)
        {
            const held = delta > 0 ? turned - getGrip(grips[i], turned, TURNS[i], delta) : getHeld(turned, TURNS[i])
            state.held[i] += delta > 0 ? clamp(held - state.held[i], - 10 * delta, 10 * delta) : held - state.held[i]
            grips[i] = turned - state.held[i]
        }
    }

    // What nobody thinks about: breathing, blinking, a look into the bend
    live(delta, turned)
    {
        const { state } = this
        this.time = (this.time ?? 0) + delta
        state.breath = Math.sin(this.time * 1.65)
        this.next = (this.next ?? 2) - delta
        if(this.next < - 0.16)
            this.next = 1.8 + (Math.sin(this.time * 91.7) + 1) * 1.9
        state.blink = this.next < 0 ? Math.sin(- this.next / 0.16 * Math.PI) : 0
        const side = clamp(turned * 0.16, - 0.5, 0.5)
        state.look[0] += (side + (this.aside ?? 0) - state.look[0]) * (1 - Math.exp(- delta * 5))
    }

    show()
    {
        const { state, made, bones, seat, parts } = this
        pose(seat, state, made)
        for(const name of BONES)
        {
            const bone = bones[name], from = SIZES[name]?.from
            q.fromArray(made.turn[name])
            bone.quaternion.copy(from ? r.fromArray(made.turn[from]).invert().multiply(q) : q)
        }
        bones.hips.position.fromArray(made.at.hips).divideScalar(seat.size)
        const bend = (name, axis, angle) => { parts[name].bone.quaternion.copy(parts[name].rest).multiply(s.setFromAxisAngle(axis, angle)) }
        if(this.frame.visible)
        {
            bend('steering_wheel', Z, state.turned)
            bend('accelerator_pedal', X, state.gas * 0.3)
            bend('brake_pedal', X, state.brake * 0.26)
        }
        this.showBelt()
    }

    dispose()
    {
        this.isGone = true
        this.group.removeFromParent()
        this.belt?.geometry.dispose()
        this.figure?.traverse(({ skeleton }) => { skeleton?.dispose() })
        this.room?.skeleton.dispose()
    }
}

/**
 * The driver of the car that is driven here. Sits in it as long as nobody mends a tyre outside
 */
export class Driver
{
    constructor(trail)
    {
        this.game = Game.getInstance()
        this.trail = trail
        this.occupant = new Occupant()
        this.panes = null
        this.gear = null
        this.time = Infinity
        this.arrays = { speed: [ 0, 0, 0 ], spin: [ 0, 0, 0 ], arm: [ 0, 0, 0 ], turn: [ 0, 0, 0, 1 ] }
        this.game.ticker.steps.on(() => { this.step() }, 6)
    }

    // After the world has moved: how fast the seat is now. Only reads
    step()
    {
        const { trail: { truck }, arrays, game } = this, body = game.physicalVehicle?.chassis?.physical.body
        if(!truck?.isOn || !body)
            return
        const { x, y, z } = body.linvel(), w = body.angvel(), turn = body.rotation(), at = body.translation(), middle = body.worldCom(), { size, eye } = this.seated?.seat ?? getSeat(truck.name), scale = truck.group.scale.x
        // At the shoulders. The car stands about a metre above the ground in its own space
        a.set(eye[0] - 0.1, eye[1] - 0.25 * size - 1, eye[2]).multiplyScalar(scale).applyQuaternion(q.set(turn.x, turn.y, turn.z, turn.w))
        const { speed, spin, arm } = arrays
        speed[0] = x; speed[1] = y; speed[2] = z
        spin[0] = w.x; spin[1] = w.y; spin[2] = w.z
        arm[0] = at.x - middle.x + a.x; arm[1] = at.y - middle.y + a.y; arm[2] = at.z - middle.z + a.z
        arrays.turn[0] = turn.x; arrays.turn[1] = turn.y; arrays.turn[2] = turn.z; arrays.turn[3] = turn.w
        this.occupant.step(game.ticker.delta, arrays)
    }

    // Between two steps, as the car itself
    getMotion(isCalm)
    {
        const { steps } = this.game.ticker
        return this.occupant.show(steps.isEven ? 1 : steps.left * 60, isCalm ? 0 : 1)
    }

    // One person: in the seat, or beside the car
    get state()
    {
        const { repair, run, kit } = this.trail
        // Parked in the garage nobody is in it, unless one looks out of it
        if(!run && !kit?.cabin.isShown)
            return 'none'
        if(!repair.isOn)
            return 'seated'
        if(repair.driver?.group.visible)
            return 'out'
        return repair.part === 'close' ? 'buckling' : 'unbuckling'
    }

    drop()
    {
        this.seated?.dispose()
        this.setGlass(null)
        this.seated = null
        inside.clear.value = 0
    }

    // The panes follow the shape of the car, also when its door is cut out
    setGlass(geometry)
    {
        if(this.from === geometry)
            return
        this.from = geometry
        this.panes?.geometry.dispose()
        this.panes?.removeFromParent()
        this.panes = null
        if(!geometry)
            return
        const { body } = this.trail.truck
        this.panes = new THREE.Mesh(getPanes(geometry), getGlassMaterial())
        this.panes.name = 'panes'
        this.panes.renderOrder = 2
        body.add(this.panes)
    }

    update(delta)
    {
        const { trail, game } = this, { truck, kit, repair, box } = trail, { physicalVehicle: vehicle } = game, cabin = kit?.cabin
        const isWanted = truck.isOn && truck.group.visible && !!truck.body.geometry.attributes.ink
        if(this.seated && this.seated.name !== truck.name)
            this.drop()
        if(!isWanted)
        {
            if(this.seated?.isReady && this.seated.group.visible)
            {
                this.seated.group.visible = false
                inside.clear.value = 0
                this.panes && (this.panes.visible = false)
            }
            return
        }
        const seated = this.seated ??= new Seated(truck.name, truck.body, true)
        if(!seated.isReady)
            return
        // From far and from close by, behind the picture of the start
        if(!seated.isDrawn)
        {
            seated.isDrawn = true
            new Warmup().draw(seated.meshes.flat().map(({ mesh }) => mesh))
        }
        const isInside = !!cabin?.isShown, { state } = seated, { state: name } = this
        this.setGlass(truck.body.geometry)
        seated.group.visible = true
        inside.clear.value = 1
        this.panes.visible = !isInside
        seated.setInside(isInside)
        const away = game.view.camera.position.distanceTo(vehicle.position), isLite = !isInside && away > SIMPLE * (seated.isLite ? 0.93 : 1)
        isLite !== seated.isLite && seated.setDetail(isLite)
        // Out of the car: an empty seat, and the belt back at its pillar
        const isOut = name === 'out' || name === 'none', wanted = name === 'seated' ? 1 : name === 'buckling' ? smoothstep(repair.since, 0.7, 1.4) : name === 'unbuckling' ? 1 - smoothstep(repair.since, 0, 0.35) : 0
        seated.worn = name === 'seated' && seated.worn > 0 ? Math.min(1, seated.worn + delta * 3) : wanted
        seated.figure.visible = !isOut
        seated.parts.door_left.bone.quaternion.copy(seated.parts.door_left.rest).premultiply(q.setFromAxisAngle(Y, repair.isOn ? repair.hinge?.rotation.y ?? 0 : 0))
        if(repair.isOn)
            repair.setLined()
        if(!isOut)
        {
            const motion = this.getMotion(cabin?.isCalm), gear = trail.gear
            // Only a lever that is really moved by hand: what the gearbox does alone, or refuses, needs none
            if(this.gear !== null && gear !== this.gear)
                this.time = this.time < 0.6 ? Math.min(this.time, 0.16) : 0
            this.gear = gear
            this.time += delta
            state.reach = getReachShare(this.time)
            // Both at once: the foot is on the brake. A brake that holds by itself needs no foot
            const brake = game.player.braking > 0.02 ? clamp(vehicle.car.pedal, 0, 1) : 0
            state.brake += (brake - state.brake) * (1 - Math.exp(- delta * 20))
            state.gas += (clamp(brake > 0.05 ? 0 : box.pedal, 0, 1) - state.gas) * (1 - Math.exp(- delta * 20))
            const turned = isInside && cabin.turned !== undefined ? cabin.turned : vehicle.steer * STEERING
            seated.turn(turned, delta)
            state.chest[0] = motion.chest[0]
            state.chest[1] = motion.chest[1]
            state.chest[2] = motion.chest[2]
            // Looks where the door opens before getting out
            seated.aside = name === 'seated' ? 0 : 1
            seated.live(delta, turned)
        }
        seated.show()
        if(!isInside)
        {
            const lever = seated.parts.gear_selector, from = cabin?.item?.name === truck.name && cabin.item.parts.gear_selector
            from && lever.bone.quaternion.copy(from.bone.quaternion)
        }
    }

    reset()
    {
        this.occupant.reset()
        this.gear = null
        this.time = Infinity
    }
}

/**
 * The driver in the car of a friend. Nothing more comes over the network: the hands, the feet and the back follow from how that car moves,
 * for each player in the same way. Only close by, and with fewer pictures the further it is away
 */
export class Passenger
{
    constructor(car)
    {
        this.car = car
        this.wait = 0
        this.isOn = false
    }

    update(delta, away, push, turn)
    {
        const { car } = this, isNear = away < FAR * (this.isOn ? 1.08 : 1) && car.group.visible
        if(isNear && !this.seated)
            this.seated = new Seated(car.name, car.body)
        const { seated } = this, isOn = isNear && !!seated?.isReady
        if(isOn !== this.isOn)
            this.set(isOn)
        if(!isOn)
            return
        const { state } = seated, isLite = away > SIMPLE * 0.8 || seated.game.quality.isMobile
        isLite !== seated.isLite && seated.setDetail(isLite)
        const ease = 1 - Math.exp(- delta * 5), turned = car.steer * STEERING, slows = push * Math.sign(car.speed || 1) < - 0.8
        state.chest[0] += (clamp(- car.speed * turn * 0.004, - 0.04, 0.04) - state.chest[0]) * ease
        state.chest[2] += (clamp(push * 0.006, - 0.06, 0.012) - state.chest[2]) * ease
        state.brake += (+ slows * 0.6 - state.brake) * ease
        state.gas += ((slows || Math.abs(car.speed) < 0.4 ? 0 : 0.45) - state.gas) * ease
        seated.live(delta, turned)
        this.wait -= delta
        this.passed = (this.passed ?? 0) + delta
        if(this.wait > 0)
            return
        this.wait = away < 12 ? 0 : away < 25 ? 0.03 : 0.08
        seated.turn(turned, this.passed)
        this.passed = 0
        seated.show()
    }

    set(isOn)
    {
        const { car, seated } = this
        this.isOn = isOn
        seated && (seated.group.visible = isOn)
        this.plain ??= car.body.material
        car.body.material = isOn ? getClearMaterial() : this.plain
        if(isOn && !this.panes)
        {
            this.panes = new THREE.Mesh(getPanes(car.body.geometry), getGlassMaterial())
            this.panes.name = 'panes'
            this.panes.renderOrder = 2
            car.body.add(this.panes)
        }
        this.panes && (this.panes.visible = isOn)
    }

    dispose()
    {
        this.seated?.dispose()
        this.panes?.geometry.dispose()
    }
}

export { getGlassMaterial }
