import { Game } from '../Game.js'

// One movement each, from scripts/cabinsounds.py, and how loud in the cabin
const SOUNDS = {
    press: 0.22, button: 0.4, on: 0.5, off: 0.5, relay: 0.4, release: 0.36, brakeon: 0.6, brakeoff: 0.55,
    lever0: 0.62, lever1: 0.62, lever2: 0.62, stalk0: 0.45, stalk1: 0.45, knob0: 0.5, knob1: 0.5, wiper0: 0.16, wiper1: 0.16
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
        this.items = Object.fromEntries(Object.entries(SOUNDS).map(([ name, volume ]) => [ name, this.game.audio.register({ group: `cabin-${name}`, path: `sounds/cabin/${name}.mp3`, preload: false, volume, antiSpam: 0, onPlay: (item, loud = 1) =>
        {
            item.volume = volume * loud * (cabin.isShown ? 1 : OUTSIDE)
            item.rate = 0.95 + Math.random() * 0.1
        } }) ]))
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
            const isAlone = name === 'lights' && !kit.isChosen || name === 'radio' || name === 'station' || name === 'start' && !now.start && !kit.isCut || name === 'brake' && now.start !== last.start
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
