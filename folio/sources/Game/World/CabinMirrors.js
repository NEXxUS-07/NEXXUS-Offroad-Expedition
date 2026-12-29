import * as THREE from 'three/webgpu'
import { mix, reflect, step, texture, uniform, vec2, vec4 } from 'three/tsl'
import { Game } from '../Game.js'

const KEY = 'ride-mirrors'
const FAR = 90                       // Metres that a mirror sees
const EACH = 0.05                    // Seconds between two pictures, one mirror at a time: each has its turn about seven times in a second
// How wide each sees, how much more than a flat glass, which way besides straight back, and the size of its picture
const KINDS = {
    mirror_left: { fov: 34, bend: 2.6, out: - 0.17, down: - 0.05, size: [ 160, 176 ] },
    mirror_center: { fov: 24, bend: 1.5, out: 0, down: - 0.03, size: [ 384, 128 ] },
    mirror_right: { fov: 34, bend: 2.6, out: 0.17, down: - 0.05, size: [ 160, 176 ] }
}
const NAMES = Object.keys(KINDS)
export const MODES = [ 'auto', 'live', 'plain' ]
// By itself: how much of the size, and how much longer between two pictures, the slower the images come
const LEVELS = [ { size: 1, wait: 1 }, { size: 0.75, wait: 2 }, { size: 0.5, wait: 4 } ]

/**
 * What is really behind the car, in its three mirrors: each picture is the land drawn once more, small and only near. "auto" is where
 * everybody starts: on a computer smaller and less often when images take long or nothing moves, on a phone without them. Who chooses "live" always
 * gets them whole, who chooses "plain" sees the sky, the hills and the ground in them
 */
export class CabinMirrors
{
    constructor(cabin)
    {
        this.game = Game.getInstance()
        this.cabin = cabin
        this.mode = 'auto'
        try { const saved = localStorage.getItem(KEY); MODES.includes(saved) && (this.mode = saved) } catch(error) {}
        this.amount = uniform(0)
        this.turn = 0
        this.wait = 0
        this.count = 0
        // Each its own small stand-in: the renderer takes nodes with the same picture for one, and all three would show the left side
        this.items = NAMES.map((name) => ({ blank: new THREE.DataTexture(new Uint8Array([ 90, 100, 110, 255 ]), 1, 1), name })).map(({ blank, name }) => ({
            name, ...KINDS[name], blank, target: null, isDone: false, amount: uniform(0),
            picture: texture(blank),
            camera: new THREE.PerspectiveCamera(KINDS[name].fov, KINDS[name].size[0] / KINDS[name].size[1], 0.3, FAR),
            place: uniform(new THREE.Vector3()), normal: uniform(new THREE.Vector3(0, 0, 1)), middle: uniform(new THREE.Vector3(0, 0, 1)), matrix: uniform(new THREE.Matrix4())
        }))
        this.vectors = { eye: new THREE.Vector3(), back: new THREE.Vector3(), side: new THREE.Vector3(), up: new THREE.Vector3(), at: new THREE.Vector3(), way: new THREE.Vector3() }
    }

    get isLive()
    {
        return this.mode === 'live' || this.mode === 'auto' && !this.game.quality.isMobile
    }

    setMode(mode)
    {
        this.mode = mode
        try { localStorage.setItem(KEY, mode) } catch(error) {}
        this.isLive || this.drop()
    }

    setLive(isLive)
    {
        this.setMode(isLive ? 'live' : 'plain')
    }

    // How whole they are drawn: less when Load.js takes work away, and never quite on a chip that shares its memory
    get level()
    {
        const { load, quality } = this.game
        return this.mode === 'live' ? 0 : Math.max(quality.isShared ? 1 : 0, load.level >= 3 ? 2 : load.level >= 1 ? 1 : 0)
    }

    // The part of the material of the cabin: "usual" is its colour without any of this. "at" is the place in the cabin, "world" in the land
    // "plain": the colour of the land in a way, for the time without a picture
    getColour(usual, at, world, eye, isMirror, mid, plain)
    {
        const which = at.x.sub(mid), pictures = this.items.map(({ picture, place, normal, middle, matrix, bend, amount }) =>
        {
            // A round glass sees more than a flat one: away from its middle the way turns faster
            const way = reflect(world.sub(eye).normalize(), normal), wide = middle.add(way.sub(middle).mul(bend)), seen = matrix.mul(vec4(place.add(wide.mul(40)), 1)), spot = seen.xy.div(seen.w).mul(0.5).add(0.5)
            return [ vec4(picture.sample(vec2(spot.x, spot.y.oneMinus())).rgb, amount), wide ]
        })
        const pick = (k) => mix(mix(pictures[0][k], pictures[1][k], step(- 0.32, which)), pictures[2][k], step(0.32, which)), live = pick(0)
        return mix(usual, mix(plain(pick(1).normalize()), live.rgb, this.amount.mul(live.a)).mul(0.9), isMirror)
    }

