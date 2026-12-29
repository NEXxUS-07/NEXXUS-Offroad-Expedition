import { Creaks } from '../../data/cabin.js'
import { Game } from '../Game.js'

// One movement each, from scripts/cabinsounds.py, and how loud in the cabin
const SOUNDS = {
    press: 0.22, button: 0.4, on: 0.5, off: 0.5, relay: 0.4, release: 0.36, brakeon: 0.6, brakeoff: 0.55,
    lever0: 0.62, lever1: 0.62, lever2: 0.62, stalk0: 0.45, stalk1: 0.45, knob0: 0.5, knob1: 0.5, wiper0: 0.16, wiper1: 0.16,
    creak0: 0.3, creak1: 0.3, creak2: 0.3, rattle0: 0.24, rattle1: 0.24
}
const OUTSIDE = 0.55        // Of it, with the camera behind the car

/**
 * The switches, buttons, levers and the gear lever as they really sound, on the phone and on the laptop. They follow what the car does, so
 * the hand, the mouse, a key and the dashboard all make the same sound, in the image in which it happens. The soft click of the menus is
 * for the menus
 */
export class CabinSounds
{
    constructor(cabin)
    {
        this.game = Game.getInstance()
        this.cabin = cabin
        this.last = null
        this.side = 0
        this.creaks = new Creaks()
        this.items = Object.fromEntries(Object.entries(SOUNDS).map(([ name, volume ]) => [ name, this.game.audio.register({ group: `cabin-${name}`, path: `sounds/cabin/${name}.mp3`, preload: false, volume, antiSpam: 0, onPlay: (item, loud = 1) =>
        {
            item.volume = volume * loud * (this.heft ?? 1) * (cabin.isShown ? 1 : OUTSIDE)
            item.rate = 0.95 + Math.random() * 0.1
        } }) ]))
        // Through the open window, and the small motor of it. Loops: silent and stopped unless they are needed
        this.loops = Object.fromEntries([ [ 'breeze', 'sounds/wild/wind.mp3' ], [ 'motor', 'sounds/road/winch.mp3' ] ].map(([ name, path ]) => [ name, this.game.audio.register({ group: `cabin-${name}`, path, preload: false, loop: true, volume: 0 }) ]))
    }

    air({ open, isMoving }, speed, isShown = true)
    {
        const wanted = { breeze: isShown ? open * Math.min(0.5, 0.04 + speed * 0.035) : 0, motor: isShown && isMoving ? 0.07 : 0 }
        this.loops.motor.rate = 1.8
        for(const name in this.loops)
        {
            const item = this.loops[name], goal = wanted[name]
            if(!goal && !item.playing)
                continue
            item.volume += (goal - item.volume) * (isShown ? 0.12 : 1)
            if(goal && !item.playing)
                item.play()
            else if(!goal && item.volume < 0.004 && item.howl.state() === 'loaded')
            {
                item.volume = 0
                item.playing = false
                item.howl.stop()
            }
        }
    }

    // The body itself, only from inside. One of them at a time, and how loud by how much it moved
    work(delta)
    {
        const { car, xzSpeed } = this.game.physicalVehicle, found = car.isBuilt && this.creaks.update(delta, car.items.map(({ length }) => length), xzSpeed)
        if(!found)
            return
        this.heft = found.loud
        this.play(...found.name === 'creak' ? [ 'creak0', 'creak1', 'creak2' ] : [ 'rattle0', 'rattle1' ])
        this.heft = 1
    }

    // In memory before the first of them is touched: 60 KB
    load()
    {
        if(this.isReady || !this.game.audio.initiated)
            return
        this.isReady = true
        for(const item of Object.values(this.items))
            if(!item.loaded)
            {
                item.loaded = true
                item.howl.load()
            }
    }

    play(...names)
    {
        // Never the same recording twice in a row
        const others = names.length > 1 ? names.filter(name => name !== this.before) : names
        this.before = others[Math.floor(Math.random() * others.length)]
        this.items[this.before].play()
    }

    // A finger comes down on one: it gives a little, and snaps when it goes
    press(act)
    {
        act !== 'gear' && act !== 'horn' && this.play('press')
    }

    // It went, whatever the car makes of it: a winch that is too hot has a switch all the same
    release(act)
    {
        this.released = act
    }

    change(name, value, before)
    {
        this.told = name
        if(name === 'gear')
        {
            this.play('lever0', 'lever1', 'lever2')
            this.game.haptics?.play('road', 1)
        }
        else if(name === 'brake')
            this.play(value ? 'brakeon' : 'brakeoff')
        else if(name === 'start')
            this.play('button')
        else if(name === 'wipers')
            this.play('stalk0', 'stalk1')
        else if(name === 'window')
            this.play('press')
        else if(name === 'knob')
            this.play('knob0', 'knob1')
        else if(name !== 'horn')
        {
            this.play(value ? 'on' : 'off')
            // Under the floor something heavy lets the current through
            if([ 'winch', 'lock' ].includes(name) && !value !== !before)
                this.play(value ? 'relay' : 'release')
        }
    }

    update(now)
    {
        this.load()
        const { last, released, cabin: { kit, trail } } = this, isSame = this.run === trail.run
        this.last = now
        this.run = trail.run
        this.released = null
        // Put down somewhere else, everything stands as it should
        if(!last || !isSame)
            return
        let isChanged = false
        for(const name in now)
        {
            // By itself: the lamps in the dusk, a radio that looks for a station that answers, an engine that dies, the brake of a car that starts
            const isAlone = name === 'lights' && !kit.isChosen || name === 'fog' && (now.lights !== 1 || last.lights !== 1) || name === 'radio' || name === 'station' || name === 'start' && !now.start && !kit.isCut || name === 'brake' && now.start !== last.start
            if(now[name] !== last[name] && !isAlone)
            {
                this.change(name, now[name], last[name])
                isChanged ||= name !== 'horn'
            }
        }
        if(released && !isChanged)
            this.play('on', 'off')
        // The real one instead of the click of the menus
        ;(released || isChanged) && this.game.audio.groups.get('click')?.items[0].howl.stop()
    }

    // Each time the blades turn round
    wipe(phase)
    {
        const side = phase > 0 ? phase < 0.5 ? 1 : 2 : 0
        if(side && side !== this.side)
            this.play(`wiper${side - 1}`)
        this.side = side
    }
}
