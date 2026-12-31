import { uniform } from './utilities/uniform.js'
import { Events } from './Events.js'
import { Game } from './Game.js'
import { Steps } from './Steps.js'
import gsap from 'gsap'
import { UNIT } from '../data/clock.js'

export class Ticker
{
    constructor()
    {
        this.game = Game.getInstance()

        this.elapsed = 0
        this.last = 0               // Clock of the browser
        this.owed = 0               // Time kept back to even out the images
        this.isHeld = false         // A phone upright: nothing goes on
        this.isFrozen = false       // Photos: only the camera and the drawing go on
        this.delta = 1 / 60
        this.maxDelta = 1 / 30
        this.real = 1 / 60          // As on the wall, for what is only shown: a flight or a countdown. Never for the physics
        this.scale = 2
        this.deltaScaled = this.delta * this.scale
        this.elapsedScaled = 0
        this.waits = []
        this.lastDeltas = []

        this.elapsedUniform = uniform(this.elapsed)
        this.deltaUniform = uniform(this.delta)
        this.elapsedScaledUniform = uniform(this.elapsedScaled)
        this.deltaScaledUniform = uniform(this.deltaScaled)

        this.events = new Events()
        this.steps = new Steps(this)
        this.steps.owner = 'Physics steps'
    }

    // Seconds of the physics in this step. Only a car can have a clock of its own, see data/clock.js
    get deltaPhysics()
    {
        return this.game.physicalVehicle?.isTruck ? this.deltaScaled * UNIT : this.deltaScaled
    }

    update(elapsed)
    {
        const elapsedSeconds = elapsed / 1000
        const real = Math.max(0, elapsedSeconds - this.last)
        this.last = elapsedSeconds
        if(this.hold())
            return
        this.game.core.monitor.begin()
        // Up to a second: with less, a device that needs longer for an image waited minutes for its start. A tab that was away skips no more than that
        this.real = Math.min(real, 1)
        this.delta = this.getEven(Math.min(real, this.maxDelta))
        if(this.isFrozen)
        {
            this.updateFrozen()
            return
        }
        this.elapsed += real
        this.deltaScaled = this.delta * this.scale
        this.elapsedScaled += this.deltaScaled

        // Of the last thirty. By thirty-one it was three percent short, and even images made an uneven clock
        this.lastDeltas.unshift(this.delta)
        if(this.lastDeltas.length > 30)
            this.lastDeltas.length = 30
        this.deltaAverage = this.lastDeltas.reduce((total, value) => total + value) / this.lastDeltas.length

        this.elapsedUniform.value = this.elapsed
        this.deltaUniform.value = this.delta
        this.elapsedScaledUniform.value = this.elapsedScaled
        this.deltaScaledUniform.value = this.deltaScaled

        try
        {
            this.updateWaits()
            // The physics has its own pace, between the callbacks before 3 and the others
            const { tick } = this.events.callbacks, { core } = this.game, { monitor } = core
            let isStepped = false
            for(const order in tick)
            {
                if(!isStepped && order >= 3)
                {
                    isStepped = true
                    const start = monitor.isTiming ? performance.now() : 0
                    try
                    {
                        this.steps.run()
                        start && monitor.time(this.steps, 3, start)
                    }
                    catch(error)
                    {
                        core.guard.failStep(this.steps, error)
                    }
                }
                const list = tick[order]
                for(let i = 0; i < list.length; i++)
                {
                    const callback = list[i], start = monitor.isTiming ? performance.now() : 0
                    try
                    {
                        callback()
                        start && monitor.time(callback, order, start)
                    }
                    catch(error)
                    {
                        if(core.guard.fail(callback, error))
                            list.splice(i--, 1)
                    }
                }
            }
        }
        // The next image is measured from here, whatever happened in this one
        finally
        {
            this.game.core.monitor.end()
        }
    }

    // The time that goes by meanwhile is nobody's: the first image afterwards follows the last one before
    hold()
    {
        const isHeld = !!this.game.turnPhone?.isHeld
        if(isHeld !== this.isHeld)
        {
            this.isHeld = isHeld
            this.owed = 0
            // Begun upright there was no sound yet when the phone was turned
            isHeld && globalThis.dispatchEvent?.(new Event('blur'))
            // A photo keeps them still for itself
            this.isFrozen || (isHeld ? gsap.globalTimeline.pause() : gsap.globalTimeline.resume())
        }
        return isHeld
    }

    // The clock trembles a little from image to image, which shows as small jerks. Even steps hide it, without losing time
    getEven(delta)
    {
        const average = this.deltaAverage ?? delta
        if(Math.abs(delta - average) > average * 0.45)
        {
            // Never zero, speeds are divided by it
            const all = Math.max(0.001, delta + this.owed)
            this.owed = 0
            return Math.min(all, this.maxDelta)
        }
        this.owed += delta
        const even = Math.max(0.001, average + (this.owed - average) * 0.12)
        this.owed -= even
        return even
    }

    updateFrozen()
    {
        this.updateWaits()
        const callbacks = this.events.callbacks.tick
        for(const order of [ 0, 7, 14, 20, 996, 998, 999 ])
        {
            for(const callback of callbacks[order] ?? [])
                try { callback() } catch(error) { this.game.core.guard.fail(callback, error) }
            if(order === 7)
                Game.getInstance().studio?.follow()
        }
    }

    updateWaits()
    {
        for(let i = 0; i < this.waits.length; i++)
        {
            const wait = this.waits[i]
            wait[0]--

            if(wait[0] === 0)
            {
                // Out of the list first: one that fails is not asked again, and the others still come
                this.waits.splice(i, 1)
                i--
                try { wait[1]() } catch(error) { this.game.core.errors.add('wait', error) }
            }
        }
    }

    wait(frames, callback)
    {
        this.waits.push([ frames, callback ])
    }
}