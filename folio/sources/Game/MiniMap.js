import { Game } from './Game.js'
import { DEADZONE, getDeadzoneDistance, getJapanDistance, JAPAN } from '../data/lands.js'
import { HELMET } from './Map.js'
import { MapBar } from './MapBar.js'

const TEXTURE = 'ui/map/whole-day.webp?cb=2', FAR = [ { name: 'japan', land: JAPAN, url: 'ui/map/japan-day.webp?cb=3', getDistance: getJapanDistance }, { name: 'deadzone', land: DEADZONE, url: 'ui/map/deadzone-day.webp?cb=1', getDistance: getDeadzoneDistance } ]
const THEMES = {
    home: { title: 'Home' },
    desert: { title: 'Fire canyon' },
    peak: { title: 'NEXX Peak' },
    amazon: { title: 'Amazon' },
    safari: { title: 'Safari' },
    redrock: { title: 'Red Rock' },
    japan: { title: 'Japan Expedition' },
    deadzone: { title: 'Dead Zone' }
}

/**
 * Round map around the rider, always turned like the screen.
 */
export class MiniMap
{
    constructor(map)
    {
        this.game = Game.getInstance()
        this.map = map
        this.element = this.game.domElement.querySelector('.js-minimap')
        this.canvas = this.element.querySelector('.js-minimap-canvas')
        this.context = this.canvas.getContext('2d')
        this.label = this.element.querySelector('.js-minimap-label')
        this.trigger = this.element.querySelector('.js-minimap-trigger')
        this.camera = this.element.querySelector('.js-camera-toggle')
        this.drone = this.element.querySelector('.js-drone-toggle')
        this.finder = this.game.domElement.querySelector('.js-drone-finder')
        this.finderText = this.finder.querySelector('span')
        this.lastDraw = 0
        this.metres = 44

        this.image = new Image()
        this.image.decoding = 'async'
        this.image.addEventListener('load', () =>
        {
            // A smaller copy: the full map is 2560 pixels wide, the disc about 150 for a tenth of it
            const small = document.createElement('canvas')
            small.width = small.height = 2200
            small.getContext('2d').drawImage(this.image, 0, 0, 2200, 2200)
            this.picture = small
        })
        this.game.viewport.events.on('change', () => { this.size = 0 })

        this.trigger.addEventListener('click', () => { this.game.modals.open('map') })
        this.camera.addEventListener('click', () => { this.game.view.chase.toggle() })
        this.drone.addEventListener('click', () => { this.game.view.chase.toggleDrone() })
        this.seat = this.element.querySelector('.js-seat-toggle')
        this.seat.addEventListener('click', () => { this.seat.blur(); this.game.view.chase.sit() })

        this.axles = this.element.querySelector('.js-axles-toggle')
        this.axles.addEventListener('click', () => { this.axles.blur(); this.game.view.chase.visit('underbody') })

        this.bar = new MapBar(this.element)

        // Keys stay with the bike
        for(const button of [ this.trigger, this.camera, this.drone, this.seat, this.axles ])
            button.addEventListener('keydown', (event) => { event.preventDefault() })

        this.game.ticker.events.on('tick', () => { this.update() }, 14)
    }

    update()
    {
        const now = this.game.ticker.elapsed
        if(this.game.reveal.step !== 2 || now - this.lastDraw < (this.game.quality.level === 1 ? 0.075 : 0.045))
            return
        this.lastDraw = now

        const { chase } = this.game.view
        const isBehind = chase.active && !chase.isDrone
        this.camera.setAttribute('aria-pressed', isBehind)
        this.drone.classList.toggle('is-active', chase.isDrone)
        const isTruck = !!this.game.physicalVehicle.isTruck, isSeated = isBehind && chase.carView === 'interior'
        this.seat.hidden = !isTruck
        this.seat.classList.toggle('is-active', isSeated)
        this.seat.setAttribute('aria-pressed', isSeated)
        const isBelow = isBehind && chase.carView === 'underbody'
        this.axles.hidden = !isTruck
        this.axles.classList.toggle('is-active', isBelow)
        this.axles.setAttribute('aria-pressed', isBelow)
        // One is orange: the view one has
        this.camera.classList.toggle('is-active', isBehind && !isSeated && !isBelow)
        this.drone.setAttribute('aria-pressed', chase.isDrone)
        this.finder.classList.toggle('is-visible', chase.isDrone)
        if(chase.isDrone)
        {
            const { position } = this.game.view.camera
            this.finderText.textContent = `Drone · ${Math.max(0, position.y - this.game.terrain.getHeight(position.x, position.z)).toFixed(0)} m`
        }
        this.draw(chase)
    }

    setPlace(player)
    {
        const biome = this.game.terrain.getBiome(player.x, player.z)
        const name = this.game.worlds.getRing(player.x, player.z) ?? (biome.peak > 0.5 ? 'peak' : biome.desert > 0.5 ? 'desert' : 'home')

        // Closest known place
        let title = THEMES[name].title, best = 16
        for(const { position, name: place } of this.places)
        {
            const distance = Math.hypot(position.x - player.x, position.z - player.z)
            if(distance < best)
            {
                best = distance
                title = place
            }
        }
        if(this.label.textContent !== title)
            this.label.textContent = title
    }

