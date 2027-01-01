import { Events } from './Events.js'
import { Game } from './Game.js'

export class Viewport
{
    constructor(domElement)
    {
        this.domElement = domElement

        this.events = new Events()
        
        this.measure()
        this.setResize()
    }

    measure()
    {
        const bounding = this.domElement.getBoundingClientRect()
        // Between two sides of a phone there can be a moment without any
        if(this.width && !(bounding.width && bounding.height))
            return false

        this.width = bounding.width
        this.height = bounding.height
        this.ratio = this.width / this.height

        this.pixelRatioPure = window.devicePixelRatio

        this.pixelRatio = Game.getInstance().quality.getPixelRatio(this.width, this.height)
        return true
    }

    // Same size, other sharpness
    refresh()
    {
        const pixelRatio = this.pixelRatio
        this.measure()
        if(Math.abs(pixelRatio - this.pixelRatio) > 0.01)
            this.events.trigger('change')
    }

    setResize()
    {
        const throttleDuration = 400
        let throttleTimeout = null
        let settled = { width: this.width, height: this.height }
        const update = () =>
        {
            if(!this.measure())
                return
            this.events.trigger('change')

            if(throttleTimeout)
            {
                clearTimeout(throttleTimeout)
            }

            throttleTimeout = setTimeout(() =>
            {
                throttleTimeout = null
                // The last word: some phones say the size before they have it
                const { width, height } = this
                if(this.measure() && (width !== this.width || height !== this.height))
                    this.events.trigger('change')

                // Phone address bars come and go: the world doesn't need to be rebuilt for that
                if(this.width === settled.width && Math.abs(this.height - settled.height) < settled.height * 0.2)
                    return
                settled = { width: this.width, height: this.height }
                this.events.trigger('throttleChange')
            }, throttleDuration)
        }
        addEventListener('resize', update)
        // Bars of the browser, a folded screen, another window beside it: some tell only the page itself, or only this one
        const changed = () =>
        {
            const { width, height } = this.domElement.getBoundingClientRect()
            width && height && (Math.abs(width - this.width) >= 1 || Math.abs(height - this.height) >= 1) && update()
        }
        window.visualViewport?.addEventListener('resize', changed)
        window.ResizeObserver && new ResizeObserver(changed).observe(this.domElement)
        // Turned upside down it is as wide as before, and no resize tells that the camera of the phone is on the other side now
        const turned = () => { requestAnimationFrame(update) }
        screen.orientation?.addEventListener ? screen.orientation.addEventListener('change', turned) : addEventListener('orientationchange', turned)
    }
}