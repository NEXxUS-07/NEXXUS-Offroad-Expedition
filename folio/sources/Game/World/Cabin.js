import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, dFdx, dFdy, float, Fn, fract, floor, mix, normalWorld, positionLocal, positionWorld, reflect, sin, smoothstep, step, texture, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl'
import { Howler } from 'howler'
import { Game } from '../Game.js'
import { Warmup } from '../Warmup.js'
import { GEARS } from './Cockpit.js'
import { CabinSounds } from './CabinSounds.js'
import { CabinScreen } from './CabinScreen.js'
import { GearPad } from './GearPad.js'
import { CabinTouch } from './CabinTouch.js'
import { getDragged, getFov, getGears, getGlance, getLamps, getLean, getLook, getNeedle, getReached, getWeather, Head, STEERING } from '../../data/cabin.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { inside } from './Cars.js'
import { clamp } from '../utilities/maths.js'

const VERSION = 2
const SURFACES = 8                                   // In grain.webp: leather, moulded, smooth, rubber, cloth, brushed, wood, carpet
const TILES = [ 0.04, 0.036, 0.06, 0.05, 0.05, 0.12, 0.34, 0.05 ], DEEP = [ 0.9, 0.75, 0.3, 0.6, 0.9, 0.5, 0.55, 1 ]     // How wide one square is in metres, how deep
const PATIENCE = 60                                  // Seconds for all the files of a cabin
const KEPT = { phone: 1, laptop: 2 }                 // Cabins that stay in the memory
const LAMPS = { amber: [ 1, 0.5, 0.06 ], red: [ 1, 0.12, 0.06 ], blue: [ 0.25, 0.55, 1 ], green: [ 0.25, 0.9, 0.35 ] }
const OFF = [ 0.09, 0.09, 0.1 ], SWITCH = [ 0.62, 0.62, 0.6 ]
const SIGNS = { start: 'amber', brake: 'red', winch: 'amber', lock: 'amber', lights: 'green', tow: 'amber', radio: 'amber' }
const HINTS = { start: [ 'Engine', 'I' ], brake: [ 'Handbrake', 'Space' ], winch: [ 'Winch', 'Z' ], lock: [ 'Diff lock', 'X' ], lights: [ 'Lights', 'J' ], tow: [ 'Tow rope', 'O' ], radio: [ 'Radio', 'N' ], station: [ 'Next station', '' ], horn: [ 'Horn', 'H' ], view: [ 'Next view', 'C' ], wipers: [ 'Wipers', '' ], gear: [ 'Gear: drag', '[ ]' ] }
const WIPE = 1.35                                    // Seconds of one way there and back in heavy rain
const NEAR = 0.05
const BOARD = { in: 0.75, out: 0.5, door: 0.94, far: 16 }        // Seconds into the seat and out of it, when the cabin takes the place of the car, and metres
const GLANCE = { turn: 0.26, rest: 5, after: 2.5, lean: [ 0.05, 0.11, - 0.03 ] }       // Seconds: there and back, at the switches, and after one was pressed. Metres: past the lever

/**
 * The seat of the driver, from scripts/interiors.py. The whole cabin is one drawing: every part that moves is a bone. A second one has the
 * faces, letters and lamps of the dashboard, a third what lies on the glass, only when there is something.
 * It hangs on the body of the car, so it moves with its springs. Nothing here goes back to the physics
 */
