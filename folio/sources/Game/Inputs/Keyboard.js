import { Events } from '../Events.js'

export default class Keyboard
{
    constructor()
    {
        this.events = new Events()

        this.pressed = []
        this.ignored = new Set()        // Held since before something ended: they count again when they are pressed again

        // Trigger up when tab visibility changes to visible
        window.addEventListener('blur', () =>
        {
            for(const key of this.pressed)
                this.events.trigger('up', [ key ])

            this.pressed = []
        })
        // A phone puts the page away without that: whoever holds something lets go too
        document.addEventListener('visibilitychange', () => { document.hidden && dispatchEvent(new Event('blur')) })

        // Key down event
        addEventListener('keydown', (_event) =>
        {
            // On input, but not Escape key
            if(document.activeElement.matches('input, textarea, [contenteditable]') && _event.code !== 'Escape')
                return
                
            if(_event.repeat && this.ignored.has(_event.code))
                return
            this.ignored.delete(_event.code)

            this.pressed.push(_event.code, _event.key)
            this.events.trigger('down', [ _event.code, _event.key ])
        })

        // Key up event. Before anybody else: a panel that opened meanwhile keeps its keys, but not a key that was held before
        addEventListener('keyup', (_event) =>
        {
            // Code
            const indexCode = this.pressed.indexOf(_event.code)

            if(indexCode !== -1)
                this.pressed.splice(indexCode, 1)

            // Key
            const indexKey = this.pressed.indexOf(_event.key)

            if(indexKey !== -1)
                this.pressed.splice(indexKey, 1)

            this.ignored.delete(_event.code)
            this.events.trigger('up', [ _event.code, _event.key ])
        }, { capture: true })
    }

    ignoreHeld()
    {
        this.ignored = new Set(this.pressed)
    }
}