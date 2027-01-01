import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { getFault, getGlideSpeed, glide, TRIP } from '../../data/bonnet.js'
import { clamp } from '../utilities/maths.js'

const VIEW = { theta: 0.16, phi: 0.62, radius: 2.1 }       // Over the grille and a little to one side
const ROUND = 1.3                       // As far to both sides as one can lean over a wing
const KEYS = { ArrowLeft: [ 'theta', 1.4 ], ArrowRight: [ 'theta', - 1.4 ], ArrowUp: [ 'phi', - 1 ], ArrowDown: [ 'phi', 1 ], Equal: [ 'radius', - 1.6 ], Minus: [ 'radius', 1.6 ], NumpadAdd: [ 'radius', - 1.6 ], NumpadSubtract: [ 'radius', 1.6 ] }

/**
 * At the open bonnet, in the garage of the headquarters. "phase": 'shut', 'coming' while the files load, 'up' from the moment the latch lets
 * go until it is latched again. The car is held by Inspection.js all the time; the engine is that of the car, with its box in neutral
 */
export class Hood
{
    constructor(inspection)
    {
        this.game = Game.getInstance()
        this.inspection = inspection
        this.phase = 'shut'
        this.willLeave = false
        this.closeness = 0
        this.trip = null            // Of the camera. "isOwn": with a time of its own, not that of the bonnet
        this.before = null
        this.turn = 0
        this.held = new Set()
        this.middle = new THREE.Vector3()
        this.setInputs()
    }

    get truck() { return this.game.world.trail.truck }
    get bay() { return this.truck.bay }
    get isOn() { return this.phase === 'up' }
    get isShut() { return this.phase === 'shut' }
    // The camera is over the engine, or on its way there
    get isClose() { return this.isOn || this.phase === 'coming' && !!this.before }

    setInputs()
    {
        const { inputs } = this.game, { buttons } = this.inspection
        inputs.addActions([
            { name: 'bonnet', categories: [ 'inspect', 'bay' ], keys: [ 'Keyboard.KeyO', 'Gamepad.up' ] },
            { name: 'bayEngine', categories: [ 'bay' ], keys: [ 'Keyboard.KeyI', 'Gamepad.square' ] },
            { name: 'bayReset', categories: [ 'bay' ], keys: [ 'Keyboard.KeyR', 'Gamepad.r3' ] }
        ])
        inputs.events.on('bonnet', ({ active }) => { active && this.inspection.isOn && !this.inspection.seat && this.toggle() })
        inputs.events.on('bayEngine', ({ active }) => { active && this.turnKey() })
        inputs.events.on('bayReset', ({ active }) => { active && this.reset() })
        buttons.bonnet.addEventListener('click', () => { buttons.bonnet.blur(); this.inspection.isOn && this.open() })
        buttons.shut.addEventListener('click', () => { this.shut() })
        buttons.engine.addEventListener('click', () => { this.turnKey() })
        // Enter and space press the button that has the focus, and nothing in the game
        for(const button of [ buttons.bonnet, buttons.shut, buttons.engine ])
            button.addEventListener('keydown', (event) => { [ 'Enter', 'Space' ].includes(event.code) && event.stopPropagation() })
        addEventListener('keydown', ({ code }) => { this.isOn && KEYS[code] && this.held.add(code) })
        addEventListener('keyup', ({ code }) => { this.held.delete(code) })
        addEventListener('blur', () => { this.held.clear() })
    }

