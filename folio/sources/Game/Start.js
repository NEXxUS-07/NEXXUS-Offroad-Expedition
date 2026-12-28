import { Game } from './Game.js'
import { getLowRatio, getStart, goOn, STAGES } from '../data/start.js'
import { judge } from '../data/pressure.js'

const WINDOW = 0.35                             // Seconds that are looked at together
const FIRST_SHADOWS = 512

/**
 * The first seconds of a visit: see data/start.js. A layer over the graphics, it changes no choice and saves nothing. While it is on, the
 * two watches over the speed (Quality.js and Load.js) wait
 */
export class Start
{
    constructor()
    {
        this.game = Game.getInstance()
        this.state = getStart()
        this.isOn = !/check|nostart/i.test(location.hash)
        this.queue = []
        this.gaps = []
        this.isEven = false
        this.log = []
        this.game.ticker.events.on('tick', () => { this.isOn && this.update() }, 0)
    }

    get stage()
    {
        return STAGES[this.state.stage]
    }

    // The least step of Load.js
    get detail()
    {
        return this.isOn ? this.stage.detail : 0
    }

    getRatio(full)
    {
        return this.isOn && !this.game.studio?.mode ? getLowRatio(full, this.stage.sharp) : full
    }

    getShadows(size)
    {
        return this.isOn && !this.stage.shadows ? Math.min(size, FIRST_SHADOWS) : size
    }

    // Files nobody needs at the start: one after the other when it is over
    later(callback)
    {
        this.isOn ? this.queue.push(callback) : callback()
    }

    update()
    {
        const { reveal, warmup, world, worlds, quality } = this.game, now = performance.now(), delta = (now - (this.last ?? now)) / 1000
        this.last = now
        // Behind a curtain nobody sees the change, and the maps have their own rules
        if(world?.trail?.run || worlds?.current)
            return this.finish()
        const isSeen = !document.hidden && delta < 1 && !!warmup?.isReady && (reveal?.step === 2 || reveal?.step === 0)
        if(!isSeen || !delta)
        {
            this.gaps.length = 0
            return
        }
        this.gaps.push(delta)
        const time = this.gaps.reduce((sum, gap) => sum + gap, 0)
        if(time < WINDOW || this.gaps.length < 5)
            return
        const wanted = Math.max(quality.rhythm || quality.period || 1 / 60, 1 / 120), { kind, mean } = judge(this.gaps, wanted, Math.max(wanted, quality.longest))
        this.gaps.length = 0
        // Auto needs even images. A choice by hand only waits for an even moment, however fast that is
        this.isEven = kind === 'even' && mean < wanted * 1.15
        if(goOn(this.state, { delta: time, isSeen, isEven: this.isEven, isFree: quality.isQuiet, isChosen: !quality.isAuto || quality.sharp !== null }))
            this.apply()
    }

    apply()
    {
        const { quality, load, lighting, world, viewport } = this.game, { state } = this
        this.log.push([ Math.round(performance.now()), state.stage ])
        if(state.isGiven)
            this.give()
        if(state.isDone)
            this.isOn = false
        lighting?.follow()
        world?.grass?.setDensity()
        viewport.refresh()
        if(this.isOn)
            return
        // The watches begin with what is there now
        quality.restart()
        load.gaps.length = 0
        load.time = 0
        this.free()
    }

    // This device is at its limit with less: the automatic graphics go on from there, and raise it by themselves when there is room
    give()
    {
        const { quality, load, viewport } = this.game, { width, height } = viewport, full = quality.getFullRatio(width, height), share = getLowRatio(full, this.stage.sharp) / full
        load.level = load.fit(Math.max(load.level, this.stage.detail))
        load.showLevel()
        quality.showScale = Math.max(0.3, quality.showScale * share)
        quality.scale = Math.max(0.45, quality.scale * share)
    }

    // Everything as chosen, at once: another choice, or another place behind its curtain
    finish()
    {
        if(!this.isOn)
            return
        Object.assign(this.state, { stage: STAGES.length - 1, isDone: true, isGiven: false })
        this.apply()
    }

    async free()
    {
        while(this.queue.length)
        {
            this.queue.shift()()
            await new Promise(resolve => setTimeout(resolve, 250))
        }
    }
}
