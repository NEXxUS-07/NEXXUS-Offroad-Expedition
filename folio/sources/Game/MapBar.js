import { Game } from './Game.js'
import { bend } from './utilities/bend.js'

// Clockwise. The seat and the axles of a car stand where the garage and the photo are without one
const ORDER = [ '.garage-button', '.seat-button', '.photo-button', '.axles-button', '.js-camera-toggle', '.drone', '.plane-button', '.fps' ]

/**
 * The buttons around the round map, evenly, whichever there are. Which: the style sheet says it. Measured only when one of them can have come
 * or gone or the screen is another, never while driving
 */
export class MapBar
{
    constructor(element)
    {
        this.element = element
        this.disc = element.querySelector('.disc')
        this.path = element.querySelector('.js-minimap-bar path')
        this.buttons = ORDER.map(name => element.querySelector(name))
        this.key = ''

        const { domElement, viewport } = Game.getInstance(), watch = new MutationObserver(() => { this.ask() })
        watch.observe(document.documentElement, { attributeFilter: [ 'class' ] })
        for(const button of this.buttons)
            watch.observe(button, { attributeFilter: [ 'hidden' ] })
        // A race takes places of it
        for(const one of domElement.querySelectorAll('.arena .panel'))
            watch.observe(one, { attributeFilter: [ 'class' ] })
        viewport.events.on('change', () => { this.ask() }, 2)
        this.ask()
    }

    ask()
    {
        this.asked ||= requestAnimationFrame(() => { this.asked = 0; this.set() })
    }

    set()
    {
        const size = this.disc.offsetWidth
        if(!size)
            return
        const style = getComputedStyle(this.element), get = (name) => parseFloat(style.getPropertyValue(name)), shown = this.buttons.filter(button => getComputedStyle(button).display !== 'none')
        const how = { size, button: get('--most'), from: get('--from'), pitch: get('--pitch'), gap: get('--gap'), span: get('--span'), count: shown.length }
        const key = JSON.stringify(how) + shown.map(button => this.buttons.indexOf(button))
        if(key === this.key)
            return
        this.key = key
        const { button, places, path } = bend(how)
        this.element.style.setProperty('--button', `${button.toFixed(2)}px`)
        shown.forEach((one, i) =>
        {
            const [ x, y, angle ] = places[i]
            one.style.left = `${(x - button / 2).toFixed(2)}px`
            one.style.top = `${(y - button / 2).toFixed(2)}px`
            one.style.setProperty('--turn', `${(- angle * 180 / Math.PI).toFixed(1)}deg`)
        })
        this.path.setAttribute('d', path)
    }
}
