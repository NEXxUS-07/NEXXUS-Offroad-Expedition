import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { GEARS } from './Cockpit.js'
import { getAside, getBeside, getFree, getTurned, Hints, HINTS, WIPE_NAMES, WIPES } from '../../data/cabin.js'
import { Inputs } from '../Inputs/Inputs.js'
import { clamp } from '../utilities/maths.js'

const RIM = 0.19                                     // Metres from the middle of the wheel to its rim
const REACH = { levers: 0.3, horn: 0.42, spokes: 0.7, rim: 1.06, thumb: 1.55 }     // Shares of that
const FULL = 1.75                                    // As far as a thumb turns the wheel, in both directions
const SHOWN = { usual: 1200, gear: 1500 }            // Milliseconds of a sign
const SIGN = 38                                      // Pixels
const STORAGE_KEY = 'cabin-guide'
const OWN = {
    window: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V11L10 4H20V20Z"/><path d="M4 13H20M12 15.500V18M10.500 16.500L12 18L13.500 16.500"/></svg>',
    wipers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.500 10.500C8 5 16 5 21.500 10.500L18 16.500C14.500 13.500 9.500 13.500 6 16.500z"/><path d="M12 20 7.500 9.500"/><circle cx="12" cy="20" r="1.200" fill="currentColor"/></svg>',
    hot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 3v11M12 5h4M12 9h4"/><circle cx="12" cy="16" r="2.200" fill="currentColor"/><path d="M2.500 20c1.600 1.300 3.200 1.300 4.800 0 1.600 1.300 3.200 1.300 4.700 0 1.500 1.300 3.100 1.300 4.700 0 1.600 1.300 3.200 1.300 4.800 0"/></svg>',
    broken: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.500 21.500 20h-19zM12 10v4.500M12 17.300v.1"/></svg>'
}
const NAMES = { start: 'Engine', brake: 'Parking brake', winch: 'Winch', lock: 'Differential lock', lights: 'Lights', tow: 'Tow rope', radio: 'Radio', wipers: 'Wipers', window: 'Window', horn: 'Horn' }
const ALARMS = { fuel: 'Fuel is almost empty', hot: 'Engine is too hot', broken: 'The car is badly damaged' }
// What a sign or a hint never lies on
const TAKEN = '.minimap, .minimap .camera, .minimap .fps, .trail .close, .trail .way, .trail .strip, .trail .quest, .trail .warn.is-visible, .trail-lesson, .menu-trigger, .party-trigger, .ride-buttons .pedal, .ride-buttons .brake, .cockpit .ask, .cockpit .line-out, .crew .board, .notifications > *, .trail .tools .is-needed, .js-cockpit .shifter, .cabin-hud .alarms, .cabin-hud .all'

/**
 * The cabin of a phone: two pedals stay on the glass, all the rest is done on the car itself. The wheel turns with the thumb on its rim,
 * its middle is the horn, the lever goes through its gate, on the car or in the panel over the pedals, and every other switch is where it is. One small sign says what was done
 */
export class CabinTouch
{
    constructor(cabin)
    {
        this.game = Game.getInstance()
        this.cabin = cabin
        this.kit = cabin.kit
        this.element = this.game.domElement.querySelector('.js-cabin-hud')
        this.sign = this.element.querySelector('.sign')
        this.alarms = this.element.querySelector('.alarms')
        this.hint = this.element.querySelector('.hint')
        let saved = null
        try { saved = localStorage.getItem(STORAGE_KEY) } catch(error) { this.game.core?.errors?.add('cabin', error.message) }
        this.hints = new Hints(saved)
        this.said = null
        this.all = this.element.querySelector('.all')
        this.isClean = this.isAll = false
        this.amount = 0             // How far the view stands aside, so that the pedals lie beside the switches
        this.aside = 0
        this.game.viewport.events.on('change', () => { this.size = 0 })
        this.wheel = null           // The finger on the rim
        this.turn = 0
        this.vectors = { middle: new THREE.Vector3(), side: new THREE.Vector3(), up: new THREE.Vector3() }
        this.icons = { ...OWN }
        for(const name of [ 'start', 'brake', 'horn', 'lights', 'radio', 'tow' ])
            this.icons[name] = this.kit.buttons[name].querySelector('svg').outerHTML
        for(const name of [ 'lock', 'winch' ])
            this.icons[name] = this.game.domElement.querySelector(`.js-cockpit [data-act=${name}] svg`).outerHTML
        this.icons.fuel = this.game.domElement.querySelector('.trail [data-hud=fuelButton] svg').outerHTML
        this.setButtons()
    }

