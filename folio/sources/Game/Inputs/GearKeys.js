import { Game } from '../Game.js'
import { Events } from '../Events.js'
import { DEFAULTS, getKeyName, ORDER, readKeys, setKey } from '../../data/screen.js'

const STORAGE_KEY = 'cabin-keys'
// The numbers do nothing in a car, they are only for the bike
const FREE = Object.values(DEFAULTS)

/**
 * Six keys for the six places of the lever, only for who sits in the car. They are chosen in the options and stay in this browser
 */
export class GearKeys
{
    static get()
    {
        const game = Game.getInstance()
        return game.gearKeys ??= new GearKeys(game)
    }

    constructor(game)
    {
        this.game = game
        this.events = new Events()
        this.wanted = null          // The gear that waits for its new key: { gear, done }
        let saved = null
        try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) } catch(error) { game.core?.errors?.add('keys', error.message) }
        this.keys = readKeys(saved)
        addEventListener('keydown', (event) => { this.wanted ? this.learn(event) : this.press(event) }, true)
        addEventListener('blur', () => { this.stop() })
    }

    // What the rest of the game listens to
    get taken()
    {
        return [ ...this.game.inputs.actions.values() ].flatMap(({ keys }) => keys).filter(key => key.startsWith('Keyboard.')).map(key => key.slice(9)).filter(code => !FREE.includes(code))
    }

    getName(gear)
    {
        return getKeyName(this.keys[gear])
    }

    get isActive()
    {
        const { kit } = this.game.world?.trail ?? {}
        return !!kit?.cabin.pad.canUse
    }

    press(event)
    {
        if(event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.isComposing)
            return
        const gear = ORDER.find(name => this.keys[name] === event.code)
        if(!gear || event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]') || !this.isActive)
            return
        event.preventDefault()
        event.stopImmediatePropagation()
        this.game.world.trail.setGear(gear, true)
    }

    // The next key is for this gear. "done" gets why not, or nothing
    ask(gear, done)
    {
        this.stop()
        this.wanted = { gear, done }
    }

    stop()
    {
        const { wanted } = this
        this.wanted = null
        wanted?.done(null)
    }

    learn(event)
    {
        event.preventDefault()
        event.stopImmediatePropagation()
        if(event.repeat)
            return
        const { gear, done } = this.wanted
        this.wanted = null
        if(event.code === 'Escape')
            return done(null)
        const { keys, why } = setKey(this.keys, gear, event.code, this.taken)
        keys && this.save(keys)
        done(why ?? null)
    }

    save(keys)
    {
        this.keys = keys
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(keys)) } catch(error) { this.game.core?.errors?.add('keys', error.message) }
        this.events.trigger('change')
    }

    reset()
    {
        this.save({ ...DEFAULTS })
    }
}
