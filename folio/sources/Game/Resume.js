import { Game } from './Game.js'
import { CARS } from '../data/cars.js'
import { MAPS, MODES } from '../data/offroad.js'
import { readDrive } from '../data/resume.js'

const KEY = 'ride-resume', FRESH = 60000
const LATER = 'ride-checkpoint', TAKEN = 'ride-checkpoint-taken', DAY = 24 * 3600 * 1000

/**
 * When the graphics give up the page is opened again, see Rescue.js. A drive alone goes on at the same place then. Whoever closes the page in
 * the middle of one is asked the next time, and goes on from the last checkpoint: exactly the car it was, nothing mended and nothing filled.
 * With friends the way back is asked by Party.js
 */
export class Resume
{
    constructor()
    {
        this.game = Game.getInstance()
        let last = null
        try { last = JSON.parse(sessionStorage.getItem(KEY)); sessionStorage.removeItem(KEY) } catch(error) {}
        const drive = last && Math.abs(Date.now() - last.date) < FRESH && Resume.read(last.drive)
        addEventListener('pagehide', () => { this.keepLater() })
        document.addEventListener('visibilitychange', () => { document.hidden && this.keepLater() })
        if(!drive)
            return
        this.isBack = true
        const { ticker } = this.game
        const tick = () =>
        {
            const { reveal, worlds, world } = this.game
            if(reveal?.step !== 2 || !worlds?.canMove || !world.trail)
                return
            ticker.events.off('tick', tick)
            world.trail.run || this.start(drive)
        }
        ticker.events.on('tick', tick, 14)
    }

    static read(drive) { return readDrive(drive, { maps: MAPS, cars: CARS, modes: MODES }) }

    static pack(trail, at)
    {
        const { map, stage, mode, isNight, isPractice, seed, time } = trail.run, { car } = trail.records.choice
        return { map, stage, mode, isNight, isPractice, seed, car, time: Math.round(time), fuel: Math.round(trail.fuel * 1000) / 1000, at, was: trail.getStore() }
    }

    // Just before the page is opened again
    static keep()
    {
        const game = Game.getInstance(), { trail } = game.world ?? {}, run = trail?.run
        if(!run || run.isTogether || run.drill)
            return
        const drive = Resume.pack(trail, run.state === 'running' ? Math.round(Math.max(run.keep, trail.metres)) : null)
        // It has not begun: a start like any other
        if(drive.at === null)
            Object.assign(drive, { fuel: 1, was: null })
        try { sessionStorage.setItem(KEY, JSON.stringify({ date: Date.now(), drive })) } catch(error) { game.core?.errors.add('resume', error) }
        trail.travel.show({ map: run.map, stage: run.stage, car: drive.car })
    }

    // At every checkpoint, when the page goes and when the driver leaves: only a drive that has a checkpoint behind it can be taken up again. An attempt at Extreme is one attempt
    keepLater()
    {
        const { world, quality, core } = this.game, { trail } = world ?? {}, run = trail?.run
        if(quality.isTest || !run || run.isTogether || run.drill || run.mode === 'extreme' || run.state !== 'running' || !run.saved.length)
            return
        try
        {
            localStorage.setItem(LATER, JSON.stringify({ date: Date.now(), drive: Resume.pack(trail, Math.round(run.keep)) }))
            localStorage.removeItem(TAKEN)
        }
        catch(error) { core.errors.add('resume', error) }
    }

    // What is offered after the landing, or nothing
    getSaved()
    {
        // One that was taken up is only still there when the page died before the next checkpoint
        for(const key of [ LATER, TAKEN ])
            try
            {
                const saved = JSON.parse(localStorage.getItem(key)), age = Date.now() - saved.date
                const drive = age >= 0 && age < DAY && Resume.read(saved.drive)
                if(drive && Number.isFinite(drive.at))
                    return drive
            }
            catch(error) {}
        return null
    }

    // It is taken up once: nobody gets the same checkpoint twice
    start(drive)
    {
        const isOn = this.game.world.trail.start(drive)
        if(isOn)
        {
            let saved = null
            try { saved = localStorage.getItem(LATER) } catch(error) {}
            this.forget()
            if(saved)
                try { localStorage.setItem(TAKEN, saved) } catch(error) {}
        }
        return isOn
    }

    // At the end of a drive there is nothing to go on with. One of another drive stays
    end({ map, stage, seed })
    {
        const saved = this.getSaved()
        saved && saved.map === map && saved.stage === stage && saved.seed === seed && this.forget()
    }

    forget()
    {
        for(const key of [ LATER, TAKEN ])
            try { localStorage.removeItem(key) } catch(error) {}
    }
}
