import { Game } from './Game.js'
import { CARS } from '../data/cars.js'

const AWAY = 420    // Milliseconds until it is gone, see menu43.css

/**
 * The picture of the opening: the truck of the last drive over a rock, made by scripts/poster.py. It is in the page itself, so it is there before
 * the game, while that loads, and behind the main menu. As long as it covers all, nothing of the headquarters is drawn
 */
export class Poster
{
    constructor()
    {
        this.game = Game.getInstance()
        this.element = this.game.domElement.querySelector('.js-poster')
        this.truck = this.element.querySelector('.truck')
        this.isOn = true
    }

    setTruck(car, paint = CARS[car].paint)
    {
        const name = `/world/ui/poster/${car}-${paint}`, src = `${name}.webp?cb=1`
        if(this.truck.getAttribute('src') === src)
            return
        this.truck.srcset = `${name}-small.webp?cb=1 900w, ${src} 1760w`
        this.truck.src = src
    }

    show()
    {
        clearTimeout(this.timer)
        this.isOn = true
        this.element.classList.remove('is-loading', 'is-leaving')
        this.element.classList.add('is-visible')
        this.element.setAttribute('aria-hidden', false)
        this.game.worlds.isCovered = true
    }

    hide(isQuick = false)
    {
        if(!this.isOn)
            return
        this.isOn = false
        if(this.game.worlds)
            this.game.worlds.isCovered = this.game.isPanelOpen
        this.element.classList.add('is-leaving')
        this.element.setAttribute('aria-hidden', true)
        this.timer = setTimeout(() => { this.element.classList.remove('is-visible', 'is-loading', 'is-leaving') }, isQuick ? 0 : AWAY)
    }
}
