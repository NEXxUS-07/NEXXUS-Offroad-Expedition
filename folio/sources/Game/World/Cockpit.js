import { ENOUGH } from '../../data/rollover.js'
import { GearMouse } from '../Inputs/GearMouse.js'
import * as THREE from 'three/webgpu'
import { KN } from './Recovery/Line.js'
import gsap from 'gsap'
import { Menu } from '../Menu.js'
import { Inputs } from '../Inputs/Inputs.js'
import { Game } from '../Game.js'
import { clamp } from '../utilities/maths.js'
import { getFairlead } from './Recovery/hooks.js'
import { Tacho } from './Tacho.js'
import { blink } from './Lamps.js'
import { getMode, getState } from '../utilities/dial.js'

const LOADS = 14                    // Lights of the load of the winch
const DOTS = 24                     // Points to hook on to, shown at once
const NEAR = 5
// The lever: where the ball is in the gate, in shares of it
export const GEARS = {
    'L+': { x: 0, y: 0, name: 'Low, faster' }, L: { x: 0, y: 0.5, name: 'Low range' }, 'L-': { x: 0, y: 1, name: 'Crawler' },
    A: { x: 1, y: 0, name: 'Automatic' }, N: { x: 1, y: 0.5, name: 'Neutral' }, R: { x: 1, y: 1, name: 'Reverse' }
}

// The gate, from the top. One place further with the mouse: sideways through the middle, up and down in its slot
const GATE = [ [ 'L+', 'L', 'L-' ], [ 'A', 'N', 'R' ] ]
export const getNeighbour = (gear, x, y) =>
{
    const side = GATE.findIndex(slot => slot.includes(gear)), row = GATE[side]?.indexOf(gear) ?? 0
    return GATE[clamp(side + x, 0, 1)]?.[clamp(row + y, 0, 2)] ?? gear
}
export const SHIFTS = [ 'R', 'N', 'L-', 'L', 'L+', 'A' ]      // From one to the next with the mouse

/**
 * The dashboard of a car: fuel, speed, a gear lever to drag and the switches below. On a phone only the lever, when it is asked for.
 * Also where the winch is aimed: every tree, rock and car in reach gets a dot, for the rope in front or the one behind.
 */
export class Cockpit
{
    constructor(kit)
    {
        this.game = Game.getInstance()
        this.kit = kit
        this.trail = kit.trail
        this.isPicking = this.isRear = false
        this.spots = []
        this.at = 0
        this.point = new THREE.Vector3()
        this.element = this.game.domElement.querySelector('.js-cockpit')
        this.tacho = new Tacho(this.element.querySelector('.speedo'), this.trail)
        this.ui = Object.fromEntries([ ...this.element.querySelectorAll('[data-dash]') ].map(child => [ child.dataset.dash, child ]))
        this.acts = Object.fromEntries([ ...this.element.querySelectorAll('[data-act]') ].map(child => [ child.dataset.act, child ]))
        this.text = {}
        this.setLever()
        this.setPicker()
        this.setLine()
        this.setInputs()
    }