export class Cabin
{
    constructor(kit)
    {
        this.game = Game.getInstance()
        this.kit = kit
        this.trail = kit.trail
        this.truck = kit.truck
        this.kept = new Map()
        this.coming = new Map()     // One load for each, however often it is asked for
        this.turn = 0               // Of the loads: only the last one asked for counts
        this.item = null
        this.isShown = false
        this.early = { name: null }
        this.head = new Head()
        this.lens = null
        this.wipe = { phase: 0, choice: null }     // null: by themselves, when it rains
        this.weather = {}
        this.shine = uniform(0)     // The lamps behind the dials
        this.updates = 0
        this.glance = { isOn: false, amount: 0, rest: 0 }          // At the switches, on a phone: they are behind the pedals otherwise
        this.vectors = { side: new THREE.Vector3(), speed: new THREE.Vector3(), eye: new THREE.Vector3() }
        this.turns = { base: new THREE.Quaternion(), look: new THREE.Quaternion(), euler: new THREE.Euler(0, 0, 0, 'YXZ'), inverse: new THREE.Quaternion(), matrix: new THREE.Matrix4() }
        this.board = { amount: 0, from: { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), fov: 0 }, to: { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), fov: 0 } }
        this.touch = new CabinTouch(this)
        this.sounds = new CabinSounds(this)
        this.screen = new CabinScreen(this)
        this.pad = new GearPad(this)
        this.setTaps()
        this.setHands()
    }

    get isWanted()
    {
        return this.kit.isOn && this.game.view.chase.carView === 'interior'
    }

    // Two taps, or two clicks: straight ahead again
    setTaps()
    {
        let last = 0, from = null
        const { canvasElement, view } = this.game
        canvasElement.addEventListener('pointerdown', ({ clientX, clientY }) => { from = { x: clientX, y: clientY } })
        canvasElement.addEventListener('pointerup', ({ clientX, clientY }) =>
        {
            if(!this.isShown || !from || Math.hypot(clientX - from.x, clientY - from.y) > 10)
                return
            const now = performance.now()
            if(now - last < 330)
                view.chase.look.yaw = view.chase.look.pitch = 0
            last = now
        })
    }

    // The switches, the levers, the horn: a click, a tap or a drag on the real part. The keys do the same as everywhere
    setHands()
    {
        const { canvasElement } = this.game, { cockpit } = this.kit
        this.hint = cockpit.ui.reach
        const take = (event) =>
        {
            event.stopImmediatePropagation()
            event.cancelable && event.preventDefault()
        }
        // A finger that steers is not on the dashboard
        const isSteering = ({ pointerType, clientX }) =>
        {
            const { stick, controls } = this.game
            if(this.touch.isClean || this.game.inspection.isOn)
                return false
            return pointerType !== 'mouse' && !controls.isButtons && !(controls.isSlider && (!stick.isUsable || !stick.isMine(clientX)))
        }
        addEventListener('pointerdown', (event) =>
        {
            if(this.hand && !this.touch.isClean || !this.isShown || event.target !== canvasElement || event.button !== 0 || event.shiftKey || isSteering(event))
                return
            const { glance, touch } = this, { isOn: isStanding } = this.game.inspection, isClean = touch.isClean && event.pointerType !== 'mouse' && !isStanding
            // The screen: nothing happens before the finger is up again on the same button
            const target = this.hand || isStanding || touch.wheel?.id === event.pointerId ? null : this.screen.getTarget(event.clientX, event.clientY)
            if(target)
            {
                take(event)
                glance.rest = GLANCE.rest
                this.hand = { id: event.pointerId, act: 'screen', target, x: event.clientX, y: event.clientY, isTouch: event.pointerType !== 'mouse' }
                return
            }
            let found = this.getReach(event.clientX, event.clientY, event.pointerType === 'mouse' ? 16 : 40), isWheel = false
            if(isClean)
                ({ found, isWheel } = touch.take(event, found))
            if(isWheel)
                return take(event)
            // The other hand is on something
            if(this.hand)
                return
            if(!found)
                return glance.isOn && this.look(false)
            take(event)
            if(event.pointerType !== 'mouse' && this.isSwitch(found) && !glance.isOn && (!isClean || this.isCrowded(found)) && this.look(true))
                return
            glance.rest = GLANCE.rest
            this.hand = { id: event.pointerId, act: found.act, part: found.part, x: event.clientX, y: event.clientY, gear: this.trail.gear, step: isClean ? touch.getStep(event, this.trail.gear) : 44, isClean }
            this.sounds.press(found.act)
            found.act === 'horn' && this.kit.honk(true)
            isClean || this.point(found, event.pointerType === 'mouse' ? 0 : 1.4)
        }, { capture: true })
        addEventListener('pointermove', (event) =>
        {
            this.touch.move(event)
            const { hand } = this
            if(!hand)
            {
                if(event.pointerType === 'mouse' && this.isShown)
                    this.mouse = event.buttons === 0 && event.target === canvasElement ? { x: event.clientX, y: event.clientY } : null
                return
            }
            if(event.pointerId !== hand.id)
                return
            if(hand.act === 'gear')
            {
                const gear = getDragged(GEARS, hand.gear, event.clientX - hand.x, event.clientY - hand.y, hand.step)
                gear !== this.trail.gear && this.trail.setGear(gear)
            }
        }, { capture: true })
        addEventListener('pointerup', (event) =>
        {
            this.touch.release(event)
            const { hand } = this
            if(!hand || event.pointerId !== hand.id)
                return
            take(event)
            this.drop()
            this.glance.rest = GLANCE.after
            if(!this.isShown || hand.act === 'horn' || hand.act === 'gear' || Math.hypot(event.clientX - hand.x, event.clientY - hand.y) > 24)
                return
            if(hand.act === 'screen')
            {
                const { target, isTouch } = hand, last = this.screen.getTarget(event.clientX, event.clientY)
                // Too small for a finger here: the same, large enough, beside the pedals
                if(isTouch && this.screen.getLeast() < 44)
                    return this.pad.open(target.tab)
                return last && last.tab === target.tab && last.gear === target.gear ? this.screen.press(target) : undefined
            }
            this.sounds.release(hand.act)
            if(hand.act === 'wipers')
                this.wipe.choice = this.wipe.choice === null ? !this.weather.isWiping : null
            else
                cockpit.press[hand.act]()
        }, { capture: true })
        addEventListener('pointercancel', (event) => { this.touch.release(event); event.pointerId === this.hand?.id && this.drop() })
        addEventListener('blur', () => { this.touch.release(); this.drop() })
        // The view doesn't turn along with the lever
        const isTaken = ({ clientX, clientY }) => [ this.hand, this.touch.wheel ].some(one => one && Math.hypot(clientX - one.x, clientY - one.y) < 2)
        for(const type of [ 'mousedown', 'touchstart' ])
            addEventListener(type, (event) => { if((this.hand || this.touch.wheel) && event.target === canvasElement && (type === 'mousedown' || [ ...event.changedTouches ].some(isTaken))) event.stopImmediatePropagation() }, { capture: true, passive: true })
    }

    // What the driver can change, for the signs and the sounds
    getStates()
    {
        const { kit, trail } = this, { winch, tow, radio } = kit.cockpit.getStates()
        return { gear: trail.gear, start: kit.isRunning || kit.starting > 0, winch, lock: trail.locks, lights: kit.lights, tow, radio, station: this.game.radio?.live.station?.name ?? '', wipers: this.wipe.choice, knob: this.game.radio?.live.presses ?? 0, horn: kit.buttons.horn.classList.contains('is-on'), brake: !!kit.isParked }
    }

    // On the panel in the middle, not the levers behind the wheel
    isSwitch({ act, part })
    {
        return !!part && act !== 'gear'
    }

    // Too close to the next one for a thumb
    isCrowded(found)
    {
        return this.item.controls.some(other => other !== found && this.isSwitch(other) && Math.hypot(other.x - found.x, other.y - found.y) < 40)
    }

    getUsual()
    {
        return getFov(this.item.eye.wide, this.game.view.defaultCamera.aspect)
    }

    // How far the driver looks down. The buttons of a phone cover the lowest part of the picture: the dials move up
    getDown()
    {
        return (this.item.eye.pitch - (this.game.view.chase.isSteady() ? 4 : 0)) * Math.PI / 180
    }

    // The head goes to the switches and back. They come where no thumb is: on the half that doesn't steer, over the pedals
    look(isOn)
    {
        const { glance, item } = this, { stick, view } = this.game
        isOn &&= this.isShown && view.chase.isSteady() && innerWidth > innerHeight
        if(isOn)
        {
            const pedals = [ stick.held.pedal, stick.held.brake ].map(element => element.getBoundingClientRect()).filter(({ width, top }) => width && top > innerHeight * 0.4), eye = item.eye.bone.position, isLeft = stick.isMine(0)
            const list = item.controls.filter(control => this.isSwitch(control)), box = { left: isLeft ? innerWidth / 2 + 8 : 12, right: isLeft ? innerWidth - 12 : innerWidth / 2 - 8, top: 60, bottom: Math.min(innerHeight * 0.75, ...pedals.map(({ top }) => top)) - 8 }
            Object.assign(glance, { rest: GLANCE.rest, width: innerWidth }, { to: getGlance({ points: list.map(({ at }) => at.map((value, i) => value - eye.getComponent(i) - GLANCE.lean[i])), size: Math.max(...list.map(({ size }) => Math.max(...size))), box, width: innerWidth, height: innerHeight, fov: this.getUsual() }) })
            view.chase.look.yaw = view.chase.look.pitch = 0
        }
        glance.isOn = isOn
        document.documentElement.classList.toggle('is-glancing', isOn)
        return isOn
    }

    updateGlance(delta)
    {
        const { glance } = this
        if(glance.isOn && !this.hand && (glance.rest -= delta) < 0 || glance.isOn && (glance.width !== innerWidth || !this.game.view.chase.isSteady()))
            this.look(false)
        glance.amount = clamp(glance.amount + (glance.isOn ? 1 : - 1) * delta / GLANCE.turn, 0, 1)
        return glance.amount * glance.amount * (3 - 2 * glance.amount)
    }

    drop()
    {
        this.hand?.act === 'horn' && this.kit.honk(false)
        this.hand = null
    }

    // Every part one can use, as it stands on the screen now
    getReach(x, y, least)
    {
        const { viewport, view: { camera } } = this.game, { group, controls } = this.item, { side, speed } = this.vectors, list = []
        const scale = viewport.height / 2 / Math.tan(camera.fov * Math.PI / 360)
        for(const control of controls)
        {
            if(!this.game.inspection.allows(control.act))
                continue
            const point = side.set(...control.at).applyMatrix4(group.matrixWorld), away = speed.copy(point).applyMatrix4(camera.matrixWorldInverse).z
            if(away > - 0.1)
                continue
            point.project(camera)
            list.push(Object.assign(control, { x: (point.x + 1) / 2 * viewport.width, y: (1 - point.y) / 2 * viewport.height, w: control.size[0] * scale / - away, h: control.size[1] * scale / - away }))
        }
        return getReached(list, x, y, least)
    }

    // Its name and its key
    point(found, stays = 0)
    {
        const { hint } = this, key = found?.act ?? null
        this.stays = stays
        if(key !== this.pointed)
        {
            this.pointed = key
            hint.hidden = !key
            this.game.canvasElement.style.cursor = key ? 'pointer' : ''
            if(key)
            {
                const [ name, letter ] = HINTS[key]
                hint.innerHTML = letter ? `${name}<kbd>${letter}</kbd>` : name
            }
        }
        if(key)
            hint.style.transform = `translate(${clamp(found.x, 70, this.game.viewport.width - 70).toFixed(0)}px,${(found.y - found.h / 2 - 8).toFixed(0)}px) translate(-50%,-100%)`
    }

    updateHands(delta)
    {
        const { item, kit, hand } = this, states = kit.cockpit.getStates()
        // Ten times a second is enough for the mouse
        this.felt = (this.felt ?? 0) - delta
        if(this.stays > 0)
        {
            this.stays -= delta
            this.stays <= 0 && !this.hand && this.point(null)
        }
        else if(this.felt <= 0 && !hand)
        {
            this.felt = 0.1
            this.point(this.mouse && !this.game.view.chase.isDragging() ? this.getReach(this.mouse.x, this.mouse.y, 16) : null)
        }
        for(const act in SIGNS)
            this.paint(`act-${act}`, states[act] ? [ ...LAMPS[act === 'lights' && kit.lights > 1 ? 'blue' : SIGNS[act]], 1 ] : [ ...SWITCH, 0 ])
        this.paint('act-station', [ ...SWITCH, 0 ])
        for(const { act, part: name } of item.controls)
        {
            const part = name && item.parts[name]
            if(!part)
                continue
            const isHeld = hand?.part === name, isIn = isHeld || !!states[act]
            part.pressed = this.isFresh || part.pressed === undefined ? + isIn : part.pressed + (isIn - part.pressed) * (1 - Math.exp(- delta * 22))
            if(Math.abs(part.pressed - isIn) < 0.004)
                part.pressed = + isIn
            part.lean && this.bend(name, 'x', - part.lean * Math.PI / 180 * part.pressed)
            part.turn && this.bend(name, 'z', - part.turn * Math.PI / 180 * part.pressed)
            if(part.deep)
                part.bone.position.copy(part.home).addScaledVector(part.inward, part.deep * part.pressed)
        }
    }

    /**
     * Loading
     */
    load(name)
    {
        const kind = this.game.quality.isMobile ? '-low' : '', key = name + kind
        const kept = this.kept.get(key)
        if(kept)
        {
            this.kept.delete(key)
            this.kept.set(key, kept)
            return Promise.resolve(kept)
        }
        if(!this.coming.has(key))
            this.coming.set(key, this.fetch(name, kind, key).finally(() => { this.coming.delete(key) }))
        return this.coming.get(key)
    }

    async fetch(name, kind, key)
    {
        const file = `vehicle/interior/${name}.glb?cb=${VERSION}`, { resourcesLoader } = this.game
        const pictures = new THREE.TextureLoader(), get = (file) => pictures.loadAsync(`vehicle/interior/${file}.webp?cb=${VERSION}`)
        let timer = null
        const parts = [
            resourcesLoader.load([ [ 'model', file, 'gltf' ] ]),
            get(name), get(`${name}-light${kind}`), this.grain ??= this.loadGrain(kind).catch((error) => { this.grain = null; throw error })
        ]
        try
        {
            // A line that is dead says nothing at all: outside one can go on
            const late = new Promise((resolve, reject) => { timer = setTimeout(reject, PATIENCE * 1000, new Error('no answer')) })
            const [ { model }, picture, light ] = await Promise.race([ Promise.all(parts), late ])
            const item = this.build(key, name, model.scene, picture, light)
            this.kept.set(key, item)
            return item
        }
        catch(error)
        {
            // What did come is of no use alone. The surfaces belong to all of them
            for(const part of parts.slice(1, 3))
                part.then(picture => picture.dispose(), () => {})
            throw error
        }
        finally
        {
            clearTimeout(timer)
            // The files are kept here, not twice. When something else was missing the model may still be on its way
            resourcesLoader.cache.delete(file)
            parts[0].then(() => { resourcesLoader.cache.delete(file) }, () => {})
        }
    }

    /**
     * Before anyone sits down: first only the files, on a line that has nothing better to do. The work with them, and the first drawing,
     * when the car stands, as it does at every start. So the button finds a cabin that is there already
     */
    prepare(delta)
    {
        const { name, isOn } = this.truck, { quality, physicalVehicle } = this.game, kind = quality.isMobile ? '-low' : ''
        if(name !== this.early.name)
            this.early = { name, rest: 0, calm: 0, isSent: false, isDone: false }
        const { early } = this
        if(!isOn || early.isDone || navigator.connection?.saveData || document.hidden)
            return
        early.rest += delta
        if(!early.isSent && early.rest > 2.5)
        {
            early.isSent = true
            for(const file of [ `${name}.glb`, `${name}.webp`, `${name}-light${kind}.webp`, ...this.surfaces ? [] : [ `grain${kind}.webp` ] ])
                fetch(`vehicle/interior/${file}?cb=${VERSION}`, { priority: 'low' }).then(answer => answer.arrayBuffer()).catch((error) =>
                {
                    early.isSent = false
                    early.rest = - 20
                    early.failed = `${file}: ${error?.message ?? error}`
                })
        }
        early.calm = physicalVehicle.velocity.length() < 0.4 ? early.calm + delta : 0
        if(early.rest < 5 || early.calm < 0.8)
            return
        early.isDone = true
        this.load(name).then((item) =>
        {
            this.trim()
            if(!this.kept.has(item.key) || item.isDrawn || this.isWanted || this.truck.name !== name)
                return
            // Its pictures and its shaders, one after the other
            const meshes = []
            item.group.traverse(child => { child.isMesh && meshes.push(child) })
            this.item ?? this.take(item)
            const step = () =>
            {
                if(this.item !== item || this.isWanted || !meshes.length)
                    return
                new Warmup().draw([ meshes.shift() ])
                item.isDrawn = !meshes.length
                setTimeout(step, 120)
            }
            setTimeout(step, 120)
        }).catch((error) => { early.failed = `${name}: ${error?.message ?? error?.type ?? error}` })          // The button asks again, and says so when it fails
    }

    // The one in use stays, and the one that is on its way in
    trim()
    {
        const most = this.game.quality.isMobile ? KEPT.phone : KEPT.laptop
        for(const [ key, item ] of [ ...this.kept ])
            if(this.kept.size > most && item !== this.item && item.name !== this.asked)
            {
                this.kept.delete(key)
                this.dispose(item)
            }
    }

    // The surfaces of all cabins, one layer each. The file has only heights: the slopes are made here once, so nothing of them is lost
    async loadGrain(kind)
    {
        const image = await new THREE.ImageLoader().loadAsync(`vehicle/interior/grain${kind}.webp?cb=${VERSION}`), size = image.width, canvas = document.createElement('canvas'), context = canvas.getContext('2d', { willReadFrequently: true })
        canvas.width = size
        canvas.height = size * SURFACES
        // Unpacked beside the game, not in the middle of a picture
        await image.decode?.()
        context.drawImage(image, 0, 0)
        const { data } = context.getImageData(0, 0, size, size * SURFACES), out = new Uint8Array(data.length), high = size / 128
        let since = performance.now()
        for(let layer = 0; layer < SURFACES; layer++)
        {
            // Not all in one go: that was a picture that stood still
            if(performance.now() - since > 6)
            {
                await new Promise(resolve => { setTimeout(resolve, 0) })
                since = performance.now()
            }
            const from = layer * size * size, at = (x, y) => data[(from + ((y + size) % size) * size + (x + size) % size) * 4]
            for(let y = 0; y < size; y++)
                for(let x = 0; x < size; x++)
                {
                    const i = (from + y * size + x) * 4
                    out[i] = clamp(128 - (at(x + 1, y) - at(x - 1, y)) * high * 0.25, 0, 255)
                    out[i + 1] = clamp(128 - (at(x, y + 1) - at(x, y - 1)) * high * 0.25, 0, 255)
                    out[i + 2] = data[i]
                    out[i + 3] = 255
                }
        }
        const grain = new THREE.DataArrayTexture(out, size, size, SURFACES)
        grain.wrapS = grain.wrapT = THREE.RepeatWrapping
        grain.minFilter = THREE.LinearMipmapLinearFilter
        grain.magFilter = THREE.LinearFilter
        grain.generateMipmaps = true
        grain.anisotropy = kind ? 1 : 4
        grain.needsUpdate = true
        this.surfaces = grain
    }

    ask(name)
    {
        if(this.asked === name)
            return
        this.asked = name
        const turn = ++this.turn
        this.load(name).then((item) =>
        {
            // Another car, or outside again meanwhile
            if(turn === this.turn)
                this.take(item)
            this.trim()
        }).catch((error) =>
        {
            if(turn !== this.turn)
                return
            this.asked = null
            this.game.core.errors.add('cabin', `No cabin for ${name}: ${error?.message ?? error}`)
            this.game.view.chase.leaveCar()
            this.trail.run ? this.trail.warn('The cabin could not be loaded', 'gust') : this.game.world.arena.hud.say('The cabin could not be loaded', 1.6)
        })
    }

    take(item)
    {
        if(this.item === item)
            return
        this.item?.group.removeFromParent()
        this.item = item
        this.screen.setMount(item.name)
        this.truck.body.add(item.group)
        item.group.visible = this.isShown
        this.isShown && this.setCut(true)
        this.reset()
    }

    dispose(item)
    {
        item.group.removeFromParent()
        item.group.traverse(({ geometry, skeleton }) => { geometry?.dispose(); skeleton?.dispose() })
        for(const material of item.materials)
            material.dispose()
        item.picture.dispose()
        item.light.dispose()
        this.kept.size || this.screen.drop()
    }

    /**
     * Building
     */
    build(key, name, scene, picture, light)
    {
        const root = scene.getObjectByName('interior_root'), { slots, glyphs, wipers, cut, glass, controls = [], shell } = root.userData
        const nodes = root.children.filter(({ name }) => name), group = new THREE.Group(), list = nodes.filter(({ isMesh }) => isMesh)
        group.position.copy(root.position)
        group.quaternion.copy(root.quaternion)
        group.name = `cabin-${key}`
        picture.colorSpace = THREE.SRGBColorSpace
        picture.flipY = false
        picture.anisotropy = this.game.quality.isMobile ? 2 : 4
        light.flipY = false
        light.anisotropy = 2
        const item = { key, name, group, picture, light, shell, cut, glyphs, controls, parts: {}, materials: [], triangles: 0 }

        // Every node is a bone, its points stay in its own frame
        const bones = [], count = list.reduce((sum, { geometry }) => sum + geometry.attributes.position.count, 0), indices = list.reduce((sum, { geometry }) => sum + geometry.index.count, 0)
        const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), place = new Float32Array(count * 2), ink = new Uint8Array(count * 4), look = new Uint8Array(count * 4), bone = new Uint8Array(count * 4), weight = new Uint8Array(count * 4), index = count > 65535 ? new Uint32Array(indices) : new Uint16Array(indices)
        const geometry = new THREE.BufferGeometry(), whole = ({ array, normalized }) => normalized && array instanceof Uint8Array ? array : Uint8Array.from(array, value => Math.round(value * 255))
        let at = 0, first = 0
        for(const node of nodes)
        {
            const one = new THREE.Bone()
            one.name = node.name
            one.position.copy(node.position)
            one.quaternion.copy(node.quaternion)
            item.parts[node.name] = { bone: one, rest: node.quaternion.clone(), home: node.position.clone(), inward: new THREE.Vector3(0, 0, - 1).applyQuaternion(node.quaternion), ...node.userData }
            if(!node.isMesh)
                continue
            const { attributes, index: own } = node.geometry
            position.set(attributes.position.array, at * 3)
            normal.set(attributes.normal.array, at * 3)
            place.set(attributes.uv.array, at * 2)
            ink.set(whole(attributes.color), at * 4)
            look.set(whole(attributes.color_1), at * 4)
            for(let i = 0; i < attributes.position.count; i++)
            {
                bone[(at + i) * 4] = bones.length
                weight[(at + i) * 4] = 255
            }
            for(let i = 0; i < own.count; i++)
                index[first + i] = own.array[i] + at
            at += attributes.position.count
            first += own.count
            bones.push(one)
            group.add(one)
            node.geometry.dispose()
        }
        geometry.setIndex(new THREE.BufferAttribute(index, 1))
        geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
        geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
        geometry.setAttribute('uv', new THREE.BufferAttribute(place, 2))
        geometry.setAttribute('ink', new THREE.BufferAttribute(ink, 4, true))
        geometry.setAttribute('look', new THREE.BufferAttribute(look, 4, true))
        geometry.setAttribute('skinIndex', new THREE.BufferAttribute(bone, 4))
        geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true))
        item.eye = item.parts.driver_eye
        const mesh = new THREE.SkinnedMesh(geometry, this.getMaterial(item))
        mesh.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4())
        mesh.frustumCulled = false
        group.add(mesh)
        item.triangles = indices / 3 + (slots.length + 5) * 2 + 2
        item.materials.push(mesh.material)
        this.setSlots(item, slots)
        this.setGlass(item, glass, wipers)
        return item
    }

    // Through which way the outside is seen from a place in the cabin: 1 through a window, 0 against the roof, a door, a pillar. "soft" in metres
    getWindows({ mid, wide, roof, belt, back, post, foot, head }, at, way, soft, isFine)
    {
        const safe = (value) => value.abs().max(1e-4).mul(step(0, value).mul(2).sub(1)), slope = (head[0] - foot[0]) / (head[1] - foot[1])
        // How far it is to each wall. The windscreen leans: w = foot + (v - foot) * slope
        const side = way.x.sign().mul(wide).add(mid).sub(at.x).div(safe(way.x)), up = way.y.greaterThan(1e-4).select(float(roof).sub(at.y).div(way.y.max(1e-4)), float(99))
        const lean = way.z.sub(way.y.mul(slope)), front = lean.lessThan(- 1e-4).select(at.y.sub(foot[1]).mul(slope).add(foot[0]).sub(at.z).div(lean.min(- 1e-4)), float(99)), rear = way.z.greaterThan(1e-4).select(float(back).sub(at.z).div(way.z.max(1e-4)), float(99))
        const isFront = step(front, side.min(up).min(rear)), a = at.add(way.mul(front)), b = at.add(way.mul(side)), share = a.y.sub(foot[1]).div(head[1] - foot[1])
        const pane = smoothstep(soft.negate(), soft, a.y.sub(foot[1])).mul(smoothstep(soft.negate(), soft, float(head[1]).sub(a.y))).mul(smoothstep(soft.negate(), soft, mix(float(foot[2]), float(head[2]), share).sub(0.05).sub(a.x.sub(mid).abs())))
        const door = smoothstep(soft.negate(), soft, b.y.sub(belt)).mul(smoothstep(soft.negate(), soft, float(roof - 0.05).sub(b.y))).toVar()
        if(isFine)
            door.mulAssign(smoothstep(soft.negate(), soft, b.z.sub(post).abs().sub(0.05)))
        const c = at.add(way.mul(rear)), window = smoothstep(soft.negate(), soft, c.y.sub(belt + 0.03)).mul(smoothstep(soft.negate(), soft, float(roof - 0.05).sub(c.y))).mul(smoothstep(soft.negate(), soft, float(wide - 0.12).sub(c.x.sub(mid).abs())))
        return mix(mix(door.mul(step(side, up)), window, step(rear, side.min(up))), pane, isFront)
    }

    // The sun, the ways of the cabin and the sky, the same for its surfaces and for the glass of the dials
    getSky()
    {
        return this.sky ??= { turn: uniform(new THREE.Matrix3()), sun: uniform(new THREE.Vector3(0, 1, 0)), high: uniform(new THREE.Vector3(0, 1, 0)) }
    }

    // A real surface: the light of the sky was calculated for every corner by scripts/interiors.py, the sun comes through the windows as the car turns
    getMaterial(item)
    {
        const { lighting, fog } = this.game, { shell, light: picture } = item, { turn, sun, high } = this.getSky(), isFine = !this.game.quality.isMobile
        const ink = attribute('ink', 'vec4'), look = attribute('look', 'vec4'), own = attribute('position', 'vec3'), at = positionLocal
        const layer = ink.a.mul(255 / 32).round(), pick = (list) => { const value = uniform(new THREE.Vector4(...list.slice(0, 4))), other = uniform(new THREE.Vector4(...list.slice(4))); return mix(value.dot(this.getMask(layer)), other.dot(this.getMask(layer.sub(4))), step(3.5, layer)) }
        const deep = varying(pick(DEEP).mul(step(look.x, 0.95)))       // A mirror has none
        const spot = varying(look.z.lessThan(0.25).select(own.zy, look.z.lessThan(0.75).select(own.xz, own.xy)).div(pick(TILES)))
        const material = new MeshDefaultMaterial({
            colorNode: vec3(0), hasCoreShadows: false, hasDropShadows: false, hasLightBounce: false, hasFog: false, hasWater: false, hasReveal: false
        })
        material.outputNode = Fn(() =>
        {
            const grain = texture(this.surfaces, spot).depth(layer.add(0.01).floor().toInt()).toVar(), n = normalWorld.normalize().toVar(), view = cameraPosition.sub(positionWorld).normalize().toVar()
            // The slope of the grain, laid on the surface as it lies on the screen. Fades where it gets finer than a pixel
            const dx = dFdx(positionWorld), dy = dFdy(positionWorld), ux = dFdx(spot), uy = dFdy(spot), tx = dy.cross(n), ty = n.cross(dx), t = tx.mul(ux.x).add(ty.mul(uy.x)), b = tx.mul(ux.y).add(ty.mul(uy.y))
            const scale = t.dot(t).max(b.dot(b)).max(1e-12).inverseSqrt(), slope = grain.xy.sub(0.502).mul(2).mul(deep)
            const m = n.add(t.mul(scale).mul(slope.x).add(b.mul(scale).mul(slope.y)).mul(- 1)).normalize().toVar()
            // Hands and years: what is often touched is smoother and darker in places, larger than the grain
            const worn = isFine ? texture(this.surfaces, spot.mul(0.11).add(0.37)).depth(layer.add(0.01).floor().toInt()).z.sub(0.6).mul(deep.min(1)) : float(0)
            const metal = look.y, gloss = look.x.sub(grain.z.oneMinus().mul(0.16).mul(deep)).add(worn.mul(0.3)).clamp(0.03, 1), rough = gloss.oneMinus().max(0.06), alpha = rough.mul(rough)
            const base = ink.rgb.pow(2.2).mul(grain.z.mul(0.5).mul(deep.min(1)).add(float(1).sub(deep.min(1).mul(0.34)))).mul(worn.mul(- 0.35).add(1)).toVar()
            // Dust settles on what looks up
            base.assign(mix(base, vec3(0.3, 0.2, 0.12), n.y.smoothstep(0.35, 0.95).mul(grain.z.oneMinus().mul(0.7).add(0.3)).mul(inside.dirt).mul(0.32).mul(metal.oneMinus())))
            const day = lighting.colorUniform.mul(lighting.intensityUniform), haze = fog.color, open = texture(picture, uv()).rgb.toVar()
            open.assign(open.mul(open))
            const sky = mix(vec3(1), haze.div(haze.r.max(haze.g).max(haze.b).max(0.05)), 0.25).mul(day)
            // More from the windscreen than from below: that is what makes the grain visible in the shade
            const soft = open.mul(m.sub(n).dot(high).mul(1.5).add(1).max(0.2)).mul(sky).mul(2.3)
            const way = turn.mul(sun), facing = m.dot(lighting.directionUniform).clamp(0, 1), bright = open.g
            const lit = this.getWindows(shell, at, way, float(0.012), isFine).mul(smoothstep(0.012, 0.09, bright)).toVar()
            if(isFine)
            {
                // The shadow of the steering wheel
                const [ x, y, z, a, b, c ] = shell.wheel, middle = vec3(x, y, z), axis = vec3(a, b, c), [ R, r ] = shell.rim
                const go = middle.sub(at).dot(axis).div(way.dot(axis).abs().max(1e-3).mul(way.dot(axis).sign())), away = at.add(way.mul(go)).sub(middle).length()
                const shade = smoothstep(r * 1.2, r * 0.75, away.sub(R).abs()).max(smoothstep(0.075, 0.062, away))
                lit.mulAssign(shade.mul(step(0.03, go)).oneMinus())
            }
            const direct = day.mul(facing).mul(lit).mul(1.15)
            // Mirrored: the sky and the ground through a window, or the dark of the cabin
            m.assign(m.add(vec3(0, 0.1, 0).mul(step(0.95, look.x))).normalize())        // A mirror is set to the horizon
            const back = reflect(view.negate(), m).toVar(), isOut = step(shell.wide + 0.03, at.x.sub(shell.mid).abs()), round = back.x.atan(back.z)
            // The rougher, the more of all ways at once: that is the light which was calculated
            const seen = mix(this.getWindows(shell, at, turn.mul(back), rough.mul(0.5).add(0.02), false).mul(smoothstep(0, 0.05, bright)).max(isOut), bright.mul(0.8), rough.smoothstep(0.15, 0.75).mul(isOut.oneMinus()))
            // Far away there are hills: it is no picture of what is really there
            const hills = sin(round.mul(3)).mul(0.045).add(sin(round.mul(7.3).add(1)).mul(0.03)).add(sin(round.mul(19)).mul(0.01)).add(0.03), edge = rough.mul(0.5).add(0.012), horizon = smoothstep(edge.negate(), edge, back.y.sub(hills))
            const land = haze.mul(mix(vec3(0.34, 0.27, 0.2), vec3(0.6, 0.55, 0.5), back.y.smoothstep(- 0.5, 0.05)))
            const outside = mix(land, haze.mul(mix(float(1.15), float(1.75), back.y.smoothstep(0, 0.6))), horizon), around = mix(open.mul(sky).mul(0.32).add(0.004), outside, seen)
            const facet = m.dot(view).clamp(0.001, 1), f0 = mix(vec3(0.04), base, metal), glance = facet.oneMinus().pow(5).mul(gloss)
            const mirror = f0.add(gloss.max(f0).sub(f0).mul(glance)).mul(mix(float(1), rough.oneMinus().mul(0.5).add(0.5), metal.oneMinus()))
            // GGX for the sun
            const half = view.add(lighting.directionUniform).normalize(), h = m.dot(half).clamp(0, 1), a2 = alpha.mul(alpha).max(0.0008), d = h.mul(h).mul(a2.sub(1)).add(1), spark = a2.div(d.mul(d).mul(4)).mul(f0).mul(facing).min(3)
            const color = base.mul(metal.oneMinus()).mul(soft.add(direct)).add(around.mul(mirror)).add(spark.mul(day).mul(lit)).toVar()
            // At night the dials light what is around them
            const near = at.sub(vec3(...shell.dash)).length().div(0.3).pow(2).negate().exp()
            color.addAssign(base.mul(metal.mul(0.86).oneMinus()).mul(this.shine).mul(near.mul(0.55).add(0.015)).mul(vec3(1, 0.68, 0.36)))
            color.addAssign(ink.rgb.pow(2.2).mul(look.w).mul(this.shine.mul(0.8).add(0.35)))
            // Bright places keep their colour
            return vec4(color.negate().mul(1.3).exp().oneMinus(), 1)
        })()
        return material
    }

    // 1 in the place of a whole number 0 to 3
    getMask(layer)
    {
        return vec4(0, 1, 2, 3).sub(layer).abs().oneMinus().clamp(0, 1)
    }

    setSlots(item, slots)
    {
        // The screen in the middle comes last, over all the others
        slots = [ ...slots, ...this.screen.getSlots(item.name).map(one => ({ name: 'display', tint: [ 1, 1, 1 ], ...one })) ]
        const count = slots.length, position = new Float32Array(count * 12), place = new Float32Array(count * 8), tint = new Float32Array(count * 16), corner = new Float32Array(count * 12), index = [], geometry = new THREE.BufferGeometry(), matrix = new THREE.Matrix4(), point = new THREE.Vector3()
        item.slots = {}
        slots.forEach(({ name, m, w, h, uv: spot, tint: [ r, g, b ] }, i) =>
        {
            matrix.fromArray(m)
            ;[ [ - 1, - 1 ], [ 1, - 1 ], [ 1, 1 ], [ - 1, 1 ] ].forEach(([ x, y ], k) =>
            {
                point.set(x * w / 2, y * h / 2, 0).applyMatrix4(matrix).toArray(position, (i * 4 + k) * 3)
                // The last one: how much of it shines by itself
                tint.set([ r, g, b, name === 'face' || name === 'screen' ? 0 : 1 ], (i * 4 + k) * 4)
                corner.set([ x, y, name === 'display' ? 2 : name === 'glass' ? 1 : name === 'face' ? 0.5 : 0 ], (i * 4 + k) * 3)
            })
            index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3)
            if(name !== 'face' && name !== 'screen' && name !== 'glass' && name !== 'display')
                (item.slots[name] ??= []).push(i)
            this.putSpot(place, i, spot)
        })
        geometry.setIndex(index)
        geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
        geometry.setAttribute('uv', new THREE.BufferAttribute(place, 2))
        geometry.setAttribute('corner', new THREE.BufferAttribute(corner, 3))
        geometry.setAttribute('tint', new THREE.BufferAttribute(tint, 4))
        geometry.attributes.uv.setUsage(THREE.DynamicDrawUsage)
        geometry.attributes.tint.setUsage(THREE.DynamicDrawUsage)
        const { lighting } = this.game, material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), dot = texture(item.picture, uv()), tone = attribute('tint', 'vec4')
        const { turn } = this.getSky(), spot = attribute('corner', 'vec3'), { fog } = this.game
        material.outputNode = Fn(() =>
        {
            const day = lighting.colorUniform.mul(lighting.intensityUniform), away = spot.xy.length(), isScreen = step(1.5, spot.z), isGlass = step(0.75, spot.z).mul(isScreen.oneMinus()), isFace = step(0.25, spot.z).mul(isGlass.oneMinus()).mul(isScreen.oneMinus())
            // A printed face lies deep in its housing: darker under the upper edge
            const deep = mix(float(1), smoothstep(1.02, 0.55, spot.xy.add(vec2(0, 0.24)).length()).mul(0.62).add(0.3), isFace)
            const lit = dot.rgb.mul(tone.rgb).mul(mix(day.mul(0.62).mul(deep).add(this.shine.mul(vec3(0.85, 0.62, 0.36))), vec3(1), tone.a))
            // The glass is a little round, so what it mirrors moves over it
            const n = normalWorld, view = cameraPosition.sub(positionWorld).normalize(), back = reflect(view.negate(), n).toVar()
            const way = turn.mul(back).add(vec3(spot.x.mul(0.35), spot.y.mul(0.35), 0)).normalize(), seen = smoothstep(- 0.05, 0.75, way.y.add(way.x.mul(0.25)))
            const glance = n.dot(view).clamp(0, 1).oneMinus().pow(4).mul(0.6).add(0.055), alpha = seen.mul(glance).add(smoothstep(0.86, 1, away).mul(0.12)).mul(step(away, 1))
            // As bright as one can read it by day, softer in the dark
            const shown = texture(this.screen.texture, uv()).rgb.mul(day.r.max(day.g).max(day.b).clamp(0, 1).mul(0.42).add(0.58))
            return mix(mix(vec4(lit, dot.a), vec4(fog.color.mul(day.max(0.2)).mul(1.1), alpha), isGlass), vec4(shown, 1), isScreen)
        })()
        geometry.computeVertexNormals()
        const mesh = item.dash = new THREE.Mesh(geometry, material)
        mesh.frustumCulled = false
        mesh.renderOrder = 8
        item.group.add(mesh)
        item.materials.push(material)
        item.shown = {}
    }

    putSpot(array, i, [ x0, y0, x1, y1 ])
    {
        array.set([ x0, y1, x1, y1, x1, y0, x0, y0 ], i * 8)
    }

    // Only what changed goes to the graphics chip
    write(name, glyph)
    {
        const { item } = this, spots = item.slots[name]
        if(!spots || item.shown[name] === glyph)
            return
        item.shown[name] = glyph
        const { uv: places } = item.dash.geometry.attributes
        for(const i of spots)
            this.putSpot(places.array, i, item.glyphs[glyph] ?? item.glyphs[' '])
        places.needsUpdate = true
        this.updates++
    }

    paint(name, tint)
    {
        const { item } = this, spots = item.slots[name], key = tint.join()
        if(!spots || item.shown[`${name}*`] === key)
            return
        item.shown[`${name}*`] = key
        const { tint: tints } = item.dash.geometry.attributes
        for(const i of spots)
            for(let k = 0; k < 4; k++)
                tints.array.set(tint, (i * 4 + k) * 4)
        tints.needsUpdate = true
        this.updates++
    }

    // Drops, snow, mud and dust on the windscreen, and the two fans the wipers keep clear
    setGlass(item, corners, { long, high, pivots })
    {
        const [ a, b, c, d ] = corners.map(corner => new THREE.Vector3(...corner)), geometry = new THREE.BufferGeometry().setFromPoints([ a, b, c, d ])
        // In metres on the glass, from the middle of its foot
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute([ a.x, 0, b.x, 0, c.x, high, d.x, high ], 2))
        geometry.setIndex([ 0, 1, 2, 0, 2, 3 ])
        const { rain, snow, mud, dust, phase, clear, time } = this.glass ??= Object.fromEntries([ 'rain', 'snow', 'mud', 'dust', 'phase', 'clear', 'time' ].map(name => [ name, uniform(0) ]))
        const { lighting } = this.game, isFine = !this.game.quality.isMobile
        const hash = (p) => fract(sin(p.dot(vec2(127.1, 311.7))).mul(43758.5453)), at = uv()
        // Since when the last blade came by, 0 to 1 of a whole way. 1 where none does
        const age = Fn(() =>
        {
            const old = float(1).toVar()
            for(const [ x, y ] of Object.values(pivots))
            {
                const p = at.sub(vec2(x, y)), far = p.length(), turn = p.y.atan(p.x).sub(0.09).div(1.75)
                const isIn = step(far, long * 1.0).mul(step(long * 0.3, far)).mul(step(0, turn)).mul(step(turn, 1))
                const one = turn.clamp(0, 1).mul(2).oneMinus().acos().div(Math.PI * 2), back = one.oneMinus()
                const since = phase.greaterThanEqual(back).select(phase.sub(back), phase.greaterThanEqual(one).select(phase.sub(one), phase.add(one)))
                old.assign(mix(old, since.clamp(0, 1).mul(0.55), isIn.mul(clear)))
            }
            return old
        })()
        const layer = (size, amount, seed) =>
        {
            const cell = at.mul(size), id = floor(cell), r = hash(id.add(seed)), turn = floor(time.mul(r.mul(0.5).add(0.35)).add(r.mul(9))), r2 = hash(id.add(turn.mul(7.3)).add(seed)), r3 = hash(id.yx.add(turn).add(seed))
            const p = fract(cell).sub(vec2(r2.mul(0.5).add(0.25), r3.mul(0.5).add(0.25))), big = r2.mul(0.13).add(0.09)
            return smoothstep(big, big.mul(0.55), p.length()).mul(step(r3, amount)).mul(p.y.div(big).mul(0.5).add(0.75))
        }
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
        material.outputNode = Fn(() =>
        {
            const old = age.toVar(), wet = rain.mul(old.mul(1.3).clamp(0, 1)), day = lighting.colorUniform.mul(lighting.intensityUniform)
            const drops = layer(34, wet.mul(0.8), 0).toVar()
            isFine && drops.assign(drops.max(layer(71, wet.mul(0.9), 3.7).mul(0.8)))
            const flakes = layer(46, snow.mul(old.mul(1.4).clamp(0, 1)).mul(0.7), 9.1).mul(1)
            // Thick at the edges, thin where one looks through
            const rough = sin(at.x.mul(31).add(sin(at.y.mul(23)))).mul(sin(at.y.mul(37).add(sin(at.x.mul(19))))).mul(0.5).add(0.5), side = smoothstep(high * 0.55, 0, at.y).mul(0.65).add(0.35)
            const spots = layer(23, mud.mul(old).mul(0.55), 5.3), film = dust.mul(rough.mul(0.5).add(0.5)).mul(side).mul(old).mul(0.5).add(mud.mul(side).mul(old).mul(rough).mul(0.28))
            const veil = wet.mul(0.05).add(snow.mul(old).mul(0.06))
            const alpha = drops.mul(0.42).max(flakes.mul(0.9)).max(spots.mul(0.85)).max(film).add(veil).clamp(0, 0.92)
            const soil = mix(vec3(0.42, 0.27, 0.16), vec3(0.09, 0.055, 0.03), mud.greaterThan(dust).select(float(1), float(0)))
            const tone = mix(mix(soil, vec3(0.62, 0.68, 0.74), smoothstep(0.02, 0.2, drops.max(veil.mul(3)))), vec3(0.95, 0.97, 1), smoothstep(0.1, 0.4, flakes))
            return vec4(tone.mul(day), alpha)
        })()
        const mesh = item.glass = new THREE.Mesh(geometry, material)
        mesh.frustumCulled = false
        mesh.renderOrder = 7
        mesh.visible = false
        item.group.add(mesh)
        item.materials.push(material)
    }

    /**
     * In and out
     */
    setCut(isOn)
    {
        inside.isOn.value = isOn ? 1 : 0
        if(isOn && this.item)
        {
            const { rear, wide, low, glass } = this.item.cut
            inside.box.value.set(rear, wide, low, 0)
            inside.glass.value.set(...glass)
        }
    }

    // The lens of the driver, and that of everybody else afterwards
    setLens(isOn)
    {
        const { view } = this.game
        if(isOn && !this.lens)
            this.lens = { near: view.defaultCamera.near }
        if(!isOn && !this.lens)
            return
        const { glance } = this, usual = isOn ? this.getUsual() : null, fov = isOn && glance.amount > 0 ? usual + (glance.to.fov - usual) * glance.share : usual, near = isOn ? NEAR : this.lens.near
        for(const camera of [ view.defaultCamera, view.camera ])
            if(isOn ? camera.fov !== fov || camera.near !== near : true)
            {
                if(isOn)
                    camera.fov = fov
                // Chase.js puts its own angle back with the next picture
                camera.near = near
                camera.updateProjectionMatrix()
            }
        if(!isOn)
            this.lens = null
    }

    // A little duller in here. The same sounds, one more filter behind all of them, and flat again outside
    setSound(isOn)
    {
        const context = Howler.ctx, out = Howler.masterGain
        if(!context || !out || !this.filter && !isOn)
            return
        if(!this.filter)
        {
            this.filter = context.createBiquadFilter()
            this.filter.type = 'highshelf'
            this.filter.frequency.value = 1500
            this.filter.gain.value = 0
            out.disconnect()
            out.connect(this.filter).connect(context.destination)
        }
        this.filter.gain.setTargetAtTime(isOn ? - 7 : 0, context.currentTime, 0.12)
    }

    show(isShown)
    {
        if(this.isShown === isShown)
            return
        this.isShown = isShown
        if(this.item)
            this.item.group.visible = isShown
        this.setCut(isShown)
        this.setLens(isShown)
        this.setSound(isShown)
        if(this.game.world.rain)
            this.game.world.rain.room.value = isShown ? 3.2 : 0
        document.documentElement.classList.toggle('is-in-cabin', isShown)
        this.drop()
        this.look(false)
        this.glance.amount = 0
        this.setName(isShown && this.game.view.chase.isSteady())
        isShown || this.pad.hide()
        this.mouse = null
        this.point(null)
        this.game.layout?.settle()
        this.reset()
    }

    // On a phone the button of the camera is there twice: in the cabin the lower one looks at the switches
    setName(isShown)
    {
        const { view } = this.kit.buttons, name = isShown ? 'Look at the switches' : this.viewName ??= view.title
        this.viewName ??= view.title
        view.title = name
        view.setAttribute('aria-label', name)
    }

    reset()
    {
        this.head.reset()
        this.place = null
        this.weather = {}
        this.isFresh = true
    }

    get canShow()
    {
        const { view, party, studio, plane } = this.game, { chase } = view
        return this.isWanted && !!this.item && this.item.name === this.truck.name && this.truck.group.visible && chase.active && chase.amount === 1 && !(this.kit.cockpit.isPicking && this.kit.cockpit.isRear) && !chase.isDrone && !chase.film && !party?.watch.isOn && view.mode === view.constructor.MODE_DEFAULT && !(view.cinematic.progress > 0) && !(studio?.progress > 0) && !(plane?.progress > 0)
    }

    /**
     * Every picture, after the car has its place
     */
    update(delta)
    {
        if(!this.isWanted)
        {
            this.turn++
            this.asked = null
            this.show(false)
            this.prepare(delta)
            return this.getOut(delta)
        }
        if(this.item?.name !== this.truck.name)
        {
            this.show(false)
            this.ask(this.truck.name)
            return this.getOut(delta)
        }
        if(!this.canShow || !this.isShown && this.getIn(delta))
        {
            this.show(false)
            return this.canShow || this.getOut(delta)
        }
        this.show(true)
        this.updateParts(delta)
        this.updateDash()
        this.updateWeather(delta)
        this.touch.update(delta)
        this.updateCamera(delta)
        this.updateHands(delta)
        this.screen.update(delta)
        this.pad.update()
        this.isFresh = false
    }

    /**
     * Into the seat and out of it: from wherever the camera stood, as the car sees it, so it may drive on meanwhile
     */
    keep(pose)
    {
        const { camera } = this.game.view, { position, quaternion } = this.game.physicalVehicle, turn = this.turns.inverse.copy(quaternion).invert()
        pose.position.copy(camera.position).sub(position).applyQuaternion(turn)
        pose.quaternion.copy(turn).multiply(camera.quaternion)
        pose.fov = camera.fov
    }

    // "share" of the way from where the camera is now to a kept place
    blend(pose, share)
    {
        const { camera, defaultCamera } = this.game.view, { position, quaternion } = this.game.physicalVehicle
        const at = this.vectors.speed.copy(pose.position).applyQuaternion(quaternion).add(position), turn = this.turns.inverse.copy(quaternion).multiply(pose.quaternion), fov = camera.fov + (pose.fov - camera.fov) * share
        for(const one of [ defaultCamera, camera ])
        {
            one.position.lerp(at, share)
            one.quaternion.slerp(turn, share)
            one.fov = fov
            one.updateProjectionMatrix()
            one.updateMatrixWorld()
        }
    }

    // True as long as one is still outside
    getIn(delta)
    {
        const { board, item, truck } = this, { chase, camera } = this.game.view
        if(board.amount === 0)
        {
            this.isCalm = chase.reduced
            if(this.isCalm || !board.isKept || camera.position.distanceTo(this.game.physicalVehicle.position) > BOARD.far)
            {
                board.amount = 1
                return false
            }
        }
        board.isIn = true
        board.amount = Math.min(1, board.amount + delta / BOARD.in)
        const share = board.amount * board.amount * (3 - 2 * board.amount)
        // The seat, as the car stands
        truck.body.updateWorldMatrix(true, false)
        item.group.updateMatrix()
        item.group.matrixWorld.multiplyMatrices(truck.body.matrixWorld, item.group.matrix)
        const { vehicle = this.game.physicalVehicle } = this, turn = this.turns.inverse.copy(vehicle.quaternion).invert()
        board.to.position.copy(item.eye.bone.position).applyMatrix4(item.group.matrixWorld).sub(vehicle.position).applyQuaternion(turn)
        truck.body.getWorldQuaternion(this.turns.base).multiply(item.group.quaternion).multiply(this.turns.look.setFromEuler(this.turns.euler.set(this.getDown(), 0, 0)))
        board.to.quaternion.copy(turn).multiply(this.turns.base)
        board.to.fov = this.getUsual()
        this.blend(board.from, 1)
        this.blend(board.to, share)
        share > BOARD.door - 0.22 && this.setFade(true)
        return share < BOARD.door
    }

    getOut(delta)
    {
        const { board } = this
        if(board.amount > 0)
        {
            const { chase, camera } = this.game.view
            // Still on the way in, or something else took the camera
            if(!this.kit.isOn || !chase.active || chase.amount < 1 || this.isCalm || board.isIn || camera.position.distanceTo(this.game.physicalVehicle.position) > BOARD.far)
                board.amount = 0
            else
            {
                board.amount = Math.max(0, board.amount - delta / BOARD.out)
                this.blend(board.to, board.amount * board.amount * (3 - 2 * board.amount))
            }
            board.isIn = false
        }
        if(board.amount === 0)
        {
            this.keep(board.from)
            board.isKept = this.kit.isOn
        }
        this.touch.wasAble && this.touch.update(delta)
        this.setFade(board.amount > 0.8)
    }

    // The moment the car around the camera is changed for the cabin
    setFade(isDark)
    {
        if(isDark !== !!this.isDark)
            this.touch.element.classList.toggle('is-dark', this.isDark = isDark)
    }

    // Turns a part around one of its own axes, away from how it was built
    bend(name, axis, angle)
    {
        const part = this.item.parts[name]
        if(!part || part[axis] === angle || !Number.isFinite(angle))
            return
        part[axis] = angle
        const { euler, look } = this.turns
        part.bone.quaternion.copy(part.rest).multiply(look.setFromEuler(euler.set(part.x ?? 0, part.y ?? 0, part.z ?? 0)))
    }

    updateParts(delta)
    {
        const { trail, kit, item } = this, { physicalVehicle: vehicle } = this.game, { box } = trail, { parts } = item
        const ease = (name, wanted, speed) => { const part = parts[name]; if(!part) return 0; return part.value = this.isFresh || part.value === undefined ? wanted : part.value + (wanted - part.value) * (1 - Math.exp(- delta * speed)) }
        const dial = (name, value, speed) => { parts[name] && this.bend(name, 'z', getNeedle(parts[name], ease(name, value, speed))) }
        dial('speed_needle', box.kmh, 14)
        dial('rpm_needle', kit.isRunning ? box.rpm / 1000 : 0, 18)
        dial('fuel_needle', trail.fuel, 3)
        dial('temperature_needle', box.train?.coolant ?? (trail.heat ? 115 : 85), 2)
        dial('fluid_needle', box.train?.fluid ?? 80, 2)
        dial('psi_needle', trail.psi, 5)
        // Leaning, as the body really stands
        const { side } = this.vectors, lean = this.lean = getLean(vehicle.forward, side.set(0, 0, 1).applyQuaternion(vehicle.quaternion), vehicle.upward)
        for(const [ name, value ] of [ [ 'inclinometer_pitch', lean.pitch ], [ 'inclinometer_roll', - lean.roll ] ])
            this.bend(name, 'z', ease(name, clamp(value, - 0.9, 0.9), 9))
        this.bend('steering_wheel', 'z', this.touch.isClean ? this.touch.getTurn(delta, vehicle.steer, vehicle.steeringAmplitude) : vehicle.steer * STEERING)
        this.bend('accelerator_pedal', 'x', ease('accelerator_pedal', clamp(box.pedal, 0, 1), 20) * 0.3)
        this.bend('brake_pedal', 'x', ease('brake_pedal', clamp(vehicle.car.pedal, 0, 1), 20) * 0.26)
        this.bend('handbrake', 'x', ease('handbrake', vehicle.handbrake ? 1 : 0, 10) * (parts.handbrake?.pull ?? 0) * Math.PI / 180)
        const gear = GEARS[trail.gear] ?? GEARS.N, swing = (parts.gear_selector?.swing ?? 0) * Math.PI / 180
        // From one side to the other through the middle, as its gate lets it
        const { across = gear.x } = parts.gear_selector, isAcross = !this.isFresh && Math.abs(across - gear.x) > 0.25
        ease('gear_selector', isAcross ? 0.5 : gear.y, 20)
        this.bend('gear_selector', 'x', (parts.gear_selector.value - 0.5) * 2 * swing)
        parts.gear_selector.across = this.isFresh ? gear.x : isAcross && Math.abs(parts.gear_selector.value - 0.5) > 0.15 ? across : across + (gear.x - across) * (1 - Math.exp(- delta * 20))
        this.bend('gear_selector', 'z', - (parts.gear_selector.across - 0.5) * 2 * swing)
    }

    updateDash()
    {
        const { trail, kit } = this, { box } = trail
        const { lever, real } = getGears(trail.gear, box.place, box.gear, kit.isRunning)
        this.write('place0', lever[0])
        this.write('place1', lever[1])
        this.write('gear', real)
        const speed = String(Math.min(199, Math.round(box.kmh))).padStart(3, ' ')
        for(let i = 0; i < 3; i++)
            this.write(`speed${i}`, speed[i])
        const lamps = this.lamps = getLamps({ isRunning: kit.isRunning, heat: trail.heat, fuel: trail.fuel, isParked: !!this.game.physicalVehicle.handbrake, locks: trail.locks, damage: trail.damage, engine: trail.parts.engine, isWinching: trail.winch.isOn, isTowed: !!kit.rope.partner, lights: kit.lights })
        for(const name in lamps)
            this.paint(`lamp-${name}`, lamps[name] ? [ ...LAMPS[lamps[name]], 1 ] : [ ...OFF, 0.4 ])
        // The bars of a screen: as many as the engine turns
        for(const [ name, share ] of [ [ 'bar', kit.isRunning ? box.rpm / 5000 : 0 ], [ 'tank', trail.fuel ], [ 'heat', ((box.train?.coolant ?? 85) - 40) / 90 ] ])
            for(let i = 0; this.item.slots[`${name}${i}`]; i++)
            {
                const count = name === 'bar' ? 25 : 8, isRed = name === 'bar' ? i >= 20 : name === 'tank' ? i < 1 : i >= 6
                this.paint(`${name}${i}`, i < Math.round(share * count) ? isRed ? [ 1, 0.14, 0.06, 1 ] : [ 1, 0.52, 0.08, 1 ] : [ 0.11, 0.08, 0.05, 1 ])
            }
        const wanted = Math.max(trail.dark, kit.lights ? 0.35 : 0) * (kit.isRunning || kit.starting > 0 ? 1 : 0.55)
        this.shine.value += (wanted - this.shine.value) * 0.1
    }

    updateWeather(delta)
    {
        const { trail, item, wipe, glass } = this, { weather } = this.game
        const now = getWeather({ map: trail.run?.map ?? null, rain: Math.max(trail.hazards?.rain ?? 0, trail.run ? 0 : weather?.rain?.value ?? 0), isSnowing: this.isSnowing(), dirt: inside.dirt.value })
        for(const name of [ 'rain', 'snow', 'mud', 'dust' ])
            glass[name].value += (now[name] - glass[name].value) * (this.isFresh ? 1 : 1 - Math.exp(- delta * 1.5))
        const most = Math.max(glass.rain.value, glass.snow.value, glass.mud.value, glass.dust.value)
        item.glass.visible = most > 0.03
        glass.time.value = (glass.time.value + delta) % 600
        // They always go home before they stop
        const isMoving = (wipe.choice ?? now.isWiping) && this.kit.isRunning
        if(isMoving || wipe.phase > 0)
        {
            const next = wipe.phase + delta / (WIPE * (now.rain > 0.5 ? 1 : 1.6))
            wipe.phase = next < 1 ? next : isMoving ? next % 1 : 0
        }
        glass.phase.value = wipe.phase
        this.sounds.wipe(wipe.phase)
        glass.clear.value = clamp(glass.clear.value + (isMoving ? delta * 1.5 : - delta * 0.25), 0, 1)
        const turn = 0.09 + (1 - Math.cos(wipe.phase * Math.PI * 2)) / 2 * 1.75 - 0.05
        this.bend('wiper_left', 'z', turn)
        this.bend('wiper_right', 'z', turn)
        this.weather = now
    }

    isSnowing()
    {
        // The white part below the summit, and a storm on the way there
        return this.trail.run?.map === 'peak' && (this.trail.kind === 'snow' || (this.trail.hazards?.wind ?? 0) > 0.35)
    }

    updateCamera(delta)
    {
        const { view, physicalVehicle: vehicle } = this.game, { chase, camera, defaultCamera } = view, { item, truck, turns, vectors } = this
        const share = this.glance.share = this.updateGlance(delta), { to } = this.glance
        this.setLens(true)
        // Not further than a head turns
        Object.assign(chase.look, getLook(chase.look.yaw, chase.look.pitch))
        truck.body.updateWorldMatrix(true, false)
        item.group.updateMatrix()
        item.group.matrixWorld.multiplyMatrices(truck.body.matrixWorld, item.group.matrix)
        // Somewhere else at once: a checkpoint, the winch of a friend, another map
        const { position } = vehicle
        if(this.place && this.place.distanceTo(position) > 4)
            this.head.reset()
        ;(this.place ??= new THREE.Vector3()).copy(position)
        const speed = vectors.speed.copy(vehicle.chassis.physical.body.linvel()).applyQuaternion(turns.inverse.copy(vehicle.quaternion).invert())
        const at = this.head.update(delta, [ speed.z, speed.y, - speed.x ], this.isCalm ? 0 : 1)
        const eye = vectors.eye.copy(item.eye.bone.position)
        eye.x += at[0] + GLANCE.lean[0] * share
        eye.y += at[1] + GLANCE.lean[1] * share
        eye.z += at[2] + GLANCE.lean[2] * share
        eye.applyMatrix4(item.group.matrixWorld)
        truck.body.getWorldQuaternion(turns.base).multiply(item.group.quaternion)
        const down = this.getDown(), beside = this.touch.aside * this.touch.share, x = share ? down + (to.pitch - down) * share : down
        turns.look.setFromEuler(turns.euler.set(x - chase.look.pitch - at[2] * 0.35 + at[1] * 0.4, chase.look.yaw + beside + (share ? (to.yaw - beside) * share : 0), (share ? to.roll * share : 0) - at[0] * 0.5))
        for(const one of [ defaultCamera, camera ])
        {
            one.position.copy(eye)
            one.quaternion.copy(turns.base).multiply(turns.look)
            one.updateMatrixWorld()
        }
        // The last part of the way in
        const { board } = this
        board.isIn = false
        this.keep(board.to)
        if(board.amount < 1)
        {
            board.amount = Math.min(1, board.amount + delta / BOARD.in)
            this.blend(board.from, 1 - board.amount * board.amount * (3 - 2 * board.amount))
        }
        this.setFade(false)
        this.game.world.rain?.eye.value.set(eye.x, eye.z)
        // The sun as the cabin sees it
        const { turn, sun, high } = this.sky, { directionUniform } = this.game.lighting
        turn.value.setFromMatrix4(turns.matrix.makeRotationFromQuaternion(turns.inverse.copy(turns.base).invert()))
        sun.value.copy(directionUniform.value)
        high.value.set(0, 0.62, - 0.78).applyQuaternion(turns.base)
    }

    // For the tests and the report
    getCost()
    {
        const { item } = this
        return item && { key: item.key, triangles: item.triangles, draws: 2 + (item.glass.visible ? 1 : 0), kept: this.kept.size }
    }
}
