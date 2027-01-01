import { personal } from './Personal.js'
const LEAST = 92, GAP = 8, MOST = 3                 // Pixels a card needs, between two, and cards beside each other
const RESTS = 6                                     // Seconds after the last touch in which the banner stays

// Where the pages begin, by the number of the first card. The last one is full too: it begins earlier
export const getPages = (count, slots) => Array.from({ length: Math.ceil(count / slots) }, (_, i) => Math.min(i * slots, Math.max(0, count - slots)))
export const getSlots = (width) => Math.max(2, Math.min(MOST, Math.floor((width + GAP) / (LEAST + GAP))))

/**
 * "Pick a game", the banner after the landing: one card is chosen, the button plays it. The pages are those of the browser (scroll snap):
 * nothing runs while nobody touches it. When it comes and goes is in Climate.js
 */
export class GamePicker
{
    constructor(element, { close, play })
    {
        this.element = element
        const find = (name) => element.querySelector(`[data-picker="${name}"]`)
        this.strip = find('strip')
        this.dots = find('dots')
        this.word = find('word')
        this.arrows = [ find('before'), find('after') ]
        this.cards = [ ...this.strip.querySelectorAll('[data-pick]') ]
        this.slots = 0
        this.touched = - Infinity

        this.select(this.cards[0])
        this.strip.addEventListener('click', ({ target }) => { const card = target.closest('[data-pick]'); card && this.select(card) })
        this.strip.addEventListener('focusin', ({ target }) => { target.matches('[data-pick]') && this.reveal(target) })
        this.strip.addEventListener('scroll', () => { this.touch(); this.frame ??= requestAnimationFrame(() => { this.frame = null; this.follow() }) }, { passive: true })
        this.arrows.forEach((arrow, i) => arrow.addEventListener('click', () => { this.turn(this.page + (i ? 1 : - 1)) }))
        find('play').addEventListener('click', () => { play(this.chosen.dataset.pick) })
        element.addEventListener('pointerdown', () => { this.touch() })
        element.addEventListener('keydown', (event) => { this.press(event) })
        // Also when nothing in it has the focus, and before the game gets it
        addEventListener('keydown', (event) =>
        {
            if(event.key !== 'Escape' || !element.classList.contains('is-visible'))
                return
            event.preventDefault()
            event.stopImmediatePropagation()
            close()
        }, true)
        new ResizeObserver(() => { this.fit() }).observe(this.strip)
    }

    get isUsed()
    {
        return performance.now() - this.touched < RESTS * 1000 || this.element.matches(':hover, :focus-within')
    }

    touch() { this.touched = performance.now() }

    // Keys in here don't drive
    press(event)
    {
        const { key } = event
        if(event.ctrlKey || event.metaKey || event.altKey || key === 'Escape')
            return
        event.stopPropagation()
        this.touch()
        const card = event.target.closest('[data-pick]'), at = this.cards.indexOf(card)
        const next = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: this.cards.length - 1 }[key]
        if(!card || next === undefined)
            return
        event.preventDefault()
        const to = this.cards[Math.max(0, Math.min(this.cards.length - 1, next))]
        this.select(to)
        to.focus({ preventScroll: true })
        this.reveal(to)
    }

    select(card)
    {
        this.chosen = card
        for(const item of this.cards)
        {
            item.setAttribute('aria-checked', item === card)
            item.tabIndex = item === card ? 0 : - 1
        }
        this.word.textContent = `Play ${card.textContent.trim()}`
    }

    // As many whole cards as there is room for
    fit()
    {
        const { clientWidth: width } = this.strip
        if(!width)
            return
        const slots = getSlots(width)
        if(slots !== this.slots)
        {
            this.slots = slots
            this.strip.style.setProperty('--slots', slots)
            this.pages = getPages(this.cards.length, slots)
            this.cards.forEach((card, i) => { card.classList.toggle('is-first', this.pages.includes(i)) })
            this.dots.replaceChildren(...this.pages.map(() => document.createElement('i')))
        }
        this.page = - 1
        this.reveal(this.chosen, true)
        this.follow()
    }

    reveal(card, isNow = false)
    {
        const at = this.cards.indexOf(card), first = this.pages?.[this.page]
        if(this.pages && !(at >= first && at < first + this.slots))
            this.turn(this.pages.findIndex(first => at >= first && at < first + this.slots), isNow)
    }

    turn(page, isNow = false)
    {
        const first = this.cards[this.pages[Math.max(0, Math.min(this.pages.length - 1, page))]]
        const isCalm = isNow || personal.isCalm
        this.strip.scrollTo({ left: first.offsetLeft - this.cards[0].offsetLeft, behavior: isCalm ? 'instant' : 'smooth' })
    }

    // The page that is seen now. Who was chosen on another one gives way to its first
    follow()
    {
        const { strip, cards, pages } = this, wide = cards[1].offsetLeft - cards[0].offsetLeft, at = strip.scrollLeft / wide
        const page = pages.reduce((best, first, i) => Math.abs(first - at) < Math.abs(pages[best] - at) ? i : best, 0)
        if(page === this.page)
            return
        this.page = page
        this.arrows[0].disabled = page === 0
        this.arrows[1].disabled = page === pages.length - 1
        ;[ ...this.dots.children ].forEach((dot, i) => { dot.classList.toggle('is-now', i === page) })
        const chosen = cards.indexOf(this.chosen), first = pages[page]
        if(chosen < first || chosen >= first + this.slots)
            document.activeElement === this.chosen || this.select(cards[first])
    }
}
