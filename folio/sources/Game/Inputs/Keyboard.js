import { Events } from '../Events.js'

export default class Keyboard
{
    constructor()
    {
        this.events = new Events()

        this.held = new Map()           // Code of the key → what it wrote when it went down
        this.ignored = new Set()        // Held since before something ended: they count again when they are pressed again

        // Trigger up when tab visibility changes to visible
        window.addEventListener('blur', () => { this.releaseAll() })
        // A phone puts the page away without that: whoever holds something lets go too
        document.addEventListener('visibilitychange', () => { document.hidden && dispatchEvent(new Event('blur')) })

        // Key down event
        addEventListener('keydown', (_event) =>
        {
            // On input, but not Escape key
            if(document.activeElement?.matches('input, textarea, [contenteditable]') && _event.code !== 'Escape')
                return
                
            if(_event.repeat && this.ignored.has(_event.code))
                return
            this.ignored.delete(_event.code)

            this.held.set(_event.code, _event.key)
            this.events.trigger('down', [ _event.code, _event.key ])
        })

        // Key up event. Before anybody else: a panel that opened meanwhile keeps its keys, but not a key that was held before
        addEventListener('keyup', (_event) =>
        {
            // With Shift or Caps Lock pressed meanwhile it writes another letter now: the one it went down with is let go
            const key = this.held.get(_event.code) ?? _event.key
            this.held.delete(_event.code)
            this.ignored.delete(_event.code)
            this.events.trigger('up', [ _event.code, key ])

            // While Command is down a Mac doesn't say when the other keys come up
            if(_event.key === 'Meta')
                this.releaseAll()
        }, { capture: true })
    }

    releaseAll()
    {
        const held = [ ...this.held ]
        this.held.clear()
        for(const [ code, key ] of held)
            this.events.trigger('up', [ code, key ])
    }

    ignoreHeld()
    {
        this.ignored = new Set(this.held.keys())
    }
}
