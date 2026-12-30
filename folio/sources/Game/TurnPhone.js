import { Game } from './Game.js'

/**
 * The game fills the screen, on laptops and phones. Browsers only allow that after a click, a key, a touch or a real turn of
 * the phone, so the first one of them does it, once: whoever leaves the full screen comes back with the button only.
 * iPhones don't allow it at all, except for a page saved on the home screen.
 *
 * Phones and tablets are played sideways, everywhere. Upright there is a screen over all of it that says so, and the game waits as
 * it does for a page in the background: no image, no physics, no clock. With friends it goes on, without a hand on the controls.
 */
export class TurnPhone
{
    constructor()
    {
        this.game = Game.getInstance()
        // Whatever is held in the hands. A laptop with a touch screen is not
        this.isPhone = this.game.quality.isMobile || matchMedia('(hover: none) and (pointer: coarse)').matches
        this.root = document.documentElement
        this.element = document.querySelector('.js-turn')
        this.trigger = this.game.domElement.querySelector('.js-screen-trigger')
        this.isApp = !!navigator.standalone || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches
        this.canFill = !this.isApp && !!(this.root.requestFullscreen || this.root.webkitRequestFullscreen) && (document.fullscreenEnabled ?? document.webkitFullscreenEnabled ?? true)
        this.portrait = matchMedia('(orientation: portrait)')
        this.isWanted = this.canFill
        this.isUpright = false
        this.isWaiting = false      // After a turn: until the gas was let go once

        if(this.isPhone)
            this.setTurn()
        if(this.canFill)
            this.setFill()
    }

    get isFull()
    {
        return !!(document.fullscreenElement || document.webkitFullscreenElement)
    }

    // The game stands still. Not while it is still loading, and never for the others in a room
    get isHeld()
    {
        const { reveal, warmup, party } = this.game
        return this.isUpright && reveal?.step >= 2 && !!warmup?.isReady && !party?.isOn
    }

    // Nobody drives upright, and what was still pressed after the turn counts only once it was let go
    keeps(isPressed)
    {
        if(!this.isUpright && this.isWaiting)
            this.isWaiting = isPressed
        return this.isUpright || this.isWaiting
    }

    setTurn()
    {
        this.root.classList.add('is-phone')
        this.canFill || this.isApp || (this.element.querySelector('.js-turn-tip').hidden = false)
        const turned = () =>
        {
            this.follow()
            // A turn of the phone counts as a permission only inside this event
            if(!this.isUpright && this.isWanted && !this.isFull)
                this.fill()
        }
        screen.orientation?.addEventListener?.('change', turned)
        this.portrait.addEventListener ? this.portrait.addEventListener('change', turned) : this.portrait.addListener(turned)
        addEventListener('resize', () => { this.follow() })
        // Back from another page, still upright: it stays silent
        addEventListener('focus', () => { setTimeout(() => { this.isHeld && dispatchEvent(new Event('blur')) }) })
        // A key says again and again that it is down: after a turn only a new press counts, and upright none
        addEventListener('keydown', (event) => { this.isUpright || this.isRepeating && event.repeat ? event.stopImmediatePropagation() : this.isRepeating = false }, true)
        // Two fingers belong to the camera of the game, not to the page
        document.addEventListener('gesturestart', (event) => { event.preventDefault() })
        // Saved on the home screen it is full already: only locked
        this.isApp && addEventListener('pointerup', () => { this.lock() }, { capture: true, once: true })
        this.follow()
    }

    follow()
    {
        const isUpright = this.portrait.matches
        if(isUpright === this.isUpright)
            return
        this.isUpright = isUpright
        this.root.classList.toggle('is-upright', isUpright)
        this.game.domElement.inert = isUpright
        if(isUpright)
        {
            document.activeElement?.blur?.()
            // As if another window came: all hands off, and quiet
            dispatchEvent(new Event('blur'))
            this.game.party?.isOn && dispatchEvent(new Event('focus'))
        }
        else
        {
            this.isWaiting = this.isRepeating = true
            document.hidden || dispatchEvent(new Event('focus'))
            // Some browsers say the new size late: ask again when it is there
            requestAnimationFrame(() => { dispatchEvent(new Event('resize')) })
        }
    }

    async fill()
    {
        try
        {
            if(!this.isFull)
                await (this.root.requestFullscreen?.({ navigationUI: 'hide' }) ?? this.root.webkitRequestFullscreen())
            this.isWanted = false
        }
        catch(error) { return }     // Not allowed now: the next touch tries again

        if(this.isPhone)
            return this.lock()
        // Escape closes panels in the game. Held down it still leaves the full screen
        navigator.keyboard?.lock?.([ 'Escape' ]).catch((error) => { console.info('Escape leaves the full screen here', error.name) })
    }

    // Both ways sideways. Where the browser can't the phone is turned by hand
    async lock()
    {
        try { await screen.orientation.lock('landscape') } catch(error) {}
    }

    // A game begins, out of a tap
    play()
    {
        return this.isWanted && !this.isFull ? this.fill() : null
    }

    leave()
    {
        this.isWanted = false
        if(this.isFull)
            (document.exitFullscreen ?? document.webkitExitFullscreen).call(document)
    }

    setFill()
    {
        const first = ({ target, key }) =>
        {
            // Links open another page, and the button does it itself
            if(!this.isWanted || this.isFull || key === 'Escape' || target?.closest?.('a[href], .js-screen-trigger'))
                return
            this.fill()
        }
        addEventListener('pointerup', first, true)
        addEventListener('keydown', first, true)

        const changed = () =>
        {
            this.trigger.classList.toggle('is-active', this.isFull)
            this.trigger.setAttribute('aria-pressed', this.isFull)
            // Out again, whoever did it: from here on only the button
            this.isWanted = false
        }
        document.addEventListener('fullscreenchange', changed)
        document.addEventListener('webkitfullscreenchange', changed)

        this.trigger.classList.add('is-usable')
        this.trigger.addEventListener('click', () => { this.isFull ? this.leave() : this.fill() })
    }
}
