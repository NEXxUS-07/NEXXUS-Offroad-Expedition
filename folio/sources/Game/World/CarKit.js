import { Beams, blink, FOG, getHazards, getLenses, getPair, setBlink } from './Lamps.js'
import { soaked } from './Wet.js'
import * as THREE from 'three/webgpu'
import { positionLocal, uniform, vec4 } from 'three/tsl'
import { Howler } from 'howler'
import { getOut } from '../Personal.js'
import { Game } from '../Game.js'
import { clamp } from '../utilities/maths.js'
import { TowRope } from './TowRope.js'
import { Cockpit } from './Cockpit.js'
import { Cabin } from './Cabin.js'
import { Rollover } from './Recovery/Rollover.js'

const LIGHTS = [ 'Lights off', 'Fog lights', 'High beam', 'Roof lights' ]
const FOG_KEY = 'car-fog'
const CRANK = 1.15          // Seconds of the starter

const TWICE = 400                   // Milliseconds between two presses that belong together

/**
 * What every car has besides its wheels: the key, a handbrake, a horn, lamps, a radio, the view over the bonnet and a tow rope.
 * The lamps light the ground without a real light: see setLamps() in Ligthing.js
 */
export class CarKit
{
    constructor(trail)
    {
        this.game = Game.getInstance()
        this.trail = trail
        this.truck = trail.truck
        this.isOn = false
        this.isParked = false
        this.isRunning = false
        this.lights = 0
        this.isHazard = false
        this.fogChoice = 'yellow'
        try { this.fogChoice = localStorage.getItem(FOG_KEY) === 'white' ? 'white' : 'yellow' } catch(error) {}
        this.fog = this.fogChoice
        this.power = 0
        this.flicker = 0
        this.forward = new THREE.Vector3()
        this.element = this.game.domElement.querySelector('.js-car-kit')
        this.buttons = Object.fromEntries([ ...this.element.querySelectorAll('[data-kit]') ].map(button => [ button.dataset.kit, button ]))
        this.rope = new TowRope(this)
        this.cockpit = new Cockpit(this)
        this.cabin = new Cabin(this)
        this.rollover = new Rollover(this)
        this.setGlow()
        this.setInputs()
        this.setTaps()
        this.game.radio?.live.onChange(() => { this.buttons.radio.classList.toggle('is-on', this.game.radio.live.isOn) })
    }

    // Small bright discs: white in front, red behind
    setGlow()
    {
        const make = (colour, turn) =>
        {
            const power = uniform(0), material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
            const c = uniform(new THREE.Color(colour)), near = positionLocal.length().oneMinus().clamp(0, 1)
            material.outputNode = vec4(c.mul(near.pow(2.5).mul(2).mul(power)), 1)
            const geometry = new THREE.CircleGeometry(1, 14)
            return [ - 1, 1 ].map(side =>
            {
                const mesh = new THREE.Mesh(geometry, material)
                const holder = new THREE.Group()
                holder.rotation.y = turn
                holder.userData = { side, power, colour: c }
                holder.add(mesh)
                holder.visible = false
                this.truck.body.add(holder)
                return holder
            })
        }
        this.front = make('#fff0c8', Math.PI / 2)
        this.back = make('#ff2a18', - Math.PI / 2)
        this.low = make('#ffb43a', Math.PI / 2)          // The fog lamps in the bumper
        this.roof = make('#fff4d8', Math.PI / 2)
        this.beams = new Beams(this.truck.body)
    }

    // Where the lamps are on this car
    fit()
    {
        const { geometry } = this.truck.body
        geometry.boundingBox ?? geometry.computeBoundingBox()
        this.nose = geometry.boundingBox.max.x
        for(const mesh of [ ...this.hazards ?? [], this.reverse ])
            mesh?.removeFromParent()
        const { name } = this.truck, lenses = getLenses(name)
        this.hazards = getHazards(name)
        this.reverse = getPair(name, 'reverse', 'reverse', 0.11, - 1)
        this.truck.body.add(...this.hazards, this.reverse)
        this.beams.mesh.position.set(this.nose, lenses.head[1], 0)
        for(const [ list, [ x, y, z ], size ] of [ [ this.front, lenses.head, 0.2 ], [ this.back, lenses.tail, 0.15 ], [ this.low, lenses.fog, 0.12 ], [ this.roof, lenses.roof, 0.17 ] ])
            for(const holder of list)
            {
                holder.position.set(x, y, holder.userData.side * z)
                holder.scale.setScalar(size)
            }
    }