    setButtons()
    {
        for(const button of this.element.querySelectorAll('button'))
            for(const type of [ 'touchstart', 'pointerdown' ])
                button.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
        this.all.addEventListener('click', () =>
        {
            this.all.blur()
            this.isAll = !this.isAll
            this.all.setAttribute('aria-pressed', this.isAll)
            this.game.audio.groups.get('click')?.play()
        })
        this.game.ticker.events.on('tick', () => { this.said && this.cabin.isShown && this.cabin.item && this.placeHint() }, 997)
    }

    // Who chose arrows to steer with keeps them, and an upright phone has its own places
    get canBeClean()
    {
        const { inputs, controls } = this.game
        return this.cabin.isShown && inputs.mode === Inputs.MODE_TOUCH && !controls.isButtons && innerWidth > innerHeight
    }

    update(delta)
    {
        const can = this.canBeClean, isClean = can && !this.isAll
        if(can !== this.wasAble)
        {
            this.wasAble = can
            document.documentElement.classList.toggle('is-in-cockpit', can)
            if(!can)
                this.isAll = false, this.all.setAttribute('aria-pressed', false)
        }
        if(isClean !== this.isClean)
        {
            this.isClean = isClean
            document.documentElement.classList.toggle('is-cockpit-clean', isClean)
            this.cabin.look(false)
            this.game.layout?.apply()
            this.game.layout?.settle(true)
            this.measure()
        }
        // With a mouse the panel of the gears is where the pedals are on a phone
        const isAside = isClean || this.cabin.pad.isBeside
        if(isAside && this.size !== innerWidth * 1e4 + innerHeight)
            this.measure()
        this.amount = this.cabin.isFresh ? + isAside : clamp(this.amount + (isAside ? 1 : - 1) * delta / 0.3, 0, 1)
        this.updateSigns()
        this.updateHint(delta)
    }

    get share()
    {
        return this.amount * this.amount * (3 - 2 * this.amount)
    }

    // How far to the side the view has to go, once for a screen and for the places of the pedals
    measure()
    {
        const { cabin } = this, { held } = this.game.stick, { pad, screen } = cabin, eye = cabin.item?.eye.bone.position
        this.size = innerWidth * 1e4 + innerHeight
        if(!eye || !this.isClean && !pad.isBeside)
            return
        const boxes = (this.isClean ? [ held.pedal, held.brake ] : [ pad.element ]).map(element => element.getBoundingClientRect()).filter(({ width, left }) => width && left > innerWidth / 2)
        const place = ({ at, size }) => ({ at: at.map((value, i) => value - eye.getComponent(i)), wide: size[0] })
        const { base, wide } = screen.mount, corner = this.vectors.side.set(wide / 2, 0, 0).applyMatrix4(base).sub(eye).toArray()
        this.aside = getAside({ points: [ ...cabin.item.controls.filter(control => cabin.isSwitch(control) || control.act === 'gear').map(place), { at: corner, wide: 0 } ], wheel: cabin.item.parts.steering_wheel.home.x - eye.x, edge: Math.min(innerWidth, ...boxes.map(({ left }) => left)) - 8, width: innerWidth, height: innerHeight, fov: cabin.getUsual(), pitch: cabin.getDown() })
    }

