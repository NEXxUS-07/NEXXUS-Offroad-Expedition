// The picture and what lies over it to be played with. Panels, the menu and the chat are pages: they keep the menu of the browser
export const PLAY = [ 'canvas', 'trail', 'cockpit', 'cabin-hud', 'car-kit', 'ride-pads', 'ride-buttons', 'ride-slider', 'stick', 'mouse-guide', 'minimap', 'touch-buttons', 'drone-finder', 'stunt', 'mission', 'arena', 'plane', 'world', 'brake-sign', 'coins', 'ghost', 'party-trigger', 'screen-trigger', 'menu-trigger' ].map(name => `.js-${name}, .${name}`).join(', ')
const OWN = 'a[href], input, textarea, select, [contenteditable]'

/**
 * Whether the menu of the browser stays closed. A right click or a long press on the dashboard is a part of the game, and where the label of the gears is
 * the last line of that menu, "Inspect", opens right under the pointer. Only the menu: every key of the browser stays its own, the key for the menu
 * too. With Shift Firefox opens it without asking the page.
 * "getStyle" tells what can be selected: that is there to be copied
 */
export const isMenuOfGame = ({ target, button, pointerType }, getStyle = (element) => getComputedStyle(element)) =>
{
    if(button !== 2 && !pointerType || !target?.closest || target.closest(OWN))
        return false
    const select = getStyle(target).userSelect
    if(select === 'text' || select === 'all')
        return false
    return !!target.closest(PLAY) || pointerType !== 'mouse' && select === 'none'
}
