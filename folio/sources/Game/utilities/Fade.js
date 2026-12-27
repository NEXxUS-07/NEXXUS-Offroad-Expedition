/**
 * Shows and hides a panel by the fade of the panel itself. The buttons inside have movements of their own, which end earlier: they say
 * nothing about the panel. Opened and closed again before anything was seen, or without movements: done at once, never half way
 */
export class Fade
{
    constructor(element, { shown = () => {}, ended })
    {
        this.element = element
        this.shown = shown
        this.ended = ended
        this.turn = 0
    }

    show()
    {
        const turn = ++this.turn
        this.element.classList.add('is-displayed')

        requestAnimationFrame(() =>
        {
            requestAnimationFrame(() =>
            {
                // Closed in the meantime
                if(turn !== this.turn)
                    return
                this.element.classList.add('is-visible')
                this.shown()
                this.wait(turn)
            })
        })
    }

    hide()
    {
        const turn = ++this.turn
        this.element.classList.remove('is-visible')
        this.wait(turn)
    }

    async wait(turn)
    {
        const own = this.element.getAnimations().find(({ transitionProperty }) => transitionProperty === 'opacity')
        // Turned around half way: the next one ends it
        await own?.finished.catch(() => {})
        if(turn === this.turn)
            this.ended()
    }
}