    /**
     * Setup
     */
    setLever()
    {
        const { gate } = this.ui
        this.letters = Object.fromEntries([ ...gate.querySelectorAll('[data-gear]') ].map(letter => [ letter.dataset.gear, letter ]))
        const move = (event) =>
        {
            const { left, top, width, height } = gate.getBoundingClientRect()
            const x = (event.clientX - left) / width > 0.5 ? 1 : 0, y = Math.round(clamp((event.clientY - top) / height * 1.5 - 0.25, 0, 1) * 2) / 2
            this.trail.setGear(Object.keys(GEARS).find(name => GEARS[name].x === x && GEARS[name].y === y))
        }
        gate.addEventListener('pointerdown', (event) => { event.preventDefault(); gate.setPointerCapture(event.pointerId); move(event) })
        gate.addEventListener('pointermove', (event) => { if(gate.hasPointerCapture(event.pointerId)) move(event) })
        gate.addEventListener('keydown', (event) =>
        {
            const list = Object.keys(GEARS), step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: - 1, ArrowLeft: - 1 }[event.key]
            if(!step)
                return
            event.preventDefault()
            event.stopPropagation()
            this.trail.setGear(list[clamp(list.indexOf(this.trail.gear) + step, 0, list.length - 1)])
        })
    }

    setPicker()
    {
        const { dots, rear, front, stop, step, take, turn } = this.ui
        this.dots = Array.from({ length: DOTS }, (_, i) =>
        {
            const dot = document.createElement('button')
            dot.setAttribute('aria-label', 'Hook on here')
            dot.hidden = true
            dot.addEventListener('click', ({ clientX, clientY }) =>
            {
                // Points that are close to each other lie on each other: the one whose middle is closest to the finger is meant
                const far = (other) => { const { left, top, width, height } = other.getBoundingClientRect(); return Math.hypot(left + width / 2 - clientX, top + height / 2 - clientY) }
                this.hook(clientX || clientY ? this.dots.reduce((best, other, k) => !other.hidden && far(other) < far(this.dots[best]) ? k : best, i) : i)
            })
            dot.addEventListener('pointerenter', () => { this.at = i })
            dots.append(dot)
            return dot
        })
        front.addEventListener('click', () => { this.setSide(false) })
        rear.addEventListener('click', () => { this.setSide(true) })
        stop.addEventListener('click', () => { stop.blur(); this.stop() })
        // For the thumb: a point can lie behind a pedal
        step.addEventListener('click', () => { step.blur(); this.next() })
        turn.addEventListener('click', () => { turn.blur(); this.setSide(!this.isRear); turn.textContent = this.isRear ? 'Front' : 'Rear' })
        take.addEventListener('click', () => { take.blur(); this.hook(this.at) })
        // Before the keys of the game: C is the camera otherwise, and G the garage
        addEventListener('keydown', (event) =>
        {
            if(!this.isPicking || event.repeat)
                return
            const act = { KeyG: () => { this.next() }, KeyC: () => { this.stop() }, Escape: () => { this.stop() }, Enter: () => { this.hook(this.at) }, KeyF: () => { this.setSide(!this.isRear) } }[event.code]
            if(!act)
                return
            event.preventDefault()
            event.stopImmediatePropagation()
            act()
        }, true)
    }

    // The line is out: in, out, or off the hook
    setLine()
    {
        const { load, reelIn, reelOut, unhook, pairKey } = this.ui, { trail } = this
        load.innerHTML = '<i></i>'.repeat(LOADS)
        this.loads = [ ...load.children ]
        const hold = (button, way) =>
        {
            button.addEventListener('pointerdown', (event) => { event.preventDefault(); button.setPointerCapture(event.pointerId); trail.reel(way) })
            for(const type of [ 'pointerup', 'pointercancel', 'lostpointercapture' ])
                button.addEventListener(type, () => { trail.reel(0) })
        }
        hold(reelIn, 1)
        hold(reelOut, - 1)
        unhook.addEventListener('click', () => { unhook.blur(); trail.release() })
        pairKey.addEventListener('click', () => { pairKey.blur(); this.pair() })
        // Before the keys of the game: X is the lock otherwise, and C the camera
        const ways = { KeyZ: 1, KeyX: - 1 }
        addEventListener('keydown', (event) =>
        {
            if(!trail.winch.isOn || this.isPicking || !(event.code in ways) && event.code !== 'KeyC' && event.code !== 'KeyG')
                return
            event.preventDefault()
            event.stopImmediatePropagation()
            if(event.repeat)
                return
            if(event.code === 'KeyC')
                return trail.release()
            if(event.code === 'KeyG')
                return this.pair()
            this.held = event.code
            trail.reel(ways[event.code])
        }, true)
        addEventListener('keyup', (event) => { if(event.code === this.held) { this.held = null; trail.reel(0) } }, true)
        addEventListener('blur', () => { trail.reel(0) })
    }

    updateLine()
    {
        const { ui, trail: { winch } } = this
        if(this.isOut !== winch.isOn)
        {
            this.element.classList.toggle('is-out', this.isOut = winch.isOn)
            this.game.layout?.settle()
        }
        if(!winch.isOn)
            return
        const lit = winch.load < 0.03 ? 0 : Math.ceil(Math.min(1, winch.load) * LOADS)
        if(lit !== this.litLoad)
        {
            this.litLoad = lit
            this.loads.forEach((item, i) => { item.className = i < lit ? i > LOADS - 4 ? 'is-red' : 'is-lit' : '' })
        }
        this.set('side', winch.isRear ? 'Rear winch' : 'Front winch')
        this.set('pair', `${this.trail.other.isOn ? '' : '+ '}${winch.isRear ? 'Front' : 'Rear'}`)
        this.set('out', `${winch.length.toFixed(1)} m · ${Math.round(winch.tension * KN)} kN`)
        this.set('pull', winch.state)
        ui.pull.classList.toggle('is-red', winch.isHot || lit > LOADS - 2)
        ui.reelIn.classList.toggle('is-on', !!winch.isIn)
        ui.reelOut.classList.toggle('is-on', winch.reel < 0)
    }

    setInputs()
    {
        const { inputs, view, radio } = this.game, { kit, trail } = this
        inputs.addActions([
            { name: 'engine', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyI' ] },
            { name: 'tilt', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyY' ] }
        ])
        // Shift and the mouse: see Inputs/GearMouse.js
        const change = (step) =>
        {
            const { gear } = trail, at = SHIFTS.indexOf(gear), next = SHIFTS[clamp(at + step, 0, SHIFTS.length - 1)]
            next === gear || trail.setGear(next)
        }
        // A panel or the menu came up in the middle: what the mouse does from then on is for that
        const isCovered = () => this.game.isPanelOpen || this.game.inspection.isOn || this.game.modals.current?.isOpen || this.game.menu.state === Menu.OPEN || this.game.menu.state === Menu.OPENING
        this.gearMouse = new GearMouse({
            isFree: () => kit.isOn && !isCovered(),
            change, move: (x, y) => { const next = getNeighbour(trail.gear, x, y); next === trail.gear || trail.setGear(next) },
            hold: (isHeld) => { this.ui.gate.classList.toggle('is-held', isHeld) },
            getShifted: () => this.shifted ?? 0, setShifted: (now) => { this.shifted = now }
        })
        inputs.events.on('engine', ({ active }) => { if(active && kit.isOn) kit.turnKey() })
        inputs.events.on('tilt', ({ active }) => { if(active && trail.run) trail.foldTilt() })

        // Also what the switches of the cabin do: see World/Cabin.js
        const press = this.press = {
            start: () => { kit.turnKey() },
            brake: () => { kit.pullBrake() },
            winch: () => { this.toggle() },
            // The places of the camera in a car, the seat last, then from above
            view: () =>
            {
                const { chase } = view
                if(chase.isDrone)
                    return chase.toggleDrone()
                if(chase.isLast)
                {
                    chase.toggle()
                    return chase.toggleDrone()
                }
                chase.toggle()
            },
            lights: () => { kit.changeLights() },
            hazard: () => { kit.changeHazard() },
            lock: () => { trail.changeLock() },
            tow: () => { kit.rope.toggle() },
            radio: () => { radio?.live.toggle() },
            station: () => { radio?.live.next() }
        }
        for(const [ name, button ] of Object.entries(this.acts))
            if(name === 'horn')
            {
                button.addEventListener('pointerdown', () => { kit.honk(true) })
                for(const type of [ 'pointerup', 'pointerleave', 'pointercancel' ])
                    button.addEventListener(type, () => { kit.honk(false) })
            }
            else
                button.addEventListener('click', () => { button.blur(); press[name]() })
        // Not for the camera nor the stick below
        for(const type of [ 'pointerdown', 'mousedown', 'touchstart', 'wheel' ])
            for(const child of this.element.children)
                child.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
    }

    /**
     * Winch
     */
    toggle()
    {
        if(this.isPicking)
            return this.hook(this.at)
        if(this.trail.winch.isOn)
            return this.trail.release()
        this.start()
    }

    // A rope in front and one behind, both at the same time: aims the second one, then changes between them
    pair()
    {
        const { trail } = this
        if(this.isPicking || !trail.winch.isOn)
            return
        if(!trail.other.isOn)
            return this.start(!trail.winch.isRear)
        trail.swap()
        this.game.audio.groups.get('click')?.play()
    }

    start(isRear = false)
    {
        const { trail, kit } = this
        if(!kit.isOn || (trail.run && trail.run.state !== 'running'))
            return
        if((trail.winch.isOn ? trail.other : trail.winch).charge < 0.08)
            return trail.warn('The winch is hot. Let it rest', 'gust')
        this.isPicking = true
        this.isRear = isRear
        isRear && !kit.rollover.isOn && this.turnHead(true)
        this.moved = null
        this.element.classList.add('is-picking')
        document.documentElement.classList.add('is-picking-winch')
        this.game.layout?.settle()
        this.game.audio.groups.get('click')?.play()
        this.look()
    }

    stop()
    {
        if(!this.isPicking)
            return
        const { rope } = this.trail
        this.isPicking = false
        this.element.classList.remove('is-picking')
        document.documentElement.classList.remove('is-picking-winch')
        for(const dot of this.dots)
            dot.hidden = true
        this.ui.mark.hidden = true
        rope.visible = false
        this.isRear && this.turnHead(false)
    }

    setSide(isRear)
    {
        // That end has its rope already
        if(this.trail.winch.isOn && this.trail.winch.isRear === isRear)
            return
        this.isRear = isRear
        this.moved = null
        this.turnHead(isRear)
        this.game.audio.groups.get('click')?.play()
        this.look()
    }

    // The camera looks where the rope goes
    turnHead(isBack)
    {
        // Around a car that lies there the camera stands as its driver has turned it
        if(this.kit.rollover.isOn)
            return
        const { chase } = this.game.view, { look } = chase
        look.rest = isBack ? 4 : 0.6
        gsap.to(look, { yaw: isBack ? Math.PI * 0.94 : 0, pitch: 0, duration: chase.reduced ? 0 : 0.7, ease: 'power2.inOut', overwrite: true })
    }

    // Everything the rope reaches from here. The best one is chosen already
    look()
    {
        const { ui, trail } = this
        const { position } = this.game.player, { forward, upward } = this.game.physicalVehicle
        // A car that lies there is turned over on the spot: then other points are the good ones
        if(this.moved && this.moved.distanceTo(position) < 1.5 && this.turned.distanceTo(upward) < 0.25)
            return
        this.moved = (this.moved ?? new THREE.Vector3()).copy(position)
        this.turned = (this.turned ?? new THREE.Vector3()).copy(upward)
        const isLying = this.kit.rollover.isOn, side = this.isRear ? - 1 : 1, length = Math.hypot(forward.x, forward.z) || 1
        const way = trail.run ? trail.getPlace(clamp(trail.metres + 9 * side, 0, trail.length)) : { x: position.x + forward.x * side, z: position.z + forward.z * side }
        const wayX = way.x - position.x, wayZ = way.z - position.z, wayLength = Math.hypot(wayX, wayZ) || 1
        const list = trail.getSpots(this.isRear).filter(({ x, z }) =>
        {
            const dx = x - position.x, dz = z - position.z
            // A car on its side pulls across: whatever isn't behind the rollers
            return isLying ? (dx * forward.x + dz * forward.z) * side / (Math.hypot(dx, dz) || 1) > - 0.35 : (dx * forward.x + dz * forward.z) * side / length / (Math.hypot(dx, dz) || 1) > - 0.15
        })
        for(const spot of list)
        {
            const dx = spot.x - position.x, dz = spot.z - position.z, away = Math.hypot(dx, dz) || 1
            spot.score = (dx * wayX + dz * wayZ) / away / wayLength * 12 + away * 0.3 + (spot.vehicle ? 3 : 0) - (spot.isGround ? 5 : 0) - (spot.isFar ? 100 : 0)
            // What turns it over counts, then what holds best
            if(isLying && spot.lever !== undefined)
                spot.score = spot.lever * 20 - (spot.isGround ? 4 : 0) - (spot.isFar ? 100 : trail.winch.isOn || !trail.winch.isBlocked(spot, this.isRear) ? 0 : 40)
        }
        this.spots = list.sort((a, b) => b.score - a.score).slice(0, DOTS)
        this.at = 0
        this.count = this.spots.filter(({ isFar }) => !isFar).length
        this.set('ask', this.count ? isLying ? 'Pick a point on the side of the wheels' : `Pick a tree, rock or car within ${trail.reach} m` : 'Nothing in reach. Drive a bit further')
        ui.front.classList.toggle('is-on', !this.isRear)
        ui.rear.classList.toggle('is-on', this.isRear)
    }

    next()
    {
        this.at = this.count ? (this.at + 1) % this.count : 0
        this.game.audio.groups.get('click')?.play()
    }

    hook(i)
    {
        const spot = this.spots[i]
        if(!spot)
            return
        if(spot.isFar)
        {
            this.at = i
            return this.set('ask', `${(spot.away - this.trail.reach).toFixed(1)} m too far. Drive closer`)
        }
        // It was found up to a step ago: is it still there, and free?
        const { isRear } = this, now = this.trail.getSpots(isRear).find(({ x, y, z, vehicle }) => spot.vehicle ? vehicle && (vehicle.id ? vehicle.id === spot.vehicle.id : vehicle.position === spot.vehicle.position) : !vehicle && Math.hypot(x - spot.x, y - spot.y, z - spot.z) < 1.5)
        if(!now || now.isFar)
        {
            this.moved = null
            this.look()
            return this.set('ask', 'Out of reach now. Pick again')
        }
        this.stop()
        // The car of a friend is asked first, then both feel the rope
        const { rope } = this.kit, other = spot.vehicle?.id && rope.getEnd(spot.vehicle.id)
        if(other)
            return rope.askNear(other, isRear)
        this.trail.pull(spot, isRear)
    }

    // From the world to the screen
    pin(element, x, y, z)
    {
        const { point } = this, { viewport, view } = this.game
        point.set(x, y, z).project(view.camera)
        const isSeen = point.z < 1 && Math.abs(point.x) < 1 && Math.abs(point.y) < 1
        if(element.hidden === isSeen)
            element.hidden = !isSeen
        // One at the edge is still whole
        const lay = (part, size) => Math.min(size - 23, Math.max(23, part * size)).toFixed(1)
        if(isSeen)
            element.style.transform = `translate(${lay((point.x + 1) / 2, viewport.width)}px,${lay((1 - point.y) / 2, viewport.height)}px)`
    }

    updatePicker()
    {
        const { player, physicalVehicle: vehicle } = this.game
        if(this.trail.run && this.trail.run.state !== 'running')
            return this.stop()
        this.look()
        if(this.isRear)
            this.game.view.chase.look.rest = 4
        this.dots.forEach((dot, i) =>
        {
            const spot = this.spots[i]
            if(!spot)
                return void (dot.hidden = true)
            const { x, y, z } = spot.vehicle ? spot.vehicle.position : spot
            this.pin(dot, x, y + 0.3, z)
            dot.classList.toggle('is-on', i === this.at)
            dot.classList.toggle('is-far', !!spot.isFar)
        })
        this.updateTag()
        const { x, y, z } = player.position, { forward } = vehicle
        this.pin(this.ui.front, x + forward.x * 1.9, y + (this.isRear ? - 0.7 : 0.9) + forward.y * 1.9, z + forward.z * 1.9)
        this.pin(this.ui.rear, x - forward.x * 2.1, y + (this.isRear ? 1.5 : - 0.2) - forward.y * 2.1, z - forward.z * 2.1)
    }

    // How far the chosen one is, and the way of the line to it
    updateTag()
    {
        const { ui: { mark: tag }, trail } = this, spot = this.spots[this.at], { position, quaternion } = this.game.physicalVehicle
        if(!spot)
        {
            tag.hidden = true
            trail.rope.visible = false
            return
        }
        const { x, y, z } = spot.vehicle ? spot.vehicle.position : spot
        const from = getFairlead(trail.truck.name, this.isRear, this.from ??= new THREE.Vector3()).applyQuaternion(quaternion).add(position)
        const to = (this.to ??= new THREE.Vector3()).set(x, y - (spot.isGround ? 0 : 0.5), z)
        const away = position.distanceTo(to)
        this.pin(tag, x, y + 1.1, z)
        tag.classList.toggle('is-far', !!spot.isFar)
        this.set('tag', spot.isFar ? `${Math.max(0.1, away - trail.reach).toFixed(1)} m too far` : `${away.toFixed(1)} m${spot.lever === undefined ? '' : spot.lever < ENOUGH ? ' · little leverage' : ' · turns it over'}`)
        if(spot.isFar)
            trail.rope.visible = false
        else
            trail.drawRope(from, to, 0)
    }

    /**
     * Update
     */
    set(name, value)
    {
        if(this.text[name] !== value)
            this.ui[name].textContent = this.text[name] = value
    }

    getStates()
    {
        const { trail, kit } = this
        return { start: kit.isRunning, brake: !!this.game.physicalVehicle.handbrake, winch: trail.winch.isOn || this.isPicking, lights: kit.lights > 0, hazard: kit.isHazard, lock: trail.isLocked, tow: !!kit.rope.partner, radio: !!this.game.radio?.live.isOn }
    }

    setOn(isOn)
    {
        this.element.classList.toggle('is-visible', isOn)
        if(!isOn)
            return this.stop()
        this.game.layout?.apply([ 'gate' ])
    }

    update()
    {
        const { ui, acts, trail, kit } = this
        this.isPicking && this.updatePicker()
        // On a phone and from the seat it is not there
        this.game.inputs.mode === Inputs.MODE_TOUCH || kit.cabin.isShown || this.tacho.turn()
        // With the lamps outside, to the picture
        if(this.blink !== blink.value)
            acts.hazard.classList.toggle('is-lit', (this.blink = blink.value) > 0)
        this.tick = (this.tick ?? 0) - this.game.ticker.delta
        // The lever goes with the hand
        if(this.tick > 0 && this.gear === this.trail.gear)
            return
        this.tick = 0.08
        this.updateLine()
        const { physicalVehicle: vehicle, view } = this.game
        const { box } = trail, speed = Math.round(box.kmh), isOff = !kit.isRunning
        this.set('speed', String(speed))
        const lock = [ '', 'C', 'C+R', 'All' ][trail.locks]
        if(acts.lock.dataset.locks !== lock)
            acts.lock.dataset.locks = lock
        this.tacho.update(kit.isRunning)
        ui.fuel.style.transform = `scaleX(${trail.fuel.toFixed(2)})`
        ui.fuel.classList.toggle('is-low', trail.fuel < 0.25)
        ui.tank.classList.toggle('is-low', trail.fuel < 0.25)
        this.set('flow', box.flow.toFixed(1))
        const whole = 1 - trail.damage
        ui.hurt.style.transform = `scaleX(${whole.toFixed(2)})`
        if(ui.hurt.dataset.state !== getState(whole))
            ui.hurt.dataset.state = getState(whole)
        ui.body.classList.toggle('is-low', whole < 0.4)
        for(const [ name, value ] of Object.entries(trail.parts))
        {
            const state = value < 0.08 ? '' : value < 0.3 ? 'worn' : value < 0.65 ? 'bent' : 'gone'
            if(name !== 'engine' && ui[name].dataset.state !== state)
                ui[name].dataset.state = state
        }
        this.set('whole', `${Math.round(whole * 100)}%`)

        const gear = GEARS[trail.gear], { chase } = view
        this.set('state', kit.starting > 0 ? 'Starting' : isOff ? 'Off' : trail.heat === 'weak' ? 'Overheated' : trail.heat ? 'Hot' : vehicle.handbrake ? 'Parked' : box.isOver ? 'Engine too fast' : box.waits ? box.waits === 'gear' ? 'Slow down' : 'Stop first' : trail.gear === 'N' ? gear.name : trail.gear === 'R' ? trail.isLow ? 'Reverse low' : gear.name : `${trail.isLow ? 'Low' : 'Auto'} · ${box.gear + 1}`)
        const note = isOff || trail.heat === 'weak' || box.isOver || box.waits ? 'danger' : kit.starting > 0 || trail.heat || vehicle.handbrake ? 'true' : ''
        if(note !== (ui.state.dataset.note ?? ''))
            note ? ui.state.dataset.note = note : delete ui.state.dataset.note
        // Blinks until it is really in
        ui.gate.classList.toggle('is-waiting', !!box.waits)
        if(this.gear !== trail.gear)
        {
            // From one side to the other through the middle, as the slots go
            const last = GEARS[this.gear]
            if(last && last.x !== gear.x && !chase.reduced)
                ui.ball.animate([ [ last.x, last.y ], [ last.x, 0.5 ], [ gear.x, 0.5 ], [ gear.x, gear.y ] ].map(([ x, y ]) => ({ left: `${x * 100}%`, top: `${y * 100}%` })), { duration: 300, easing: 'ease-out' })
            this.gear = trail.gear
            ui.ball.style.left = `${gear.x * 100}%`
            ui.ball.style.top = `${gear.y * 100}%`
            ui.gate.setAttribute('aria-valuetext', `${gear.name}${box.top ? `, up to ${Math.round(box.top)} km/h` : ''}`)
            for(const name in this.letters)
                this.letters[name].classList.toggle('is-on', name === this.gear)
        }
        this.set('camera', chase.isDrone ? 'Drone' : { far: 'Trail', close: 'Close', low: 'Low', spot: 'Above', wheel: 'Wheels', underbody: 'Axles', front: 'Bonnet', interior: 'Cabin' }[chase.carView])
        this.set('key', 'Engine')
        const { run } = trail
        this.set('mode', getMode({ run }))
        this.set('tows', run && !run.drill && (run.mode === 'race' || run.mode === 'skill') ? `${run.tows} tow${run.tows === 1 ? '' : 's'}` : '')
        const states = { ...this.getStates(), view: chase.isFront || chase.isDrone }
        for(const name in states)
            acts[name].classList.toggle('is-on', !!states[name])
        acts.start.classList.toggle('is-needed', isOff && !(kit.starting > 0))
        acts.lights.classList.toggle('is-high', kit.lights > 1)
        acts.lights.classList.toggle('is-white', kit.fog === 'white')
        acts.hazard.setAttribute('aria-pressed', kit.isHazard)
        acts.start.classList.toggle('is-critical', trail.heat === 'weak')
        acts.view.classList.toggle('is-trail', !chase.isDrone && chase.carView === 'far')
        // No other car in reach: nothing to tie the rope to
        acts.tow.classList.toggle('is-out', !kit.rope.near && !kit.rope.partner)
        acts.tow.classList.toggle('is-needed', !!kit.rope.near && !kit.rope.partner)
        acts.winch.classList.toggle('is-needed', trail.stuck > 1.6 && !trail.winch.isOn && !this.isPicking)
        acts.winch.style.setProperty('--charge', trail.winch.charge.toFixed(2))
    }
}