    /**
     * The wheel
     */
    // Where a finger is on the wheel: 1 is the rim, and the angle around its middle. The wheel leans, so its own two sides are the measure
    getRim(x, y)
    {
        const { middle, side, up } = this.vectors, { item } = this.cabin, { width, height } = this.game.viewport, { camera } = this.game.view, part = item.parts.steering_wheel
        const project = (point, a, b) =>
        {
            point.set(a * RIM, b * RIM, 0).applyQuaternion(part.rest).add(part.bone.position).applyMatrix4(item.group.matrixWorld).project(camera)
            return point.set((point.x + 1) / 2 * width, (1 - point.y) / 2 * height, 0)
        }
        project(middle, 0, 0)
        project(side, 1, 0).sub(middle)
        project(up, 0, 1).sub(middle)
        const det = side.x * up.y - side.y * up.x
        x -= middle.x
        y -= middle.y
        const a = (x * up.y - y * up.x) / det, b = (side.x * y - side.y * x) / det
        return { far: Math.hypot(a, b), angle: Math.atan2(b, a), x: middle.x, y: middle.y }
    }

    // What a finger comes down on. "found" is the closest of the switches
    take(event, found)
    {
        const rim = this.getRim(event.clientX, event.clientY)
        const isBeside = found && (this.cabin.isSwitch(found) || found.act === 'gear')
        if(isBeside && rim.far > REACH.rim)
            return { found }
        // The two levers behind the wheel look out between its spokes
        if(rim.far > REACH.levers && rim.far < REACH.spokes && found && !isBeside && found.act !== 'horn')
            return { found }
        if(rim.far < REACH.horn)
            return { found: this.cabin.item.controls.find(({ act }) => act === 'horn') }
        if(rim.far < REACH.thumb && !this.wheel && !this.game.stick.active)
        {
            this.wheel = { id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, turn: 0 }
            this.game.stick.hold(0)
            return { isWheel: true }
        }
        return {}
    }

    move(event)
    {
        const { wheel } = this
        if(event.pointerId !== wheel?.id)
            return
        // Both places in the picture of now: when the view or the size of the window has moved the wheel, the hand has not turned it
        const { angle, far } = this.getRim(event.clientX, event.clientY), before = this.getRim(wheel.lastX, wheel.lastY)
        // Over the middle there is no direction
        if(far > 0.2 && before.far > 0.2)
            wheel.turn = getTurned(wheel.turn, before.angle, angle, FULL)
        wheel.lastX = event.clientX
        wheel.lastY = event.clientY
        const side = Math.abs(wheel.turn) / FULL
        this.game.stick.hold(Math.sign(wheel.turn) * this.game.controls.shape(clamp((side - 0.02) / 0.98, 0, 1), 0.3))
    }

    release(event)
    {
        if(event && event.pointerId !== this.wheel?.id || !this.wheel)
            return
        this.wheel = null
        this.game.stick.release()
    }

    // As it is drawn: with the hand on it, and back by itself
    getTurn(delta, steer, most)
    {
        const wanted = this.wheel ? this.wheel.turn : steer / most * FULL
        return this.turn = this.cabin.isFresh ? wanted : this.turn + (wanted - this.turn) * (1 - Math.exp(- delta * (this.wheel ? 30 : 14)))
    }

    // How far the lever goes for one gear: there has to be room for both of them below
    getStep({ clientY }, gear)
    {
        const rows = 2 - (GEARS[gear]?.y ?? 0) * 2
        return clamp((innerHeight - 10 - clientY) / Math.max(1, rows), 20, 44)
    }

