import { Game } from './Game.js'

const STORAGE_KEY = 'ride-map-layers'
const NAMES = [ 'route', 'camps', 'friends', 'recovery' ]
const ROOM = 26         // Pixels between two marks. The later one waits until the map is closer

/**
 * What lies on the full-screen map besides the pins: the route, the camps of its checkpoints, friends, and where the car comes
 * back to. All of it is what the drive itself uses. Without a drive there is no route, and the switch says so
 */
export class MapLayers
{
    constructor(map)
    {
        this.game = Game.getInstance()
        this.map = map
        this.element = map.modal.element.querySelector('.js-map-layers')
        this.buttons = [ ...this.element.querySelectorAll('[data-layer]') ]
        this.marks = []
        this.off = []
        try { this.off = JSON.parse(localStorage.getItem(STORAGE_KEY))?.filter(name => NAMES.includes(name)) ?? [] } catch(error) {}
        this.line = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
        this.line.setAttribute('class', 'route-line')
        this.line.setAttribute('viewBox', '0 0 1000 1000')
        this.line.setAttribute('preserveAspectRatio', 'none')
        this.line.innerHTML = '<polyline/><polyline/>'
        map.sheet.prepend(this.line)
        map.texture.japan.after(this.line)
        this.element.addEventListener('click', (event) =>
        {
            const name = event.target.closest('[data-layer]')?.dataset.layer
            if(!name)
                return
            this.off = this.has(name) ? [ ...this.off, name ] : this.off.filter(other => other !== name)
            try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.off)) } catch(error) {}
            this.show()
        })
    }

    has(name) { return !this.off.includes(name) }

    get trail()
    {
        const { trail } = this.game.world
        return trail?.points && (trail.run || this.game.worlds.current?.item.name === trail.map.name) ? trail : null
    }

    // When the map opens: what there is now
    open()
    {
        for(const { element } of this.marks)
            element.remove()
        this.marks = []
        const { trail } = this, add = (layer, x, z, title) =>
        {
            const element = document.createElement('i')
            element.className = `mark is-${layer}`
            element.title = title
            element.setAttribute('role', 'img')
            element.setAttribute('aria-label', title)
            this.map.sheet.append(element)
            this.marks.push({ layer, x, z, element })
        }
        if(trail)
        {
            const { run } = trail
            // Where the car stands again after a tow, before all others: it is never left out
            if(run)
            {
                const { x, z } = trail.getPlace(run.keep || Math.max(1, run.from + 2))
                add('recovery', x, z, run.saved.length ? 'Back from here: last checkpoint' : 'Back from here: start')
            }
            for(const [ i, metres ] of trail.map.checks.entries())
            {
                const { x, z } = trail.getPlace(metres)
                add('camps', x, z, `Camp ${i + 1}, ${(metres / 1000).toFixed(1)} km`)
                run?.saved.includes(i) && this.marks.at(- 1).element.classList.add('is-done')
            }
        }
        else
        {
            const place = this.game.respawns.getClosest(this.game.player.position)
            place?.position && add('recovery', place.position.x, place.position.z, 'Back from here')
        }
        const friends = [ ...this.game.party?.riders.values() ?? [] ].filter(rider => rider.isKnown).length
        const words = { route: trail ? '' : 'Only in a drive', camps: trail ? '' : 'Only in a drive', friends: friends ? `${friends}` : 'Nobody here', recovery: '' }
        for(const button of this.buttons)
            button.querySelector('small').textContent = words[button.dataset.layer]
        this.show()
    }

    show()
    {
        for(const button of this.buttons)
            button.setAttribute('aria-checked', this.has(button.dataset.layer))
        this.map.element.classList.toggle('has-no-friends', !this.has('friends'))
        const { relief } = this.map
        relief && (relief.isStill = false)
        this.place()
    }

    // The line of the flat map. The model draws its own
    drawLine()
    {
        const { map, trail } = this, key = trail && this.has('route') && !map.is3D ? `${trail.map.name} ${map.extent}` : ''
        if(this.key === key)
            return
        this.key = key
        const points = key ? trail.points.filter((_, i) => i % 4 === 0).map(([ x, z ]) => { const at = map.worldToMap({ x, z }); return `${(at.x * 1000).toFixed(1)},${(at.y * 1000).toFixed(1)}` }).join(' ') : ''
        for(const line of this.line.children)
            line.setAttribute('points', points)
    }

    // On the sheet of the flat map, or on the model. What would lie on another mark or pin is left out until there is room
    place()
    {
        const { map } = this, { element: window_, near, relief } = map, { clientWidth: width, clientHeight: height } = window_
        this.drawLine()
        if(!width)
            return
        const taken = map.locations.items.filter(({ element }) => element.offsetWidth && element.style.visibility !== 'hidden').map(({ element }) => [ this.getPart(element.style.left, near.x, near.scale) * width, this.getPart(element.style.top, near.y, near.scale) * height ])
        for(const { layer, x, z, element } of this.marks)
        {
            const at = map.is3D ? relief?.isReady && relief.project(x, z) : map.worldToMap({ x, z })
            const px = at && (map.is3D ? at.x : near.x + at.x * near.scale) * width, py = at && (map.is3D ? at.y : near.y + at.y * near.scale) * height
            const isShown = at && this.has(layer) && (!map.is3D || at.isSeen) && !taken.some(([ a, b ]) => Math.hypot(a - px, b - py) < ROOM)
            element.hidden = !isShown
            if(!isShown)
                continue
            taken.push([ px, py ])
            element.style.left = `${(at.x * 100).toFixed(2)}%`
            element.style.top = `${(at.y * 100).toFixed(2)}%`
        }
    }

    getPart(value, from, scale) { return this.map.is3D ? parseFloat(value) / 100 : from + parseFloat(value) / 100 * scale }
}
