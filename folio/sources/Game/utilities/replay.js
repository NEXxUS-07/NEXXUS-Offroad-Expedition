import { Game } from '../Game.js'

/**
 * An animation in the interface from its start again. The class comes back with the next picture: to ask for the layout in between makes the
 * browser calculate the whole page at once, up to 10 ms in the middle of a drive
 */
export const replay = (element, name) =>
{
    element.classList.remove(name)
    Game.getInstance().ticker.wait(1, () => { element.classList.add(name) })
}