    setInputs()
    {
        const { inputs, view, radio } = this.game
        inputs.addActions([
            { name: 'handbrake', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.Space', 'Gamepad.triangle' ] },
            { name: 'lights', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyJ' ] },
            { name: 'hazard', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.Semicolon' ] },
            { name: 'carWindow', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.Slash' ] },
            { name: 'towRope', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyO' ] }
        ])
        inputs.events.on('carWindow', ({ active }) => { if(active && this.cabin?.isShown) this.cabin.turnWindow() })
        inputs.events.on('handbrake', ({ active }) => { if(this.isOn) this.holdBrake(!!active) })
        inputs.events.on('lights', ({ active }) => { if(active && this.isOn) this.changeLights() })
        inputs.events.on('hazard', ({ active }) => { if(active && this.isOn) this.changeHazard() })
        inputs.events.on('towRope', ({ active }) => { if(active && this.isOn) this.rope.toggle() })

        const press = {
            start: () => { this.turnKey() },
            brake: () => { this.pullBrake() },
            lights: () => { this.changeLights() },
            hazard: () => { this.changeHazard() },
            view: () => { this.cabin.isShown && view.chase.isSteady() ? this.cabin.look(!this.cabin.glance.isOn) : view.chase.toggle() },
            radio: () => { radio?.live.toggle() },
            station: () => { radio?.live.next() },
            tow: () => { this.rope.toggle() }
        }
        for(const [ name, button ] of Object.entries(this.buttons))
        {
            for(const type of [ 'touchstart', 'wheel' ])
                button.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
            button.addEventListener('contextmenu', (event) => { event.preventDefault() })
            button.addEventListener('pointerdown', (event) => { event.stopPropagation(); name === 'horn' && this.honk(true) })
            if(name === 'horn')
                for(const type of [ 'pointerup', 'pointerleave', 'pointercancel' ])
                    button.addEventListener(type, () => { this.honk(false) })
            else
                button.addEventListener('click', () => { button.blur(); press[name]() })
        }
    }

    // Orange button: the view from the front, in the cabin of a phone the look at the switches
    get isLooking()
    {
        const { chase } = this.game.view
        return this.cabin.isShown && chase.isSteady() ? this.cabin.glance.isOn : !!chase.isFront
    }

    // Standing still, a tap on a rock, a tree or the slope takes the rope of the winch there
    setTaps()
    {
        const { canvasElement, viewport, view } = this.game, ray = new THREE.Raycaster(), point = new THREE.Vector2()
        let down = null
        canvasElement.addEventListener('pointerdown', ({ clientX, clientY, isPrimary, button }) => { down = isPrimary && button === 0 ? { x: clientX, y: clientY, time: performance.now() } : null })
        canvasElement.addEventListener('pointerup', ({ clientX, clientY }) =>
        {
            const { trail, cockpit } = this
            // Only while the winch asks where to
            if(!down || !cockpit.isPicking || trail.winch.isOn && (trail.other.isOn || trail.winch.isRear === cockpit.isRear) || performance.now() - down.time > 350 || Math.hypot(clientX - down.x, clientY - down.y) > 8)
                return
            ray.setFromCamera(point.set(clientX / viewport.width * 2 - 1, 1 - clientY / viewport.height * 2), view.camera)
            const place = trail.getSurface(ray.ray.origin, ray.ray.direction)
            place && cockpit.stop()
            place ? trail.pull(place, cockpit.isRear) : trail.warn('Too far for the rope', 'gust')
        })
    }

    // Two tones, as long as it is pressed. Friends hear it too
    honk(isHeld)
    {
        this.buttons.horn.classList.toggle('is-on', isHeld)
        this.cockpit.acts.horn.classList.toggle('is-on', isHeld)
        const context = Howler.ctx
        if(!isHeld)
        {
            if(this.horn)
            {
                const { gain, tones } = this.horn, now = context.currentTime
                gain.gain.setTargetAtTime(0, now, 0.03)
                tones.forEach(tone => tone.stop(now + 0.25))
                this.horn = null
            }
            return
        }
        if(this.horn)
            return
        this.game.player.honk()
        this.game.party?.isOn && this.game.party.link.say({ e: 'honk' })
        this.game.world.animals?.scare?.()
        if(!context || context.state !== 'running' || this.game.audio.mute.active)
            return
        const gain = context.createGain(), filter = context.createBiquadFilter()
        filter.type = 'lowpass'
        filter.frequency.value = 2200
        gain.gain.value = 0
        gain.gain.setTargetAtTime(0.13, context.currentTime, 0.015)
        filter.connect(gain).connect(getOut())
        const tones = [ 311, 392, 313 ].map((frequency) =>
        {
            const tone = context.createOscillator()
            tone.type = 'sawtooth'
            tone.frequency.value = frequency
            tone.connect(filter)
            tone.start()
            return tone
        })
        this.horn = { gain, tones }
    }

    // The lever: who lets it go wants the car free, also from the automatic brake
    // Held as long as the key is down. Pressed twice in a row it stays, and twice again lets it go
    holdBrake(isHeld)
    {
        const now = performance.now(), isNew = isHeld && !this.isHeld
        this.isHeld = isHeld
        if(!isNew)
            return
        const isTwice = now - (this.pressed ?? - Infinity) < TWICE
        this.pressed = isTwice ? - Infinity : now
        isTwice && this.pullBrake()
    }

    pullBrake()
    {
        this.willPark = false
        this.park(!this.isParked)
        this.isParked || this.trail.box.take(false)
    }

    // Stopped by the key and standing on its wheels: the driver has parked. Once for each time, and never against a rope
    parkAlone(delta)
    {
        const { trail, rope } = this, { physicalVehicle: vehicle } = this.game
        if(this.isRunning || this.starting > 0)
            this.willPark = false
        if(!this.willPark)
            return
        const isStill = trail.box.kmh < 1.2 && vehicle.wheels.inContactCount > 2 && vehicle.upward.y > 0.6 && !trail.winch.isOn && !trail.other.isOn && !rope.partner
        this.still = isStill ? (this.still ?? 0) + delta : 0
        if(this.still > 0.4)
        {
            this.willPark = false
            this.isParked = true
        }
    }

    // A small sign at the brake: P for the parking brake, or the automatic one. None on a phone
    showBrake()
    {
        const sign = this.isParked ? 'P' : this.trail.box.isHeld ? 'AUTO HOLD' : ''
        if(sign === this.sign)
            return
        this.sign = sign
        const element = this.brakeSign ??= this.game.domElement.querySelector('.js-brake-sign')
        element.textContent = sign
        element.hidden = !sign
        element.classList.toggle('is-parked', this.isParked)
        element.setAttribute('aria-label', this.isParked ? 'Parking brake on' : 'Auto hold')
        const button = this.brakeButton ??= this.game.domElement.querySelector('.js-cockpit .is-brake')
        sign ? button.dataset.sign = this.isParked ? 'P' : 'HOLD' : delete button.dataset.sign
    }

    park(isParked)
    {
        if(this.isParked === isParked)
            return
        this.isParked = isParked
        this.showBrake()
        this.game.audio.groups.get('click')?.play()
        this.game.haptics?.play('road', 1)
    }

    // Off, fog in the colour of last time, fog in the other one, high beam, roof
    changeLights(value = null)
    {
        const isOther = value === null && this.lights === 1 && this.fog === this.fogStart
        value ??= isOther ? 1 : (this.lights + 1) % 4
        this.fog = isOther ? this.fog === 'white' ? 'yellow' : 'white' : this.fogChoice
        if(!isOther)
            this.fogStart = this.fog
        this.fogTime = 0
        this.isChosen = true            // No longer by itself
        this.lights = value
        this.game.audio.groups.get('click')?.play()
        const text = value === 1 ? `Fog lights: ${this.fog}` : LIGHTS[value]
        this.trail.run ? this.trail.warn(text, 'gust') : this.game.world.arena.hud.say(text, 1)
    }

    // Whoever drives on with a colour wants it the next time as well: just passing by to the high beam is no choice
    keepFog(delta)
    {
        if(this.lights !== 1 || this.fog === this.fogChoice || (this.fogTime = (this.fogTime ?? 0) + delta) < 3)
            return
        this.fogChoice = this.fog
        try { localStorage.setItem(FOG_KEY, this.fog) } catch(error) {}
    }

    // All four corners blink, also with the engine off
    changeHazard(isOn = !this.isHazard)
    {
        this.isHazard = isOn
        this.game.audio.groups.get('click')?.play()
        const text = isOn ? 'Hazard lights on' : 'Hazard lights off'
        this.trail.run ? this.trail.warn(text, 'gust') : this.game.world.arena.hud.say(text, 1)
    }

    // Dusk, night, rain and the mist of the jungle ask for the fog lights
    getWanted()
    {
        const { dayCycles, weather } = this.game
        const isDark = this.trail.isDark || !this.trail.run && dayCycles.intervalEvents.get('night')?.inInterval || (this.trail.hazards?.rain ?? 0) > 0.4 || (weather?.rain?.value ?? 0) > 0.4
        return isDark ? 1 : 0
    }

    turnKey()
    {
        if(this.starting > 0)
            return
        if(!this.isRunning)
            return this.trail.run?.drowned > 0 ? this.trail.warn('The engine is under water: winch out first', 'hit') : this.ignite()
        this.stall()
        this.isCut = this.willPark = true
        this.still = 0
        this.trail.run && this.trail.warn('Engine off', 'gust')
        this.game.audio.groups.get('click')?.play()
        this.game.haptics?.play('tap')
    }

    // It dies by itself, and gas starts it again
    stall()
    {
        this.isRunning = false
        this.isCut = false
        this.game.player.engine.isOff = true
    }

    // The key: the starter turns the engine, it catches, shakes, blows some smoke
    // "fault": why it won't catch. Then the starter turns, and that is all
    ignite(fault = null)
    {
        const { player } = this.game
        this.fault = fault
        this.starting = CRANK
        this.isRunning = this.isCut = false
        player.engine.isOff = false
        this.isParked = true
        this.fit()
        player.engine.crank = CRANK + 0.05
        player.engine.once.start.play()
    }

    setOn(isOn)
    {
        this.isOn = isOn
        this.fault = null
        this.cockpit.setOn(isOn)
        this.isRunning = false
        this.isParked = this.isHeld = this.isChosen = this.willPark = false
        this.brakeSign && (this.brakeSign.hidden = true)
        this.brakeButton && delete this.brakeButton.dataset.sign
        this.sign = null
        this.lights = 0
        this.isHazard = false
        this.fogStart = this.fog = this.fogChoice
        this.starting = 0
        this.element.classList.toggle('is-visible', isOn)
        document.documentElement.classList.toggle('is-in-car', isOn)
        const { player, view, physicalVehicle: vehicle } = this.game
        player.engine.sitIn(isOn)
        for(const holder of [ ...this.front, ...this.back, ...this.low, ...this.roof ])
            holder.visible = isOn
        this.beams.mesh.visible = false
        for(const mesh of [ ...this.hazards ?? [], this.reverse ])
            mesh && (mesh.visible = false)
        if(isOn)
            return this.fit()
        vehicle.handbrake = 0
        this.trail.release(true)
        view.chase.leaveCar()
        this.cabin.update(0)
        this.cabin.sounds.last = null
        this.game.radio?.leaveCar()
        this.honk(false)
        this.rope.release()
        this.game.lighting.lampPower.value = this.power = 0
    }

    update(delta)
    {
        if(this.truck.isOn !== this.isOn)
        {
            this.setOn(this.truck.isOn)
            this.isOn && !this.trail.run && this.ignite()
        }
        if(!this.isOn)
            return
        const { player, physicalVehicle: vehicle, lighting, world, view } = this.game
        const { run } = this.trail

        if(this.starting > 0)
        {
            this.starting -= delta
            this.truck.shake = 0.5
            if(this.starting <= 0 && this.fault)
                this.stall()
            else if(this.starting <= 0)
            {
                this.flicker = 1
                this.isRunning = true
                const { x, y, z } = vehicle.position, { forward } = vehicle
                world.effects.burst('smoke', { x: x - forward.x * 2.7, y: y - 0.7, z: z - forward.z * 2.7 }, 7, 1.6, 1.4, 0.7)
                this.truck.shake = 2.4
                this.game.haptics?.play('land', 0.6)
            }
        }
        // Gas lets it go, as a driver does
        this.parkAlone(delta)
        if(this.isParked && this.isRunning && this.trail.box.raw > 0.2 && this.trail.gear !== 'N' && (!run || run.state === 'running'))
        {
            this.park(false)
            this.trail.box.take(true)
        }
        this.showBrake()
        vehicle.handbrake = this.isHeld || this.isParked || this.game.party?.watch.isOn ? 1 : 0

        if(!this.isChosen)
            this.lights = this.getWanted()
        this.flicker = Math.max(0, this.flicker - delta * 1.6)
        const isLit = this.starting <= 0 ? 1 : 0.25 + 0.2 * Math.sin(this.game.ticker.elapsed * 50)
        const wanted = Math.max(this.lights ? 1 : 0, this.flicker > 0 ? 0.8 : 0) * isLit
        this.power += (wanted - this.power) * Math.min(1, delta * 9)
        const isHigh = this.lights > 1
        this.wide = (this.wide ?? 0) + ((this.lights === 3 ? 0.7 : isHigh ? 0 : 1) - (this.wide ?? 0)) * Math.min(1, delta * 6)

        const forward = this.forward.copy(vehicle.forward)
        lighting.lampPosition.value.copy(vehicle.position).addScaledVector(forward, 2.2)
        lighting.lampDirection.value.copy(forward)
        lighting.lampWide.value = this.wide
        lighting.lampUp.value.copy(vehicle.upward)
        lighting.lampWet.value = soaked.value
        this.keepFog(delta)
        const tint = FOG[this.fog]
        lighting.lampFog.value.setRGB(...tint)
        this.low[0].userData.colour.value.setRGB(1, tint[1] * tint[1] * 0.82 + 0.12, tint[2] * tint[2] * 0.9)
        this.beams.colour.value.setRGB(1, 0.82, 0.55).lerp(lighting.lampFog.value, this.wide)
        setBlink(this.game.ticker.elapsed)
        for(const mesh of this.hazards)
            mesh.visible = this.isHazard
        this.reverse.visible = this.isRunning && this.trail.box.place === 'R'
        // Hardly seen in the sun
        const isRoof = this.lights === 3, night = Math.max(0.3, this.trail.dark, this.trail.cover ?? 0, (this.trail.pockets?.amount ?? 0) * 0.62)
        lighting.lampPower.value = this.power < 0.01 ? 0 : this.power * (isRoof ? 1.9 : isHigh ? 1.5 : 1) * night * (this.trail.map?.name === 'deadzone' ? 1.7 : 1)
        this.front[0].userData.power.value = this.power * (isHigh ? 1 : 0.7)
        this.isBraking = !!(player.braking || vehicle.handbrake || this.trail.box.raw < - 0.05)
        this.back[0].userData.power.value = clamp((this.isBraking ? 1 : 0) + this.power * 0.35, 0, 1)
        this.low[0].userData.power.value = this.power * (isHigh && !isRoof ? 0 : 1)
        this.roof[0].userData.power.value = this.power * (isRoof ? 1 : 0)
        // Mist, rain and the dark make the light itself visible
        const thick = Math.max(this.trail.dark * 0.55, this.trail.cover ? this.trail.cover * 0.5 : 0, Math.min(1, this.trail.hazards?.rain ?? 0) * 0.6, (this.trail.pockets?.amount ?? 0) * 0.6, 0.05), beam = this.power * thick * (isRoof ? 0.34 : 0.24)
        this.beams.power.value = beam
        this.beams.mesh.visible = beam > 0.01 && !view.chase.isFront

        const state = [ this.trail.heat, blink.value, this.isRunning, this.starting > 0, vehicle.handbrake, this.lights, this.fog, this.isHazard, this.isLooking, !!this.rope.partner, !!this.rope.near ].join()
        if(state !== this.state)
        {
            this.state = state
            const { start, brake, lights, hazard, view: camera, tow } = this.buttons
            start.classList.toggle('is-on', this.isRunning)
            start.classList.toggle('is-needed', !this.isRunning && !(this.starting > 0))
            brake.classList.toggle('is-on', !!vehicle.handbrake)
            lights.classList.toggle('is-on', this.lights > 0)
            lights.classList.toggle('is-high', isHigh)
            lights.classList.toggle('is-white', this.fog === 'white')
            hazard.classList.toggle('is-on', this.isHazard)
            hazard.classList.toggle('is-lit', blink.value > 0)
            start.classList.toggle('is-critical', this.trail.heat === 'weak')
            tow.classList.toggle('is-out', !this.rope.partner && !this.rope.near)
            hazard.setAttribute('aria-pressed', this.isHazard)
            camera.classList.toggle('is-on', this.isLooking)
            tow.classList.toggle('is-on', !!this.rope.partner)
            tow.classList.toggle('is-ready', !!this.rope.near && !this.rope.partner)
        }
        this.rope.update(delta)
        this.cockpit.update()
        this.rollover.update(this.game.ticker.delta)
        this.cabin.states = this.cabin.getStates()
        this.cabin.sounds.update(this.cabin.states)
        this.cabin.update(delta)
    }
}
