const WAYS = { left: [ - 1, 0 ], right: [ 1, 0 ], up: [ 0, - 1 ], down: [ 0, 1 ] }

// What can be reached in there now
export const getStops = (element) => [ ...element.querySelectorAll('button, input, a[href], summary') ].filter(item => !item.disabled && item.offsetWidth && item.checkVisibility?.({ visibilityProperty: true }) !== false)

// The next one in that direction. The same row for left and right
export const goTo = (stops, [ x, y ]) =>
{
    const from = document.activeElement
    if(!stops.includes(from))
        return stops[0]?.focus({ focusVisible: true })
    const middle = (item) => { const { left, top, width, height } = item.getBoundingClientRect(); return [ left + width / 2, top + height / 2 ] }, [ fx, fy ] = middle(from)
    let best = null, least = Infinity
    for(const item of stops)
    {
        const [ ix, iy ] = middle(item), dx = ix - fx, dy = iy - fy, ahead = dx * x + dy * y, aside = Math.abs(dx * y) + Math.abs(dy * x)
        if(ahead > 4 && (y || aside < 20) && ahead + aside * 2 < least)
            least = ahead + aside * 2, best = item
    }
    best?.focus({ focusVisible: true })
    best?.scrollIntoView({ block: 'nearest' })
}

/**
 * A gamepad in the menus: the cross goes from one button to the next, A presses it, B is the way back. The game rests behind most of them, see
 * Rendering.js, which still asks the gamepad then. The Games panel has its own, the main menu is a card, see Card.js
 */
export class MenuPad
{
    constructor(inputs)
    {
        this.inputs = inputs
    }

    get element()
    {
        return document.querySelector('.wall-panel.is-open') ?? document.querySelector('.modal.map.is-displayed, .menu.is-settings.is-visible, .studio.is-visible[data-mode="offroad"] .ride-garage')
    }

    // Whether the button was meant for a menu
    press(name)
    {
        const way = WAYS[name], element = (way || name === 'cross' || name === 'circle') && this.element
        if(!element)
            return false
        if(element.classList.contains('games-panel'))
            return true
        const { activeElement } = document
        if(way)
            goTo(getStops(element), way)
        else if(name === 'circle')
        {
            this.inputs.start('Keyboard.Escape')
            this.inputs.end('Keyboard.Escape')
        }
        else
            element.contains(activeElement) ? activeElement.click() : getStops(element)[0]?.focus({ focusVisible: true })
        return true
    }
}