    draw(chase)
    {
        const now = this.game.ticker.elapsed
        const { context, canvas } = this
        const player = this.game.view.place
        const plane = this.game.plane?.isActive ? this.game.plane : null
        const { arena, areas } = this.game.world

        // Same places as on the big map
        this.places ??= this.map.getPlaces()
        this.setPlace(player)

        // Reading the size makes the browser lay out the page: only when it can have changed
        const css = this.size ||= canvas.clientWidth
        if(!css)
            return
        const density = Math.min(this.game.quality.level === 1 ? 1.5 : 2, window.devicePixelRatio || 1)
        const size = Math.round(css * density)
        if(canvas.width !== size)
            canvas.width = canvas.height = size

        const unit = size / css
        const half = size / 2
        this.metres += ((plane ? 120 : chase.isRacing ? 58 : 44) - this.metres) * (1 - Math.exp(- 6 * this.game.ticker.delta))
        const scale = half / this.metres
        const theta = plane ? plane.cameraYaw - Math.PI / 2 : chase.theta ?? this.game.view.spherical.theta
        const cos = Math.cos(theta), sin = Math.sin(theta)
        const place = (x, z) =>
        {
            const dx = (x - player.x) * scale, dz = (z - player.z) * scale
            return [ half + dx * cos - dz * sin, half + dx * sin + dz * cos ]
        }

        // Ground
        context.setTransform(1, 0, 0, 1, 0, 0)
        context.fillStyle = '#16202c'
        context.fillRect(0, 0, size, size)
        const { image } = this
        if(!image.src)
            image.src = TEXTURE
        if(this.picture)
        {
            const { terrain } = this.game
            const extent = terrain.whole.size * scale
            context.save()
            context.translate(half, half)
            context.rotate(theta)
            context.drawImage(this.picture, (terrain.center.x - terrain.whole.size / 2 - player.x) * scale, (terrain.center.z - terrain.whole.size / 2 - player.z) * scale, extent, extent)
            // The two outer lands have pictures of their own, read when somebody comes near
            for(const { name, land, url, getDistance } of FAR)
            {
                if(getDistance(player.x, player.z) >= 200)
                    continue
                const far = (this.far ??= {})[name] ??= Object.assign(new Image(), { src: url }), wide = land.picture * scale
                far.complete && far.naturalWidth && context.drawImage(far, (land.x - land.picture / 2 - player.x) * scale, (land.z - land.picture / 2 - player.z) * scale, wide, wide)
            }
            context.restore()

            // Softer at night, still easy to read
            if(this.game.dayCycles.intervalEvents.get('night').inInterval)
            {
                context.fillStyle = '#1a1d5a59'
                context.fillRect(0, 0, size, size)
            }
        }

        const dot = (x, z, radius, color, isKept = false) =>
        {
            let [ px, py ] = place(x, z)
            const distance = Math.hypot(px - half, py - half), limit = half - (radius + 3) * unit
            if(distance > limit)
            {
                if(!isKept)
                    return
                px = half + (px - half) / distance * limit
                py = half + (py - half) / distance * limit
            }
            context.beginPath()
            context.arc(px, py, radius * unit, 0, Math.PI * 2)
            context.fillStyle = color
            context.fill()
            context.lineWidth = 1.5 * unit
            context.strokeStyle = '#1d1721'
            context.stroke()
        }

        // Places
        const blink = Math.sin(now * 5) * 0.5 + 0.5
        for(const { position, isGame, isWriting } of this.places)
            isWriting ? dot(position.x, position.z, 4 + blink * 3, blink > 0.5 ? '#ffffff' : '#ff5a26') : dot(position.x, position.z, isGame ? 4.5 : 2.5, isGame ? '#d5ff95' : '#ffffff')

        // Coins that are left
        const { coins } = this.game.world.biomes
        for(const { key, position } of coins.list)
            if(!coins.found.has(key))
                dot(position.x, position.z, 1.5, '#ffc62c')

        const land = arena?.land ? arena.lands[arena.land] : null
        if(land)
        {
            // Road of the race
            if(chase.isRacing)
            {
                context.beginPath()
                for(const [ x, z ] of land.points)
                    context.lineTo(...place(x, z))
                context.closePath()
                context.lineWidth = 2.5 * unit
                context.strokeStyle = '#ffffffb0'
                context.stroke()
                const finish = arena.getRoad(land, arena.mode?.start ?? 0)
                dot(finish.x, finish.z, 5, '#ffe14a', true)
            }

            // Dangers and things to pick up
            for(const { gone, position, prop } of arena.records)
            {
                if(gone)
                    continue
                if(prop.arena === 'mine')
                    dot(position.x, position.z, 2.5, '#ff4d3a')
                else if(prop.arena === 'bombBox' || prop.arena === 'rocketPad')
                    dot(position.x, position.z, 3, '#6fe3a1')
            }

            // Where bombs land
            for(const item of arena.projectiles)
                if(item.active && !item.isMine)
                    dot(item.to.x, item.to.z, 4 + Math.sin(now * 18) * 1.5, '#ff2a1a')

            // Rivals and aircraft
            for(const rider of land.riders)
                dot(rider.mesh.position.x, rider.mesh.position.z, 4.5, rider.color, chase.isRacing)
            if(land.craft.state !== 'gone')
            {
                const [ x, y ] = place(land.craft.mesh.position.x, land.craft.mesh.position.z)
                context.lineWidth = 3 * unit
                context.beginPath()
                context.moveTo(x - 5 * unit, y - 5 * unit)
                context.lineTo(x + 5 * unit, y + 5 * unit)
                context.moveTo(x + 5 * unit, y - 5 * unit)
                context.lineTo(x - 5 * unit, y + 5 * unit)
                context.strokeStyle = '#ff4d3a'
                context.stroke()
            }
        }

        // Ghosts
        for(const { group, position, tint } of Object.values(this.game.world.ghosts?.riders ?? {}))
            if(group.visible)
                dot(position.x, position.z, 4, tint, true)

        // The trail, its riders and the next flag
        const { trail } = this.game.world
        if(trail?.run)
        {
            context.beginPath()
            for(let i = Math.max(0, trail.index - 14); i < Math.min(trail.points.length, trail.index + 30); i++)
                context.lineTo(...place(trail.points[i][0], trail.points[i][1]))
            context.lineWidth = 3 * unit
            context.strokeStyle = '#ffd84ac0'
            context.stroke()
            for(const { rider } of trail.run.bots)
                dot(rider.mesh.position.x, rider.mesh.position.z, 4.5, rider.color, true)
        }

        // Friends: a helmet in the colour of their bike
        const helmet = (x, z, colour) =>
        {
            let [ px, py ] = place(x, z)
            const distance = Math.hypot(px - half, py - half), limit = half - 12 * unit, k = distance > limit ? limit / distance : 1
            context.save()
            context.translate(half + (px - half) * k, half + (py - half) * k)
            context.scale(unit * 0.72, unit * 0.72)
            context.translate(- 12, - 12)
            const path = this.helmet ??= new Path2D(HELMET)
            context.lineWidth = 4
            context.lineJoin = 'round'
            context.strokeStyle = '#1d1721'
            context.stroke(path)
            context.fillStyle = colour
            context.fill(path)
            context.restore()
        }
        const { party } = this.game, watched = party?.watch.isOn ? party.watch.id : null
        for(const rider of party?.riders.values() ?? [])
        {
            if(!rider.isKnown || party.getWorld(rider) || rider.id === watched)
                continue
            helmet(rider.position.x, rider.position.z, rider.tint)
        }
        if(watched)
            dot(this.game.player.position.x, this.game.player.position.z, 5, '#ffffff', true)

        // Mission
        const goal = this.game.party?.race?.target ? this.game.party.race.target : this.game.story?.isActive ? this.game.story.target : this.game.missions?.target
        if(goal && !chase.isRacing)
            dot(goal.x, goal.z, 5, '#ffe14a', true)

        // Next gate of the circuit
        const target = areas?.circuit?.checkpoints?.target
        if(chase.isRacing && target?.position)
            dot(target.position.x, target.position.z, 5, '#ffe14a', true)

        // Rider
        const forward = plane ? plane.velocity : chase.vehicle.forward
        context.save()
        context.translate(half, half)
        context.rotate(Math.atan2(forward.z, forward.x) + theta + Math.PI / 2)
        context.scale(unit, unit)
        context.beginPath()
        context.moveTo(0, - 10)
        context.lineTo(7, 7)
        context.lineTo(0, 3.5)
        context.lineTo(- 7, 7)
        context.closePath()
        context.fillStyle = watched ? party.watch.rider?.tint ?? '#ffffff' : '#ffffff'
        context.strokeStyle = '#1d1721'
        context.lineWidth = 2.5
        context.lineJoin = 'round'
        context.stroke()
        context.fill()
        context.restore()

        // North
        const ring = half - 10 * unit
        const north = this.getNorth(unit), middle = north.width / 2
        context.drawImage(north, half + sin * ring - middle, half - cos * ring - middle)
    }

    // The letter is a picture: to set a font each time costs more than the rest of the map
    getNorth(unit)
    {
        const isReady = this.north?.isReady || (document.fonts?.check('800 12px Nunito') ?? true)
        if(this.north?.unit === unit && this.north.isReady === isReady)
            return this.north.canvas
        const canvas = document.createElement('canvas'), context = canvas.getContext('2d'), middle = Math.ceil(12 * unit)
        canvas.width = canvas.height = middle * 2
        context.font = `800 ${12 * unit}px Nunito, sans-serif`
        context.textAlign = 'center'
        context.textBaseline = 'middle'
        context.lineWidth = 3 * unit
        context.strokeStyle = '#1d1721'
        context.strokeText('N', middle, middle)
        context.fillStyle = '#ffffff'
        context.fillText('N', middle, middle)
        this.north = { unit, isReady, canvas }
        return canvas
    }
}