    /**
     * Signs
     */
    updateSigns()
    {
        const { cabin, kit } = this
        if(!cabin.isShown)
            return this.last && this.hide()
        const { last } = this, now = cabin.states
        this.last = now
        if(last && this.isClean)
            for(const name in now)
                if(now[name] !== last[name])
                {
                    // The lamps that go on by themselves in the dusk are no news, nor is a station while the radio is off, nor the brake: it closes and
                    // opens by itself
                    if(name === 'brake' || name === 'fog' && (now.lights !== 1 || last.lights !== 1) || name === 'knob' || name === 'lights' && !kit.isChosen || name === 'horn' && !now.horn || name === 'station' && !now.radio)
                        continue
                    this.did(name === 'gear' || name === 'horn' ? name : 'switches')
                    // The other colour of the fog lamps is one more step of the same switch
                    name === 'fog' ? this.say('lights', now.lights) : this.say(name, now[name])
                    break
                }
        this.updateAlarms()
    }

    say(name, value)
    {
        const { sign, kit } = this, isGear = name === 'gear', act = name === 'station' ? 'radio' : name, isOn = name === 'wipers' ? value !== 'off' : name === 'station' || !!value
        const content = isGear ? `<b>${value.replace('-', '−')}</b>` : this.icons[act]
        if(sign.dataset.name !== act)
            sign.innerHTML = content
        else if(isGear)
            sign.firstChild.textContent = value.replace('-', '−')
        sign.dataset.name = act
        sign.classList.toggle('is-off', !isOn)
        sign.classList.toggle('is-white', name === 'lights' && value === 1 && kit.fog === 'white')
        // Three kinds of lamps and of locks: as many dots
        sign.dataset.level = [ 'lights', 'lock' ].includes(name) ? value : name === 'wipers' ? Math.max(0, WIPES.indexOf(value) - 1) : 0
        sign.setAttribute('aria-label', name === 'wipers' ? `Wipers ${WIPE_NAMES[value] ?? 'by themselves'}` : isGear ? `Gear ${value}` : `${NAMES[act]}${name === 'horn' ? '' : isOn ? ' on' : ' off'}`)
        // The same words in large letters would be a second one
        const { warn } = kit.trail.hud
        if([ 'lights', 'lock', 'start' ].includes(name) && warn.dataset.kind !== 'hit')
            warn.classList.remove('is-visible')
        if(!sign.classList.contains('is-visible'))
        {
            const at = this.find(SIGN, SIGN)
            sign.style.left = `${at.x}px`
            sign.style.top = `${at.y}px`
            sign.classList.add('is-visible')
        }
        clearTimeout(this.timer)
        this.timer = setTimeout(() => { sign.classList.remove('is-visible') }, isGear ? SHOWN.gear : SHOWN.usual)
    }

    hide()
    {
        this.last = null
        clearTimeout(this.timer)
        this.sign.classList.remove('is-visible')
        this.alarmed = ''
        this.alarms.replaceChildren()
    }

    // The free place that is closest to the middle of the upper edge, beside the road
    find(wide, high)
    {
        const box = this.element.getBoundingClientRect(), f = innerHeight / 2 / Math.tan(this.cabin.getUsual() * Math.PI / 360), road = innerWidth / 2 + Math.tan(this.aside * this.share) * f
        // The task is only away while the driver looks at the switches: its place is not free, it comes back under the sign
        const taken = [ ...this.game.domElement.querySelectorAll(TAKEN) ].filter(element => element.offsetWidth && (element.matches('.quest') || getComputedStyle(element).visibility !== 'hidden')).map(element => element.getBoundingClientRect())
        taken.push({ left: road - 90, right: road + 90, top: innerHeight * 0.18, bottom: innerHeight * 0.6 })
        const at = getFree({ wide, high, box, taken, x: innerWidth / 2, y: box.top, bottom: innerHeight * 0.45 })
        return { x: at.x - box.left, y: at.y - box.top }
    }

    // What the driver has to know stays until it is over
    updateAlarms()
    {
        const { lamps } = this.cabin, list = this.isClean && lamps ? Object.keys(ALARMS).filter(name => lamps[name] === 'red') : [], key = list.join()
        if(key === this.alarmed)
            return
        this.alarmed = key
        this.alarms.innerHTML = list.map(name => `<i role="img" aria-label="${ALARMS[name]}">${this.icons[name]}</i>`).join('')
    }

