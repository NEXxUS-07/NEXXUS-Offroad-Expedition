import { Game } from '../Game.js'
import { GAMES } from '../Friends.js'

const LIFE = 120000     // Milliseconds an invitation can be answered. The room may be empty after that
const LOOK = 15000      // Between two looks at who is there

/**
 * The three lists of the room for friends in OffroadPanel.js: friends, invitations, and who drives in an open room now. Only what the server
 * says, with names and rooms and never a place on the map
 */
export class Convoy
{
    constructor(element)
    {
        this.game = Game.getInstance()
        this.element = element
        this.tabs = [ ...element.querySelectorAll('[data-tab]') ]
        this.list = element.querySelector('.others')
        this.empty = element.querySelector('.empty')
        this.riders = null          // Not asked yet
        this.tab = 'friends'
        element.querySelector('.tabs').addEventListener('keydown', (event) =>
        {
            const way = { ArrowRight: 1, ArrowLeft: - 1 }[event.code], at = this.tabs.indexOf(event.target)
            way && at > - 1 && this.set(this.tabs.at((at + way) % this.tabs.length).dataset.tab, true)
        })
        for(const type of [ 'online', 'offline' ])
            addEventListener(type, () => { this.riders = null; this.fill() })
    }

    get isOffline() { return navigator.onLine === false }

    set(tab, hasFocus = false)
    {
        this.tab = tab
        hasFocus && this.tabs.find(({ dataset }) => dataset.tab === tab).focus()
        this.fill()
    }

    // Who is in an open room now
    async look()
    {
        if(this.isLooking || this.isOffline)
            return
        this.isLooking = true
        this.asked = performance.now()
        try
        {
            const { Link } = await import('../Party/Link.js')
            this.riders = (await Link.who()).riders
            this.isLost = false
        }
        catch(error) { this.isLost = true }
        this.isLooking = false
        this.key = null
        this.fill()
    }

    retry()
    {
        this.isLost = false
        this.key = null
        this.game.friends.look()
        this.look()
        this.fill()
    }

    // [ name, words, button: [ its words, what it does ] ]
    getRows()
    {
        const { party, friends } = this.game, room = party?.link.me?.room, now = Date.now()
        if(this.tab === 'invitations')
            return [
                ...friends.calls.map(({ n, g, r, at }) => now - at < LIFE ? [ n, GAMES[g ?? ''] ?? 'Drive together', r === room ? null : [ 'Join', () => { this.onLeave(); party.come(r, g) } ] ] : [ n, 'Invitation expired', null ]),
                ...friends.asks.map(({ id, n }) => [ n, 'Wants to be your friend', [ 'Accept', () => friends.answer(id, true) ] ])
            ]
        if(this.tab === 'nearby')
            return (this.riders ?? []).filter(rider => rider.room !== room).map(rider => [ rider.name, `Open room ${rider.room}`, [ 'Join', () => this.onJoin(rider.room) ] ])
        return null
    }

    fill()
    {
        const { friends } = this.game, { tab } = this
        if(tab === 'nearby' && !this.isLost && (!this.asked || performance.now() - this.asked > LOOK))
            this.look()
        this.element.dataset.tab = tab
        for(const button of this.tabs)
        {
            const isOn = button.dataset.tab === tab
            button.setAttribute('aria-selected', isOn)
            button.tabIndex = isOn ? 0 : - 1
        }
        const waiting = friends.calls.filter(({ at }) => Date.now() - at < LIFE).length + friends.asks.length
        this.tabs[1].dataset.count = waiting || ''
        const rows = this.getRows(), isLost = tab === 'nearby' && this.isLost
        const words = this.isOffline ? 'You are offline. Friends come back with the connection.' : isLost ? 'The list does not answer right now.' : tab === 'nearby' && !this.riders ? 'Looking for drivers…' : tab === 'nearby' ? 'Nobody is in an open room now.' : tab === 'invitations' ? 'No invitations. They appear here when a friend calls.' : !friends.list.length ? 'No friends yet. Who drives in a room with you can be added there.' : ''
        const key = JSON.stringify([ tab, words, rows?.map(([ name, text, act ]) => [ name, text, !!act ]) ])
        if(key === this.key)
            return
        this.key = key
        this.list.replaceChildren(...(this.isOffline ? [] : rows ?? []).map(([ name, text, act ]) =>
        {
            const item = document.createElement('li'), strong = document.createElement('strong'), span = document.createElement('span')
            strong.textContent = name
            span.textContent = text
            item.append(strong, span)
            if(act)
            {
                const button = document.createElement('button')
                button.textContent = act[0]
                button.addEventListener('click', async () => { button.disabled = true; try { await act[1]() } catch(error) { this.onError(error.message) } button.disabled = false; this.key = null; this.fill() })
                item.append(button)
            }
            return item
        }))
        this.empty.hidden = !this.isOffline && !isLost && !!(rows ? rows.length : friends.list.length)
        this.empty.firstChild.textContent = words
        this.empty.querySelector('button').hidden = !this.isOffline && !isLost
    }
}