    // The sounds come with the first bonnet, not with the game
    setSounds()
    {
        if(this.sounds)
            return
        const { audio, player } = this.game, once = (name, volume) => audio.register({ path: `sounds/bonnet/${name}.mp3`, volume, preload: true, antiSpam: 0.1 })
        const close = (count) => audio.register({ path: `sounds/bonnet/close${count}.mp3`, loop: true, volume: 0, preload: true, onPlaying: (item) =>
        {
            const { engine } = player, { item: bay } = this.bay
            // Only beside it. The engine itself is heard from Engine.js, this is no second one
            item.volume = this.isOn && bay?.info.cylinders === count && this.game.world.trail.kit.isRunning ? 0.16 * this.closeness * clamp(3.4 - this.game.studio.eased.radius, 0.15, 1) * clamp(engine.turns / 600 - 0.4, 0, 1) : 0
            item.rate = clamp(engine.turns / 700, 0.5, 2)
        } })
        this.sounds = { release: once('release', 0.5), lift: once('lift', 0.35), hold: once('hold', 0.3), latch: once('latch', 0.6), relay: once('relay', 0.35), close: { 4: close(4), 6: close(6) } }
        for(const sound of [ ...Object.values(this.sounds).filter(sound => sound.howl), ...Object.values(this.sounds.close) ])
            sound.howl.state() === 'unloaded' && sound.howl.load()
    }

    toggle()
    {
        return this.isShut ? this.open() : this.shut()
    }

    async open()
    {
        const { inspection, bay, truck } = this
        if(!inspection.isOn || inspection.seat)
            return false
        this.willLeave = false
        if(this.isOn)
        {
            this.isClosing && this.lift()
            return true
        }
        if(this.phase === 'coming')
            return false
        this.phase = 'coming'
        this.show()
        const turn = ++this.turn, { name } = truck
        let item = null
        this.setSounds()
        // What is not there yet keeps the bonnet shut, but nobody waits for an answer: one leans over it already
        if(bay.kept?.name !== name)
        {
            this.keep()
            this.travel({ theta: this.front + VIEW.theta, phi: VIEW.phi, radius: VIEW.radius, lift: 0, closeness: 1 }, true)
        }
        try { item = await bay.load(name, true) }
        catch(error) { turn === this.turn && this.game.core.errors.add('engine bay', error) }
        // Somebody left, sat down or changed the car while it came
        if(turn !== this.turn)
            return false
        if(!item || !inspection.isOn || inspection.seat || truck.name !== name)
        {
            this.cancel()
            item || inspection.tell('The bonnet is stuck. Try again')
            return false
        }
        this.phase = 'up'
        bay.attach(item)
        const { inputs } = this.game, isThere = !!this.before
        isThere || this.keep()
        inputs.filters.delete('inspect')
        inputs.filters.add('bay')
        this.lift(isThere)
        inspection.buttons.engine.focus({ preventScroll: true, focusVisible: false })
        return true
    }

    // Where the camera goes back to
    keep()
    {
        const { studio, physicalVehicle: vehicle } = this.game
        // Still on its way back from the last time
        this.before = this.trip?.isOwn ? { theta: this.trip.to.theta, phi: this.trip.to.phi, radius: this.trip.to.radius, lift: this.trip.to.lift } : { theta: studio.theta, phi: studio.phi, radius: studio.radius, lift: studio.lift }
        this.front = Math.atan2(vehicle.forward.x, vehicle.forward.z)
    }

    lift(isThere = false)
    {
        this.isClosing = false
        this.bay.bonnet.open()
        isThere || this.travel({ theta: this.front + VIEW.theta, phi: VIEW.phi, radius: VIEW.radius, lift: 0, closeness: 1 })
        this.show()
    }

    shut()
    {
        if(this.phase === 'coming')
            return this.cancel()
        if(!this.isOn || this.isClosing)
            return
        // An engine that runs is stopped first: nobody reaches over a belt that turns
        this.stop()
        this.isClosing = true
        this.bay.bonnet.close()
        this.travel({ ...this.before, closeness: 0 })
        this.show()
    }

