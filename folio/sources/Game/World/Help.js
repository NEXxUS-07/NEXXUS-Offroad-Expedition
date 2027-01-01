import { Game } from '../Game.js'
import { Inputs } from '../Inputs/Inputs.js'
import { CONTROLS, getPress } from '../../data/controls.js'

const KEY = 'ride-help', SHOWN = 9        // Seconds a hint stays, if it is not done before
const BY_ID = Object.fromEntries(CONTROLS.map(control => [ control.id, control ]))

/**
 * What to know when, each once in a life: "when" it helps, and "is" when it was done. The road comes first: they only come to who stands or crawls.
 * What a trail warns of anyway goes before them, see Trail.js:getTip()
 */
export const HINTS = [
    { control: 'refuel', when: (now) => now.needsFuel, is: (now, was) => now.cans < was.cans, text: 'The tank is low: pour a spare can' },
    { control: 'winch', when: (now) => now.stuck > 3 && !now.isHooked, is: (now) => now.isHooked, text: 'Stuck? The winch pulls you out' },
    { control: 'lock', when: (now) => now.slip > 0.5 && now.wheels < 4 && now.locks === 0, is: (now) => now.locks > 0, text: 'A wheel spins in the air: lock the axles' },
    { control: 'low', when: (now) => now.pitch > 14 && now.gear === 'A', is: (now) => now.gear[0] === 'L', text: 'Steep: low range has the force' },
    { control: 'softer', when: (now) => now.isSoft && now.psi > 17, is: (now) => now.goal < 15, text: 'Soft ground: let some air out' },
    { control: 'repair', when: (now) => now.damage > 0.35 && now.kits > 0, is: (now, was) => now.kits < was.kits, text: 'A repair kit mends a third of the damage' },
    { control: 'lights', when: (now) => now.isDark && now.lights === 0, is: (now) => now.lights > 0, text: 'It gets dark: turn on the lights' }
]

/**
 * Says what a control is for: a light around it, the words for what is in the hand right now, and "What is this?", where a press on a
 * button explains it instead of pressing it. What there is to say is in data/controls.js
 */
export class Help
{
    constructor(trail)
    {
        this.trail = trail
        this.game = Game.getInstance()
        this.done = new Set()
        try { const saved = JSON.parse(localStorage.getItem(KEY)); Array.isArray(saved) && saved.forEach(id => BY_ID[id] && this.done.add(id)) } catch(error) {}
        this.time = 0
        const element = this.element = document.createElement('div')
        element.className = 'control-help'
        element.hidden = true
        element.setAttribute('role', 'status')
        element.innerHTML = '<b></b><kbd></kbd><p></p><small></small><button type="button">Done</button>'
        element.querySelector('button').addEventListener('click', () => { this.stopAsking() })
        this.game.domElement.append(element)
        // Before anything else gets the press
        for(const type of [ 'pointerdown', 'mousedown', 'touchstart', 'pointerup', 'mouseup', 'touchend', 'click', 'contextmenu' ])
            addEventListener(type, (event) => { this.isAsking && this.catch(event) }, { capture: true, passive: false })
        addEventListener('keydown', (event) =>
        {
            if(!this.isAsking || event.code !== 'Escape')
                return
            event.preventDefault()
            event.stopImmediatePropagation()
            this.stopAsking()
        }, true)
    }

    get mode()
    {
        const { mode } = this.game.inputs
        return mode === Inputs.MODE_TOUCH ? 'touch' : mode === Inputs.MODE_GAMEPAD ? 'pad' : 'keys'
    }

    // The words for the device that was used last, with the real keys
    getPress(id)
    {
        return getPress(BY_ID[id], this.mode, this.game.inputs.actions, this.game.gearKeys ? Object.fromEntries([ 'A', 'N', 'R', 'L' ].map(gear => [ gear, this.game.gearKeys.getName(gear) ])) : {})
    }

