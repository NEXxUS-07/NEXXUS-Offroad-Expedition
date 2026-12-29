import * as THREE from 'three/webgpu'
import { attribute, Fn, mix, smoothstep, texture, time, uv, vec2, vec3, vec4 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { withTint } from '../../Worlds/Worlds.js'
import { box, tube } from '../Props.js'
import { buildBoard, getBoards } from './signs.js'

const FAR = 95                  // Metres until one of its things is drawn
const STEEL = '#3a3e44', WOOD = '#5d4630', ORANGE = '#ff7a2c', WHITE = '#f4efe6'

/**
 * What one event has in the world: its signs and poles, and whatever a kind of its own adds. "step" is for what a car can touch and runs in
 * the fixed step, "show" is for the eyes and runs with each picture. Both read the seconds of the clock, so a car that comes later sees the same
 */
export class Scene
{
    constructor(owner, { spec, clock })
    {
        Object.assign(this, { owner, spec, clock, trail: owner.trail, game: owner.game, run: owner.run })
        this.meshes = []                // { mesh, x, z, isOff }
        this.bodies = []
        this.lines = (spec.lines ?? []).map(line => ({ ...line }))
        this.vehicles = []
        this.isNear = false
        this.age = - 1
    }

    getHeight(x, z)
    {
        return this.game.terrain.getHeight(x, z)
    }

    // A place beside the trail, on the ground
    getSpot(metres, side)
    {
        const place = this.trail.getPlace(metres, side)
        place.y = this.getHeight(place.x, place.z)
        return place
    }

    add(mesh, { x, z }, isOff = false)
    {
        mesh.visible = false
        this.game.scene.add(mesh)
        const item = { mesh, x, z, isOff }
        this.meshes.push(item)
        return item
    }

    // One mesh of many parts, "place" its middle
    addParts(parts, place, isOff = false)
    {
        const mesh = new THREE.Mesh(withTint(mergeGeometries(parts)), this.game.world.biomes.material)
        mesh.castShadow = mesh.receiveShadow = true
        mesh.position.set(place.x, place.y, place.z)
        return this.add(mesh, place, isOff)
    }

    // All that stands along the way of this event: one draw for the wood and one for the boards
    setSigns()
    {
        const { signs = [], poles } = this.spec, middle = this.getSpot((this.spec.from + this.spec.to) / 2, 0), matrix = new THREE.Matrix4(), parts = [], boards = []
        const put = (geometry, { x, y, z, angle }) => geometry.applyMatrix4(matrix.makeRotationY(angle).setPosition(x - middle.x, y - middle.y, z - middle.z))
        for(const [ metres, side, name ] of signs)
        {
            const spot = this.getSpot(metres, side)
            parts.push(...[ tube(0.045, 0.05, 1.9, 7, WOOD, [ 0, 0.65, - 0.4 ]), tube(0.045, 0.05, 1.9, 7, WOOD, [ 0, 0.65, 0.4 ]), box(0.05, 0.6, 1.42, STEEL, [ 0.02, 1.3, 0 ]) ].map(part => put(part, spot)))
            boards.push(put(buildBoard(name).rotateY(- Math.PI / 2).translate(- 0.012, 1.3, 0), spot))
        }
        if(poles)
            for(let metres = poles.from, i = 0; metres <= poles.to; metres += poles.every, i++)
            {
                const spot = this.getSpot(metres, i % 2 ? - 3.9 : 3.9)
                parts.push(...[ tube(0.055, 0.065, 3, 7, ORANGE, [ 0, 1.2, 0 ]), tube(0.072, 0.072, 0.26, 7, WHITE, [ 0, 2.45, 0 ]), tube(0.072, 0.072, 0.26, 7, WHITE, [ 0, 1.8, 0 ]), box(0.05, 0.3, 0.5, ORANGE, [ 0, 2.5, 0.28 ]) ].map(part => put(part, spot)))
            }
        parts.length && this.addParts(parts, middle)
        if(boards.length)
        {
            const mesh = new THREE.Mesh(mergeGeometries(boards), getBoards())
            mesh.position.set(middle.x, middle.y, middle.z)
            this.add(mesh, middle)
        }
    }

    // Another ground, drawn with the look of data/recovery.js or with an own material
    addSheet(line, material = null, isOff = false)
    {
        const middle = this.trail.getPlace((line.from + line.to) / 2, line.side), mesh = this.trail.aids.buildLine({ colours: [ '#e8eef4', '#ffffff' ], ...line, ...material && { kind: 'snow' } })
        if(material)
        {
            mesh.material = material
            // Red is how far inside, as Surfaces.js has it for ice
            const { color, place } = mesh.geometry.attributes
            for(let i = 0; i < color.count; i++)
                color.setXYZ(i, place.getZ(i), 0, 0)
        }
        return this.add(mesh, middle, isOff)
    }

    // Soft walls of snow dust or sand, turned to whoever looks: one draw for all of them. "fade" is how much of each there is, and its turn
    addPuffs(count, rise = 0, across = 0)
    {
        const { spec, game: { fog, noises } } = this, geometry = new THREE.PlaneGeometry(1, 1), fade = this.fade = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2)
        geometry.setAttribute('fade', fade)
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false })
        material.outputNode = Fn(() =>
        {
            const own = attribute('fade', 'vec2'), at = uv(), away = at.sub(0.5).length().mul(2), drift = vec2(own.y.mul(7).add(time.mul(across)), own.y.mul(3).add(time.mul(rise)))
            const cloud = texture(noises.perlin, at.mul(0.42).add(drift)).r.mul(0.65).add(texture(noises.perlin, at.mul(1.1).sub(drift)).r.mul(0.35))
            // Lit from above, in the shade below. Never brighter than the air around it: no flash
            const shade = smoothstep(0.3, 0.95, at.y.mul(0.6).add(cloud.mul(0.75)))
            return vec4(fog.color.mul(mix(vec3(0.42, 0.47, 0.56), vec3(1.04), shade)), smoothstep(1, 0.55, away.add(cloud.oneMinus().mul(0.75).sub(0.2))).mul(own.x))
        })()
        const mesh = this.cloud = new THREE.InstancedMesh(geometry, material, count)
        mesh.frustumCulled = false
        mesh.renderOrder = 3
        this.add(mesh, this.getSpot((spec.from + spec.to) / 2, 0), true)
    }

    addBody(desc, collider)
    {
        const { world } = this.game.physics, body = world.createRigidBody(desc)
        for(const one of Array.isArray(collider) ? collider : [ collider ])
            world.createCollider(one, body)
        this.bodies.push(body)
        return body
    }

    removeBodies()
    {
        for(const body of this.bodies.splice(0))
            this.game.physics.world.removeRigidBody(body)
    }

    get isBare()
    {
        return !!this.game.quality.isMobile || this.game.quality.level > 0
    }

    // For the kinds
    step() {}
    enter() {}
    draw() {}

    show(delta)
    {
        const { x, z } = this.game.view.camera.position
        for(const item of this.meshes)
            item.mesh.visible = !item.isOff && this.isNear && Math.hypot(item.x - x, item.z - z) < (item.far ?? FAR)
        this.isNear && this.draw(delta)
    }

    clear()
    {
        this.cloud?.material.dispose()
        for(const { mesh } of this.meshes.splice(0))
        {
            mesh.removeFromParent()
            mesh.geometry.dispose()
            mesh.isInstancedMesh && mesh.dispose()
        }
        this.removeBodies()
    }
}
