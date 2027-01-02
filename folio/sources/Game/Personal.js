import { Howler } from 'howler'
import { Events } from './Events.js'

const STORAGE_KEY = 'ride-personal'
const QUERY = '(prefers-reduced-motion: reduce)'
// What there is to choose, the usual one first. Numbers are parts of the whole
export const CHOICES = {
    volume: { name: 'Volume', values: [ [ '100 %', 1 ], [ '75 %', 0.75 ], [ '50 %', 0.5 ], [ '25 %', 0.25 ] ] },
    music: { name: 'Radio volume', values: [ [ '100 %', 1 ], [ '75 %', 0.75 ], [ '50 %', 0.5 ], [ '25 %', 0.25 ] ] },
    engine: { name: 'Engine volume', values: [ [ '100 %', 1 ], [ '75 %', 0.75 ], [ '50 %', 0.5 ], [ '25 %', 0.25 ], [ 'Off', 0 ] ] },
    effects: { name: 'Effects volume', values: [ [ '100 %', 1 ], [ '75 %', 0.75 ], [ '50 %', 0.5 ], [ '25 %', 0.25 ], [ 'Off', 0 ] ] },
    wildlife: { name: 'Animal calls', values: [ [ '100 %', 1 ], [ '75 %', 0.75 ], [ '50 %', 0.5 ], [ '25 %', 0.25 ], [ 'Off', 0 ] ] },
    sudden: { name: 'Sudden cries at night', values: [ [ 'On', true ], [ 'Off', false ] ] },
    calls: { name: 'Animal calls in writing', values: [ [ 'Off', false ], [ 'On', true ] ] },
    look: { name: 'Camera speed', values: [ [ 'Standard', 1 ], [ 'Fast', 1.6 ], [ 'Slow', 0.55 ] ] },
    shake: { name: 'Camera shake', values: [ [ 'Standard', 1 ], [ 'Less', 0.4 ], [ 'Off', 0 ] ] },
    text: { name: 'Text size', values: [ [ 'Standard', 0 ], [ 'Large', 1 ], [ 'Very large', 2 ] ] },
    contrast: { name: 'Contrast of the dashboard', values: [ [ 'Standard', false ], [ 'High', true ] ] },
    buttons: { name: 'Buttons on the screen', values: [ [ 'Standard', 1 ], [ 'Lighter', 0.7 ], [ 'Faint', 0.45 ] ], isTouch: true },
    motion: { name: 'Motion', values: [ [ 'As the device', null ], [ 'Reduced', true ], [ 'Full', false ] ] }
}

export const read = (text) =>
{
    let saved = null
    try { saved = JSON.parse(text) } catch(error) {}
    return Object.fromEntries(Object.entries(CHOICES).map(([ name, { values } ]) => [ name, values[saved?.[name]] ? saved[name] : 0 ]))
}

let out = null

// Where sounds go that are made here instead of loaded: as loud as the other effects
export const getOut = () =>
{
    if(out?.context !== Howler.ctx)
    {
        out = Howler.ctx.createGain()
        out.gain.value = personal.get('effects')
        out.connect(Howler.masterGain)
    }
    return out
}

/**
 * How somebody hears, reads and stands the game: loudness, letters, contrast, the buttons under the thumbs, and how much moves. Nothing of
 * it touches the drive itself
 */
class Personal
{
    constructor()
    {
        this.events = new Events()
        let text = null
        try { text = localStorage.getItem(STORAGE_KEY) } catch(error) {}
        this.choice = read(text)
        this.rules = new Map()
    }

    get(name) { return CHOICES[name].values[this.choice[name]][1] }

    // Less of what moves by itself: the camera, menus, falling petals. What the device says, unless somebody chose
    get isCalm() { return this.get('motion') ?? matchMedia(QUERY).matches }

    set(choice)
    {
        this.choice = { ...this.choice, ...choice }
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.choice)) } catch(error) {}
        this.apply()
        this.events.trigger('change')
    }

    apply()
    {
        const { classList, style, dataset } = document.documentElement
        Howler.volume(this.get('volume'))
        out && (out.gain.value = this.get('effects'))
        dataset.text = this.get('text')
        classList.toggle('has-contrast', this.get('contrast'))
        style.setProperty('--buttons', this.get('buttons'))
        this.applyMotion()
    }

    // The styles ask the device. Those rules are turned on or off here, so that each of them is written once
    applyMotion()
    {
        const wanted = this.get('motion')
        const walk = (list) =>
        {
            for(const rule of list)
            {
                if(rule.media && (this.rules.has(rule) || rule.media.mediaText.includes('prefers-reduced-motion')))
                {
                    const usual = this.rules.get(rule) ?? rule.media.mediaText
                    this.rules.set(rule, usual)
                    const text = wanted === null ? usual : usual.replace(/\(prefers-reduced-motion:\s*(reduce|no-preference)\)/g, (_, kind) => (kind === 'reduce') === wanted ? '(min-width: 0px)' : '(max-width: 0px)')
                    rule.media.mediaText === text || (rule.media.mediaText = text)
                }
                rule.cssRules && walk(rule.cssRules)
            }
        }
        if(wanted === null && !this.rules.size)
            return
        for(const sheet of document.styleSheets)
            try { walk(sheet.cssRules) } catch(error) {}      // A sheet of another site can't be read
    }
}

export const personal = new Personal()