    // The camera goes with the bonnet: both start, turn round and arrive together
    travel(to, isOwn = false)
    {
        const { studio } = this.game, { trip } = this, from = { ...studio.eased, lift: studio.lift, closeness: this.closeness }, start = {}, long = isOwn ? TRIP : this.bay.bonnet.swing?.long ?? 1
        // Always the short way round
        to.theta += Math.round((from.theta - to.theta) / (Math.PI * 2)) * Math.PI * 2
        for(const name in to)
            start[name] = trip ? getGlideSpeed(trip.k, trip.from[name], trip.to[name], trip.start[name]) * long / trip.long : 0
        this.trip = { from, to, start, long, isOwn, time: 0, k: 0 }
    }

    // For Studio.js: true while the camera is on its way, and nobody else moves it
    guide(studio, isCalm)
    {
        const { trip } = this
        if(!trip)
            return false
        trip.time += Math.min(this.game.ticker.delta, 0.1)
        const k = trip.k = isCalm ? 1 : trip.isOwn ? Math.min(1, trip.time / trip.long) : this.isOn ? this.bay.bonnet.progress : 1, now = {}
        for(const name in trip.to)
            now[name] = glide(k, trip.from[name], trip.to[name], trip.start[name])
        this.closeness = now.closeness
        for(const name of [ 'theta', 'phi', 'radius' ])
            studio[name] = studio.eased[name] = now[name]
        studio.lift = now.lift
        if(k === 1)
            this.trip = null
        return true
    }

    cancel()
    {
        this.turn++
        this.phase = 'shut'
        if(this.before)
            this.travel({ ...this.before, closeness: 0 }, true)
        this.before = null
        this.show()
    }

    // For the way out of the garage: true while there is something to close first
    leaves()
    {
        if(this.isShut)
            return false
        if(this.phase === 'coming')
        {
            this.cancel()
            return false
        }
        this.willLeave = true
        this.shut()
        return true
    }

    stop()
    {
        const { kit } = this.game.world.trail
        if(kit.starting > 0)
            kit.starting = 0
        kit.stall()
        // One hears it run out
        this.game.player.engine.isOff = false
        this.bay.mounts.push(- 0.45)
    }

    turnKey()
    {
        const { trail } = this.game.world, { kit } = trail
        if(!this.isOn || this.isClosing || kit.starting > 0 || this.wait > 0)
            return
        if(kit.isRunning)
            this.stop()
        else if(this.bay.bonnet.isOpen)
        {
            // Relay, glow plugs, then the starter
            this.sounds.relay.play()
            this.wait = 0.45
        }
        this.show()
    }

    reset()
    {
        const { studio } = this.game
        if(!this.isOn)
            return
        // Always the short way round
        const around = this.front + VIEW.theta
        studio.theta = around + Math.round((studio.theta - around) / (Math.PI * 2)) * Math.PI * 2
        studio.phi = VIEW.phi
        studio.radius = VIEW.radius
        studio.lift = 0
    }

    // For Studio.js: around the engine, never through the raised bonnet or into the wing
    limit(studio)
    {
        const off = Math.atan2(Math.sin(studio.theta - this.front), Math.cos(studio.theta - this.front))
        studio.theta += clamp(off, - ROUND, ROUND) - off
        studio.radius = clamp(studio.radius, 1.25, 3.6)
        studio.phi = clamp(studio.phi, 0.42, 1.12)
        studio.lift = 0
    }

    // The middle of the view goes from the car to its engine
    approach(target)
    {
        if(!this.closeness)
            return
        if(this.bay.item)
            this.bay.getMiddle(this.middle)
        target.lerp(this.middle, this.closeness)
    }

    show()
    {
        const { buttons, element } = this.inspection, { kit } = this.game.world.trail, isRunning = kit.isRunning || kit.starting > 0
        element.parentElement.classList.toggle('is-bonnet', this.isOn)
        buttons.bonnet.classList.toggle('is-active', this.phase === 'coming')
        buttons.bonnet.setAttribute('aria-busy', this.phase === 'coming')
        buttons.engine.disabled = !this.isOn || !!this.isClosing || !this.bay.bonnet.isOpen && !kit.isRunning
        buttons.engine.classList.toggle('is-active', isRunning)
        buttons.engine.setAttribute('aria-pressed', isRunning)
        buttons.shut.disabled = !!this.isClosing
        buttons.engine.querySelector('span').textContent = isRunning || this.wait > 0 ? 'Stop engine' : 'Start engine'
    }