    /**
     * The first time
     */
    remember()
    {
        try { localStorage.setItem(STORAGE_KEY, this.hints.save()) } catch(error) { this.game.core?.errors?.add('cabin', error.message) }
    }

    did(name)
    {
        this.hints.did(name) && this.remember()
    }

    // From the settings: all of them once more, now or the next time in the seat
    replay()
    {
        this.hints = new Hints()
        this.remember()
    }

    updateHint(delta)
    {
        const { cabin, hints, hint, game } = this
        // What the hands do, asked for or not. The lever and the switches: see updateSigns()
        if(this.isClean && !hints.isDone)
        {
            this.wheel && Math.abs(this.wheel.turn) > 0.25 && this.did('wheel')
            game.player.accelerating > 0.1 && this.did('pedal')
        }
        // First the car, then the words, and never two at once
        const isFree = this.isClean && !hints.isDone && cabin.board.amount === 1 && !cabin.glance.amount && game.inputs.filters.has('wandering') && !this.sign.classList.contains('is-visible') && !game.domElement.querySelector('.trail-lesson')?.offsetWidth
        if(isFree)
            hints.update(game.ticker.real) && this.remember()      // As on the wall: a slow phone would show each of them ten times as long
        else if(hints.now)
            hints.stop()
        if(hints.now === this.said)
            return
        this.said = hints.now
        hint.classList.toggle('is-visible', !!this.said)
        if(!this.said)
            return
        hint.textContent = HINTS[this.said]
        this.placeHint()
    }

    // The thing on the screen that the words are about
    getThing(name)
    {
        const { cabin, vectors, game } = this, box = (x, y, w, h = w) => ({ left: x - w, right: x + w, top: y - h, bottom: y + h })
        if(name === 'pedal')
            return game.stick.held.pedal.getBoundingClientRect()
        if(name === 'wheel' || name === 'horn')
        {
            const { x, y } = this.getRim(0, 0), r = Math.abs(vectors.side.x)
            return box(x, y, r * (name === 'horn' ? 0.42 : 1))
        }
        cabin.getReach(0, 0, 1)
        const list = cabin.item.controls.filter(control => name === 'gear' ? control.act === 'gear' : cabin.isSwitch(control))
        return { left: Math.min(...list.map(({ x, w }) => x - w / 2)), right: Math.max(...list.map(({ x, w }) => x + w / 2)), top: Math.min(...list.map(({ y, h }) => y - h / 2)), bottom: Math.max(...list.map(({ y, h }) => y + h / 2)) }
    }

    // Beside it in the picture that is about to be drawn: once the car and the camera have moved
    placeHint()
    {
        const { cabin, hint, game } = this, key = `${this.said} ${innerWidth} ${innerHeight}`
        game.view.camera.updateMatrixWorld()
        cabin.item.group.updateWorldMatrix(true, false)
        if(key !== this.placed)
        {
            this.placed = key
            const box = this.element.getBoundingClientRect(), taken = [ ...game.domElement.querySelectorAll(TAKEN) ].filter(element => element.offsetWidth && element.checkVisibility({ visibilityProperty: true, opacityProperty: true })).map(element => element.getBoundingClientRect())
            this.room = { box, taken, wide: hint.offsetWidth, high: hint.offsetHeight }
        }
        const { box, taken, wide, high } = this.room, sides = { switches: [ 'below', 'above', 'left' ], gear: [ 'left', 'above', 'right' ], horn: [ 'above', 'right', 'left' ] }[this.said]
        const { x, y } = getBeside({ wide, high, at: this.getThing(this.said), taken, width: innerWidth, height: innerHeight, sides })
        hint.style.translate = `${Math.round(x - box.left)}px ${Math.round(y - box.top)}px`
    }
}