    // Where each mirror stands, and how the driver has set it: straight back, those outside a little outwards
    aim(item)
    {
        const { cabin, vectors: { eye, back, side, up, at, way } } = this, { group, parts } = cabin.item, { camera } = item, part = parts[item.name]
        eye.copy(this.game.view.camera.position)
        group.getWorldQuaternion(camera.quaternion)
        side.set(1, 0, 0).applyQuaternion(camera.quaternion)
        up.set(0, 1, 0).applyQuaternion(camera.quaternion)
        back.set(0, 0, 1).applyQuaternion(camera.quaternion)
        at.copy(part.home).applyMatrix4(group.matrixWorld)
        way.copy(back).addScaledVector(side, item.out).addScaledVector(up, item.down).normalize()
        item.middle.value.copy(way)
        item.normal.value.copy(way).sub(back.copy(at).sub(eye).normalize()).normalize()
        item.place.value.copy(at)
        camera.position.copy(at)
        camera.up.copy(up)
        camera.lookAt(back.copy(at).add(way))
        camera.updateMatrixWorld()
        item.matrix.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    }

    // On the screen at all? The one outside on the right mostly is not
    isSeen(item)
    {
        const { at } = this.vectors, { camera } = this.game.view
        at.copy(this.cabin.item.parts[item.name].home).applyMatrix4(this.cabin.item.group.matrixWorld).project(camera)
        return at.z < 1 && Math.abs(at.x) < 1.15 && Math.abs(at.y) < 1.15
    }

    update(delta)
    {
        const { rendering, warmup, quality } = this.game
        if(!this.cabin.item.parts.mirror_center)
            return
        if(!this.isLive || !warmup?.isReady)
        {
            this.amount.value = 0
            for(const item of this.items)
                this.aim(item)
            return
        }
        this.wait -= delta
        if(this.wait > 0)
            return
        const { wait } = LEVELS[this.level], isAtRest = this.mode === 'auto' && Math.abs(this.game.physicalVehicle.forwardSpeed) < 0.05
        this.wait = EACH * (quality.isMobile ? 1.6 : 1) * wait * (isAtRest ? 3 : 1)
        for(let i = 0; i < NAMES.length; i++)
        {
            const item = this.items[this.turn]
            this.turn = (this.turn + 1) % NAMES.length
            if(!this.isSeen(item))
                continue
            this.draw(item, rendering.renderer)
            break
        }
        this.amount.value = this.items.some(({ isDone }) => isDone) ? 1 : 0
    }

    draw(item, renderer)
    {
        const { scene, world, quality, lighting } = this.game, { truck, item: { group } } = this.cabin, share = (quality.isMobile ? 0.6 : 1) * LEVELS[this.level].size
        const width = Math.round(item.size[0] * share), height = Math.round(item.size[1] * share)
        if(!item.target)
        {
            item.target = new THREE.RenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: true })
            item.picture.value = item.target.texture
        }
        else if(item.target.width !== width)
            item.target.setSize(width, height)
        this.aim(item)
        // Neither the car itself, nor a mirror in a mirror, nor the rain right before it. The shadows are those of the picture before
        const hidden = [ truck.group, group, world.rain?.mesh ].filter(one => one?.visible), { shadow } = lighting.light ?? {}, isAuto = shadow?.autoUpdate, before = renderer.getRenderTarget()
        for(const one of hidden)
            one.visible = false
        if(shadow)
            shadow.autoUpdate = false
        try
        {
            renderer.setRenderTarget(item.target)
            renderer.render(scene, item.camera)
            item.isDone = true
            item.amount.value = 1
            this.count++
        }
        finally
        {
            renderer.setRenderTarget(before)
            if(shadow)
                shadow.autoUpdate = isAuto
            for(const one of hidden)
                one.visible = true
        }
    }

    // Out of the car, or no longer wanted: their memory is free again
    drop()
    {
        this.amount.value = 0
        for(const item of this.items)
            if(item.target)
            {
                item.picture.value = item.blank
                item.target.dispose()
                item.target = null
                item.isDone = false
                item.amount.value = 0
            }
    }
}