    update(delta)
    {
        const { bay, game } = this, { trail } = game.world, { kit } = trail, { engine } = game.player
        if(!this.isOn)
            return
        // Another car took its place
        if(!bay.item || bay.item.name !== this.truck.name)
            return void this.down()
        trail.gear = 'N'
        if(this.wait > 0 && (this.wait -= delta) <= 0)
        {
            const { fuel } = this.inspection.before, damage = this.inspection.before.damage
            this.wait = 0
            kit.ignite(getFault({ fuel, damage, isDrowned: trail.run?.drowned > 0 }))
        }
        const isCranking = kit.starting > 0
        if(this.wasCranking && !isCranking)
        {
            if(kit.isRunning)
            {
                bay.mounts.push(0.7)
                engine.flare = 420
            }
            else if(kit.fault)
                this.inspection.tell(kit.fault)
        }
        isCranking && !this.wasCranking && bay.mounts.push(0.22)
        this.wasCranking = isCranking
        // Out of turns: now it is quiet
        if(!kit.isRunning && !isCranking && engine.turns < 160)
            engine.isOff = true
        this.steer(delta)
        const said = bay.update(delta, { calm: game.view.chase.reduced }), { sounds } = this
        said === 'released' && (sounds.release.play(), sounds.lift.play())
        said === 'open' && bay.item.info.support.kind === 'rod' && sounds.hold.play()
        const { howl } = sounds.close[bay.item.info.cylinders]
        kit.isRunning && !howl.playing() && sounds.close[bay.item.info.cylinders].play()
        if(said === 'latched')
        {
            sounds.latch.play()
            game.haptics?.play('tap')
            this.down()
            return this.willLeave && game.studio.close()
        }
        const state = [ kit.isRunning, isCranking, this.wait > 0, bay.bonnet.isOpen, this.isClosing ].join()
        state !== this.state && this.show()
        this.state = state
    }

    // Keys and the right stick, for whoever has no finger to drag
    steer(delta)
    {
        const { studio, inputs } = this.game, { right } = inputs.gamepad.joysticks ?? {}
        for(const code of this.held)
            studio[KEYS[code][0]] += KEYS[code][1] * delta
        if(right?.active)
        {
            studio.theta -= (right.safeX ?? 0) * 1.8 * delta
            studio.phi += (right.safeY ?? 0) * 1.2 * delta
        }
        const { r2, l2 } = inputs.gamepad.buttons ?? {}
        studio.radius += ((l2?.value ?? 0) - (r2?.value ?? 0)) * 1.8 * delta
    }

    // Latched, or taken away: the car is in one piece again, and the buttons are those of the garage
    down()
    {
        const { bay, game } = this, { studio, inputs } = game
        this.turn++
        this.phase = 'shut'
        this.isClosing = this.wasCranking = false
        this.wait = 0
        this.state = null
        this.held.clear()
        for(const sound of Object.values(this.sounds?.close ?? {}))
            sound.howl.stop()
        bay.detach()
        inputs.filters.has('bay') && inputs.filters.delete('bay')
        this.inspection.isOn && inputs.filters.add('inspect')
        // The camera is there already, unless the car was taken away under it
        if(this.before && studio.mode === 'inspect')
            Object.assign(studio, this.before)
        this.trip = null
        this.closeness = 0
        this.before = null
        this.show()
    }

    // The garage closes
    leave()
    {
        const { kit } = this.game.world.trail
        this.willLeave = false
        this.isShut || (this.isOn ? this.down() : this.cancel())
        this.trip = null
        this.closeness = 0
        this.game.inputs.filters.delete('bay')
        kit.fault = null
        if(kit.starting > 0)
        {
            kit.starting = 0
            kit.stall()
        }
    }
}
