import gsap from 'gsap'
import { Game } from '../../Game.js'
import { getAngles, getLying, Settled } from '../../../data/rollover.js'

const ASK = 4                   // Seconds the second press may take
const TRIED = 25                // Seconds before the tow truck is offered: first the winch
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle))

/**
 * A car that lies on its side or its roof stays there. This says how it lies, and gives its driver the winch, a friend and, last, the way
 * out. It moves nothing: what turns the car is the line, see Winch.js
 */
export class Rollover
{
    constructor(kit)
    {
        this.game = Game.getInstance()
        this.kit = kit
        this.trail = kit.trail
        this.settled = new Settled()
        this.isOn = false
        this.text = {}
        this.element = this.game.domElement.querySelector('.js-rollover')
        this.ui = Object.fromEntries([ ...this.element.querySelectorAll('[data-over]') ].map(child => [ child.dataset.over, child ]))
        this.setButtons()
    }

    setButtons()
    {
        const { ui, kit, trail } = this
        const press = (name, act) => { ui[name].addEventListener('click', () => { ui[name].blur(); act() }) }
        press('pick', () => { trail.winch.isOn ? kit.cockpit.pair() : kit.cockpit.start() })
        press('free', () => { trail.release() })
        press('help', () => { kit.rope.panel.open('tow') })
        press('last', () => { this.leave() })
        for(const [ name, way ] of [ [ 'in', 1 ], [ 'out', - 1 ] ])
        {
            const button = ui[name]
            button.addEventListener('pointerdown', (event) => { event.preventDefault(); button.setPointerCapture(event.pointerId); trail.reel(way) })
            for(const type of [ 'pointerup', 'pointercancel', 'lostpointercapture' ])
                button.addEventListener(type, () => { trail.reel(0) })
            // With the keys of a keyboard and the button of a controller too
            button.addEventListener('keydown', ({ code, repeat }) => { !repeat && (code === 'Enter' || code === 'Space') && trail.reel(way) })
            for(const type of [ 'keyup', 'blur' ])
                button.addEventListener(type, () => { trail.reel(0) })
        }
        for(const type of [ 'pointerdown', 'mousedown', 'touchstart', 'wheel' ])
            this.element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
    }

    set(name, value)
    {
        if(this.text[name] !== value)
            this.ui[name].textContent = this.text[name] = value
    }

    // The tow truck, or the end of an attempt: only what was asked for twice
    confirm()
    {
        const now = performance.now(), isSure = now < (this.asked ?? - Infinity) + ASK * 1000
        this.asked = isSure ? null : now
        isSure || this.trail.warn('Really? Press again: the damage and the fuel stay as they are', 'hit')
        return isSure
    }

    leave()
    {
        const { trail, game } = this
        trail.run ? trail.tow() : this.confirm() && game.player.respawn()
    }

    // From outside, with the car and what is around it in the picture
    show()
    {
        const { chase } = this.game.view, { trail } = this
        this.isOn = true
        this.time = 0
        this.element.hidden = false
        document.documentElement.classList.add('is-rolled')
        this.view = chase.isFront ? chase.carView : null
        chase.leaveCar()
        if(chase.isFront)
            chase.carView = 'far'
        // Looked at from where its wheels point to, a bit from above: there the anchors are that help
        const { upward, sideward } = this.game.physicalVehicle, flat = Math.hypot(upward.x, upward.z) > 0.5 ? upward : sideward
        const yaw = wrap(Math.atan2(flat.x, flat.z) - chase.yaw), near = Math.abs(yaw) > Math.PI / 2 && flat === sideward ? wrap(yaw + Math.PI) : yaw
        gsap.to(chase.look, { yaw: near * 0.55, pitch: - 0.12, duration: chase.reduced ? 0 : 0.9, ease: 'power2.inOut', overwrite: true })
    }

    hide()
    {
        const { chase } = this.game.view
        this.isOn = false
        this.asked = null
        this.element.hidden = true
        document.documentElement.classList.remove('is-rolled')
        // Back into the seat, if nobody chose another place meanwhile
        if(this.view && !chase.isFront)
            chase.carView = this.view
        this.view = null
        chase.look.rest = 0
        const { run } = this.trail
        run?.state === 'running' && !this.trail.isTowing && this.game.physicalVehicle.upward.y > 0.6 && this.trail.warn('Back on its wheels', 'good')
    }

    update(delta)
    {
        const { trail, kit, game, ui } = this, { physicalVehicle: vehicle } = game, { run, winch } = trail
        const canBe = kit.isOn && !trail.isTowing && (!run || run.state === 'running' && (!run.drill || run.drill.isRolled))
        const isOn = canBe && this.settled.update(delta, vehicle.upward.y, vehicle.xzSpeed)
        canBe || this.settled.update(delta, 1, 0)
        if(isOn !== this.isOn)
            isOn ? this.show() : this.hide()
        if(!this.isOn)
            return
        this.time += delta
        this.tick = (this.tick ?? 0) - delta
        if(this.tick > 0)
            return
        this.tick = 0.1
        const { roll, pitch } = getAngles(vehicle.forward, vehicle.sideward, vehicle.upward), isStrict = trail.extreme.isStrict
        this.set('how', getLying(roll))
        this.set('roll', `${Math.abs(Math.round(roll))}°`)
        this.set('pitch', `${Math.round(pitch)}°`)
        this.set('wheels', `${vehicle.car.items.filter(({ inContact }) => inContact).length} of 4`)
        this.set('damage', `${Math.round(trail.damage * 100)}%`)
        this.set('cable', winch.isOn ? `${winch.length.toFixed(1)} m` : '–')
        this.set('pull', winch.isOn ? `${Math.round(winch.load * 100)}%` : '–')
        this.set('state', winch.isOn ? winch.sling && winch.sling.lever < 0.3 && winch.load > 0.3 ? 'Little leverage: try the other side' : winch.state : winch.refusal ?? 'The winch can turn it over')
        for(const name of [ 'in', 'out', 'free' ])
            ui[name].disabled = !winch.isOn || winch.out < 1
        ui.pick.disabled = winch.isOn && trail.other.isOn || winch.isHot && !winch.isOn
        ui.in.classList.toggle('is-on', winch.isOn && winch.isIn)
        ui.out.classList.toggle('is-on', winch.isOn && winch.reel < 0)
        // Last of all, and kept apart
        const isLast = isStrict || !run || this.time > TRIED || !!winch.refusal
        ui.last.hidden === isLast && (ui.last.hidden = !isLast)
        this.set('last', this.asked && performance.now() < this.asked + ASK * 1000 ? 'Press again' : isStrict ? 'Give up' : 'Emergency recovery')
    }
}