    // Everything a lesson, a hint or a reason asks for, now
    getState()
    {
        const { trail, game } = this, { run, winch, box, kit } = trail, { physicalVehicle: vehicle, player, view: { chase } } = game, start = run?.drill?.from ?? 0, post = trail.lesson.post
        return {
            isCar: kit.isOn, isOnTrail: !!run, isTogether: !!game.party?.isOn, isRunning: kit.isRunning, isParked: kit.isParked, isPulled: !!kit.isHeld, isHeld: box.isHeld,
            speed: vehicle.xzSpeed, gas: player.pressed > 0.05 || Math.abs(player.accelerating) > 0.05, brake: player.braking > 0.05, steer: player.steering, gear: trail.gear, number: box.gear + 1, metres: trail.metres - start, end: (run?.drill?.to ?? 0) - start,
            pitch: Math.asin(Math.max(- 1, Math.min(1, vehicle.forward.y))) * 57.3, up: vehicle.upward.y, wheels: vehicle.car?.items.filter(wheel => wheel.inContact).length ?? 4, slip: vehicle.car?.slip ?? 0, stuck: trail.stuck ?? 0,
            psi: trail.psi, goal: trail.goal, isSoft: !!run && [ 'mud', 'sand', 'snow', 'clay' ].includes(trail.kind), locks: trail.locks, isHooked: winch.isOn, line: winch.length, toPost: post?.visible ? Math.hypot(player.position.x - post.position.x, player.position.z - post.position.z) : Infinity,
            damage: trail.damage, kits: run?.kits ?? 0, cans: run?.cans ?? 0, needsFuel: !!trail.needsFuel, flats: trail.repair?.flats.length ?? 0, lights: kit.lights, isDark: !!trail.isDark, view: chase.isDrone ? 'drone' : chase.carView, look: chase.look.yaw,
            isMap: !!game.map?.modal.isOpen, isTowOpen: !!kit.rope.panel?.tab
        }
    }

    // The first place of it that is seen
    find(id)
    {
        for(const at of BY_ID[id]?.at ?? [])
            for(const element of document.querySelectorAll(at))
                if(element.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
                    return element
        return null
    }

    // A light around it, one at a time. Null puts it out
    glow(id)
    {
        const element = id ? this.find(id) : null
        if(element === this.lit)
            return
        this.lit?.classList.remove('is-taught')
        element?.classList.add('is-taught')
        this.lit = element
    }

    show(id, { text = null, isHint = false } = {})
    {
        const control = BY_ID[id], [ title, key, words, why, button ] = this.element.children, press = this.getPress(id), reason = isHint ? null : control.why?.(this.getState())
        title.textContent = control.name
        key.textContent = press ?? 'Not on this device'
        words.textContent = text ?? `${control.does} ${control.use}`.trim()
        why.textContent = reason ? `Not now: ${reason}` : ''
        why.hidden = !reason
        button.hidden = isHint
        this.element.classList.toggle('is-hint', isHint)
        this.element.hidden = false
        this.glow(id)
    }

    hide()
    {
        this.element.hidden = true
        this.glow(null)
    }

    // "What is this?": a press explains
    ask()
    {
        this.isAsking = true
        this.hint = null
        document.documentElement.classList.add('is-asking')
        const [ title, key, words, why, button ] = this.element.children
        title.textContent = 'What is this?'
        key.textContent = this.mode === 'touch' ? 'Tap a button' : 'Click a button'
        words.textContent = 'It is explained, not pressed.'
        why.hidden = true
        button.hidden = false
        this.element.classList.remove('is-hint')
        this.element.hidden = false
    }

    stopAsking()
    {
        this.isAsking = false
        document.documentElement.classList.remove('is-asking')
        this.hide()
    }

    catch(event)
    {
        if(this.element.contains(event.target))
            return
        event.preventDefault()
        event.stopImmediatePropagation()
        if(event.type !== 'pointerdown' || !(event.target instanceof Element))
            return
        const gear = event.target.closest('[data-gear], [data-pick]')?.dataset, place = gear?.gear ?? gear?.pick, control = CONTROLS.find(one => one.gear && place && one.gear === place[0]) ?? CONTROLS.find(({ at }) => at.some(name => event.target.closest(name)))
        control && this.show(control.id)
    }

    // The hints of the first drives, one at a time
    update(delta)
    {
        const { trail } = this, { run } = trail
        if(this.isAsking)
            return
        if(!run || run.state !== 'running' || run.drill || trail.isTowing || this.game.isPanelOpen)
            return this.hint ? this.drop() : undefined
        if((this.time -= delta) > 0)
            return
        this.time = 0.3
        const now = this.getState()
        if(this.hint)
        {
            this.left -= 0.3
            if(this.hint.is(now, this.was) || this.left < 0)
                this.learn(this.hint.control)
            else if(!this.hint.when(now) || now.speed > 2.4)
                this.drop()
            return
        }
        if(now.speed > 1.2 || !this.game.inputs.filters.has('wandering'))
            return
        const next = HINTS.find(({ control, when }) => !this.done.has(control) && when(now))
        if(!next)
            return
        this.hint = next
        this.was = now
        this.left = SHOWN
        this.show(next.control, { text: next.text, isHint: true })
    }

    // It comes again another time
    drop()
    {
        this.hint = null
        this.hide()
    }

    learn(id)
    {
        this.done.add(id)
        this.save()
        this.drop()
    }

    forget()
    {
        this.done.clear()
        this.save()
    }

    save()
    {
        try { localStorage.setItem(KEY, JSON.stringify([ ...this.done ])) } catch(error) { this.game.core.errors.add('help', error) }
    }
}
