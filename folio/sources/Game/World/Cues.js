import { Game } from '../Game.js'
import { Menu } from '../Menu.js'
import { POCKETS } from '../../data/cues.js'
import { CuePlan, getOpacity, getPlaces, SHOWN } from './cue-math.js'

const ICONS = {
    fog: '<path d="M5 8h11M3 12h18M6 16h12M10 20h7M8 4h7"/>',
    slip: '<path d="M8 20c-3-3 3-5 0-8s3-5 0-8M16 20c-3-3 3-5 0-8s3-5 0-8"/>',
    down: '<path d="M3 6l18 12M21 11v7h-7"/>',
    sand: '<path d="M2 17c4-8 7-8 10 0 2-5 5-5 10 0M5 21h14"/>',
    water: '<path d="M2 9q2.500-3 5 0t5 0 5 0 5 0M2 15q2.500-3 5 0t5 0 5 0 5 0M12 20v2"/>',
    rock: '<path d="M3 19l4-9 5-3 3 5 4 1 2 6z"/>',
    tilt: '<path d="M3 19L21 9M8 12l6-3.500 1.500 3"/>',
    line: '<path d="M7 21L9 3M17 21L15 3M12 20v-3M12 13v-3M12 6V4"/>',
    winch: '<path d="M12 3v8M12 11a4.500 4.500 0 1 1-4.500 5M9 3h6"/>',
    paw: '<path d="M8 16c0-2.500 2-4 4-4s4 1.500 4 4-2 4-4 3.500S8 18.500 8 16zM6 11V9.500M10 8V6M14 8V6M18 11V9.500"/>'
}
const NEAR = 8.5, AHEAD = 34                            // Metres from the way, and ahead, in which an animal counts
const LARGE = [ 'elephant', 'giraffe', 'zebra', 'antelope', 'gazelle', 'wildebeest', 'warthog', 'lion', 'lioness', 'oryx', 'crocodile', 'cheetah', 'hyena', 'rhino', 'buffalo', 'ostrich', 'jaguar', 'tapir', 'capybara', 'caiman', 'monkey', 'ram', 'coyote', 'deer', 'hippo', 'meerkat' ]

/**
 * One second of advice before a hard place: an icon and a few words. When and what is in cue-math.js. All other messages of the trail
 * go first, and nothing waits for its turn
 */
export class Cues
{
    constructor(trail)
    {
        this.game = Game.getInstance()
        this.trail = trail
        this.isCalm = matchMedia('(prefers-reduced-motion: reduce)')
        this.plans = {}
        this.shown = null
        this.animals = []
        this.look = 0
    }

    get element() { return this.trail.hud.cue }

    getPlan()
    {
        const { data, map: { name } } = this.trail
        return this.plans[name]?.data === data ? this.plans[name] : this.plans[name] = Object.assign(new CuePlan(getPlaces({ points: this.trail.points, parts: data.parts, pockets: POCKETS[name]?.places })), { data })
    }

    // Large animals near the way ahead
    find(way)
    {
        const { trail, game } = this, animals = game.worlds?.current?.world?.animals ?? game.worlds?.current?.animals, origin = animals?.world?.origin
        this.animals.length = 0
        if(!origin || !way)
            return
        const { x: px, z: pz } = game.player.position
        for(const name in animals.kinds)
            if(LARGE.includes(name))
                animals.kinds[name].spots.forEach((spot, i) =>
                {
                    const x = origin.x - spot.x, z = origin.z - spot.z
                    if(Math.hypot(x - px, z - pz) > AHEAD)
                        return
                    for(let far = 4; far < AHEAD; far += 3)
                    {
                        const place = trail.getPlace(trail.metres + far * way)
                        if(Math.hypot(place.x - x, place.z - z) < NEAR)
                        {
                            const at = trail.metres + far * way
                            return this.animals.push({ id: `${name}${i}`, from: at, to: at, way: 0, kind: 'space' })
                        }
                    }
                })
    }

    update(delta)
    {
        const { trail, game, shown } = this, { run, kit, hud } = trail
        const isIdle = !run || run.state !== 'running' || trail.isTowing || run.calm > 0.6 || trail.aside > 8 || game.menu.state !== Menu.CLOSED || trail.box.raw === undefined || !kit.isOn
        if(!run && !shown)
            return
        const plan = this.getPlan(), time = game.ticker.elapsed * 1000
        if(this.plan !== plan)
            this.plan?.drop(), this.plan = plan
        this.look -= delta
        if(this.look < 0)
        {
            this.look = 0.4
            this.find(isIdle ? 0 : plan.way)
        }
        const { stuck = 0, winch } = trail
        // Before the longer words of Trail.js:getTip(), which come later and win
        const extra = stuck > 0.15 && winch.anchor && !winch.isOn ? [ ...this.animals, { id: 'bogged', from: trail.metres, to: trail.metres, way: 0, kind: 'winch', isHere: true } ] : this.animals
        const isBusy = !!hud.warn.classList.contains('is-visible') && time - (this.warned ?? - Infinity) < 3200
        const now = plan.update({ time, metres: trail.metres, delta, isBusy, isStill: isIdle, extra, speed: trail.box.kmh, gas: Math.abs(trail.gas), slip: game.physicalVehicle.car.slip, isLow: trail.isLow, lamps: kit.lights > 0 })
        if(now !== shown)
        {
            this.shown = now
            if(now)
            {
                this.element.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[now.icon]}</svg><span>${now.words}</span>`
                this.element.dataset.cue = now.message
            }
            this.element.hidden = !now
        }
        if(now)
            this.element.style.opacity = getOpacity(Math.min(time - now.at, SHOWN), this.isCalm.matches).toFixed(2)
    }

    // Another message of the trail came: it wins at once
    yield()
    {
        this.warned = this.game.ticker.elapsed * 1000
        this.plan?.drop()
        this.shown = null
        this.element.hidden = true
    }
}
