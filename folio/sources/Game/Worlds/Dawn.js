import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Player } from '../Player.js'
import { box, part, tube } from '../World/Props.js'
import { clamp, lerp } from '../utilities/maths.js'
import { FILM, getScene } from '../../data/signal.js'
import { person } from './people.js'
import { withTint } from './Worlds.js'

const smooth = (from, to, value) => { const k = clamp((value - from) / (to - from), 0, 1); return k * k * (3 - 2 * k) }
const HELI = '#e8ebe6', RED = '#c8322a', DARK = '#23282b'

/**
 * How the story on the mountain ends: about a minute, in the land itself, with the car as it stands there. The driver carries the case to the
 * mount, somebody answers, the valley lights up, helicopters come, the storm goes and the sun rises. What is said and when is in data/signal.js.
 * It can be left at any time and seen again: nothing of the drive hangs on it
 */
export class Dawn
{
    constructor(relay)
    {
        this.relay = relay
        this.game = relay.game
        this.isOn = false
        this.time = 0
        addEventListener('keydown', (event) => { this.isOn && [ 'Escape', 'Enter' ].includes(event.code) && !event.repeat && this.skip() })
    }

    // Made with the first film: most drives never get here
    build()
    {
        if(this.group)
            return
        const { relay, game } = this, { land, sites: { relay: site } } = relay
        this.group = new THREE.Group()
        game.scene.add(this.group)
        const mesh = (pieces, group = this.group) => { const one = new THREE.Mesh(withTint(mergeGeometries(pieces)), land.material); one.castShadow = true; group.add(one); return one }
        // The driver of the garage, with the case in front
        this.driver = new THREE.Group()
        this.body = mesh(person({ uniform: [ '#ff7a2c', '#2b2e33' ], hat: [ 'cap', '#22252a' ], skin: '#c08d68', hair: '#171310', hands: [ [ 0.42, 1, 0.24 ], [ 0.42, 1, - 0.24 ] ] }), this.driver)
        this.held = mesh(relay.getCase(), this.driver)
        this.held.position.set(0.52, 0.78, 0)
        this.held.rotation.y = Math.PI / 2
        relay.battery.dress(this.held)
        this.group.add(this.driver)
        // Lights of the houses far below, and those of the mast
        const lights = []
        for(let i = 0; i < 90; i++)
        {
            const a = i * 2.399, r = 6 + Math.sqrt(i) * 5.2
            lights.push([ new THREE.OctahedronGeometry(0.34 + i % 3 * 0.1), [ 5.4, 3.1, 1.1 ], [ Math.cos(a) * r * 1.7, Math.sin(i * 7.7) * 2, Math.sin(a) * r ] ])
        }
        this.valley = new THREE.Group()
        const glow = (list, group) => { land.addLight(list.map(([ geometry, colour, at ]) => [ geometry.translate(...at), colour ]), group); return group }
        this.glows = [ 0, 1, 2, 3, 4 ].map(k => glow(lights.filter((_, i) => i % 5 === k), new THREE.Group()))
        this.valley.add(...this.glows)
        this.group.add(this.valley)
        // Two rescue helicopters: a body, a tail, skids, and rotors that turn
        this.helis = [ 0, 1 ].map(() =>
        {
            const group = new THREE.Group()
            mesh([
                part(new THREE.SphereGeometry(1, 14, 10), HELI, [ 0, 0, 0 ], [ 0, 0, 0 ], [ 2.1, 1.1, 1.05 ]), part(new THREE.SphereGeometry(0.8, 12, 8), DARK, [ 1.15, 0.18, 0 ], [ 0, 0, 0 ], [ 1.2, 0.95, 1.08 ]), part(new THREE.CylinderGeometry(0.2, 0.42, 3.8, 8), HELI, [ - 3.4, 0.25, 0 ], [ 0, 0, Math.PI / 2 ]),
                box(0.7, 1.2, 0.1, RED, [ - 5.1, 0.7, 0 ], [ 0, 0, 0.3 ]), box(2.6, 0.16, 2.14, RED, [ - 0.1, - 0.18, 0 ]), tube(0.12, 0.18, 0.7, 8, DARK, [ 0, 1.3, 0 ]),
                ...[ - 0.95, 0.95 ].flatMap(z => [ box(2.9, 0.07, 0.07, DARK, [ 0.1, - 1.5, z ]), ...[ - 0.7, 0.8 ].map(x => box(0.06, 0.62, 0.06, DARK, [ x, - 1.2, z * 0.9 ])) ])
            ], group)
            const rotor = mesh([ 0, 1 ].map(k => box(9.6, 0.05, 0.3, DARK, [ 0, 0, 0 ], [ 0, k * Math.PI / 2, 0 ])), group), tail = mesh([ box(1.5, 0.12, 0.04, DARK, [ 0, 0, 0 ]) ], group)
            rotor.position.y = 1.66
            tail.position.set(- 5.1, 0.85, 0.14)
            const lamp = glow([ [ new THREE.SphereGeometry(0.16, 8, 6), [ 7, 0.8, 0.4 ], [ - 0.4, - 1, 0 ] ], [ new THREE.SphereGeometry(0.2, 8, 6), [ 7, 6.6, 5.6 ], [ 1.9, - 0.6, 0 ] ] ], new THREE.Group())
            group.add(lamp)
            this.group.add(group)
            return { group, rotor, tail, lamp }
        })
        this.group.visible = false
        const fade = (item, goal) => { item.volume += (goal - item.volume) * 0.06; goal || item.volume > 0.004 || item.howl.playing() && item.howl.stop() }
        this.fly = new THREE.Vector3()
        this.music = game.audio.register({ group: 'dawn', path: 'sounds/musics/LastSignalDawn.mp3', preload: false, volume: 0, onPlaying: (item) => { fade(item, this.isOn ? 0.6 : 0) } })
        this.heli = game.audio.register({ group: 'heli', path: 'sounds/wild/heli.mp3', preload: false, loop: true, volume: 0, positions: this.fly, around: 26, onPlaying: (item) => { fade(item, this.isOn && this.done.helicopters !== undefined ? clamp(1.2 - this.fly.distanceTo(game.view.camera.position) / 110, 0.06, 1) * 0.6 : 0) } })
        // The words of the end, and the way out
        this.element = document.createElement('div')
        this.element.className = 'dawn'
        this.element.innerHTML = `<p class="line" aria-live="polite"></p><blockquote>${FILM.quote.map(line => `<span>${line}</span>`).join('')}</blockquote><button type="button" class="skip">Skip</button>`
        this.element.hidden = true
        game.domElement.append(this.element)
        this.element.querySelector('.skip').addEventListener('click', () => { this.skip() })
        this.line = this.element.querySelector('.line')
        this.site = site
    }

    start(ending, onEnd = null)
    {
        if(this.isOn)
            return
        this.build()
        const { game, relay } = this, { player, physicalVehicle: vehicle, world: { trail } } = game
        Object.assign(this, { isOn: true, time: 0, next: 0, ending, onEnd, scene: getScene(ending), run: trail.run, isAgain: !trail.run, isDay: false, blink: 0 })
        this.done = {}
        this.middle = vehicle.position.clone()
        this.heading = Math.atan2(- vehicle.forward.z, vehicle.forward.x)
        const { site } = this, at = (ahead, up, side) => relay.toWorld(site, ahead, up + site.ground, side)
        this.mount = at(0, 0, 6.1)
        this.mast = at(- 6, 0, 13.2)
        // Out of the door, around the nose, to the mount
        const { x, y, z } = this.middle, side = Math.sign((this.mount.x - x) * vehicle.sideward?.x + (this.mount.z - z) * vehicle.sideward?.z) || 1
        const beside = (ahead, aside) => new THREE.Vector3(x + vehicle.forward.x * ahead + (vehicle.sideward?.x ?? 0) * aside * side, y, z + vehicle.forward.z * ahead + (vehicle.sideward?.z ?? 0) * aside * side)
        this.path = new THREE.CatmullRomCurve3([ beside(- 0.6, 1.9), beside(1.2, 2.4), this.mount.clone().lerp(beside(1.2, 2.4), 0.4), this.mount.clone() ])
        relay.mounted.visible = relay.signal.visible = false
        // The mill village lies far below: its lights where one looks from the mast, over the edge
        const out = this.out = new THREE.Vector3(- this.mast.x, 0, 0).set(x - this.mast.x, 0, z - this.mast.z).normalize()
        this.valley.position.set(x + out.x * 105, y - 36, z + out.z * 105)
        this.helis.forEach(({ group }) => { group.visible = false })
        this.group.visible = true
        player.state = Player.STATE_LOCKED
        trail.dusk = 0.9
        trail.hazards.storm = 1
        this.element.hidden = false
        this.element.classList.remove('is-quoting')
        this.line.textContent = ''
        document.documentElement.classList.add('is-filming')
        game.radio && (game.radio.isFilm = true, game.radio.follow())
        this.music.howl.state() === 'loaded' ? this.playMusic() : (this.music.howl.once('load', () => { this.playMusic() }), this.music.howl.load())
        this.heli.howl.state() === 'unloaded' && this.heli.howl.load()
    }

    // A slow network: it comes in where the picture is
    playMusic()
    {
        if(!this.isOn)
            return
        this.music.play()
        this.time > 0.3 && this.music.howl.seek(Math.min(61, this.time))
    }

    skip() { this.isOn && this.stop() }

    // However it ends: seen, left, or the drive is over. Everything is as it was
    stop()
    {
        if(!this.isOn)
            return
        const { game, relay, onEnd } = this, { view: { cinematic }, player, world: { trail }, dayCycles } = game
        this.isOn = false
        cinematic.progress = 0
        this.group.visible = false
        this.element.hidden = true
        trail.dusk = trail.hazards.storm = null
        game.radio && (game.radio.isFilm = false, game.radio.follow())
        this.isDay && dayCycles.override.end(0.5)
        document.documentElement.classList.remove('is-filming')
        // Seen again after the drive: the next one finds the case where Emi has it
        relay.setCase(this.isAgain ? 'home' : relay.isFound ? 'mount' : relay.run ? 'car' : 'home')
        if(player.state === Player.STATE_LOCKED)
            player.state = Player.STATE_DEFAULT
        onEnd?.()
    }

    on(event)
    {
        const { relay, game } = this
        this.done[event] = this.time
        if(event === 'connect')
            relay.mounted.visible = true
        else if(event === 'static')
            game.world.trail.feel?.wild.radio()
        else if(event === 'helicopters')
            this.heli.howl.state() === 'loaded' && this.heli.play()
        else if(event === 'lights')
        {
            relay.signal.visible = true
        }
        else if(event === 'sunrise')
        {
            this.isDay = true
            game.dayCycles.override.start({ progress: 0.8 }, 6)
        }
        else if(event === 'quote')
            this.element.classList.add('is-quoting')
    }

    since(event) { return this.done[event] === undefined ? - 1 : this.time - this.done[event] }

    // After the land and the trail, before the camera
    update()
    {
        if(!this.isOn)
            return
        const { game, scene, relay } = this, { trail } = game.world, delta = Math.min(0.1, game.ticker.delta), t = this.time += delta
        if(trail.run !== this.run || t >= scene.seconds)
            return this.stop()
        while(scene.steps[this.next]?.at <= t)
        {
            const { event, line } = scene.steps[this.next++]
            event && this.on(event)
            if(line)
                this.line.textContent = line
        }
        this.element.classList.toggle('is-static', this.since('static') >= 0 && this.since('static') < 3)
        // Rain and night go with the clouds
        const clear = clamp(this.since('clear') / 7, 0, 1), rise = clamp(this.since('sunrise') / 8, 0, 1)
        trail.hazards.storm = 1 - clear
        trail.dusk = this.ending === 'silent' ? 0.9 : 0.9 * (1 - smooth(0, 1, rise))
        // On foot
        const walk = clamp(this.since('carry') / 7, 0, 1), isThere = this.done.connect !== undefined, { driver } = this
        driver.visible = this.done.carry !== undefined
        if(driver.visible)
        {
            const place = this.path.getPointAt(Math.min(1, walk)), ahead = this.path.getTangentAt(Math.min(1, walk))
            const ground = lerp(game.terrain.getHeight(place.x, place.z), this.mount.y, smooth(0.8, 1, walk))
            driver.position.set(place.x, ground + (walk < 1 ? Math.abs(Math.sin(t * 6.4)) * 0.035 : 0), place.z)
            driver.rotation.set(0, Math.atan2(- ahead.z, ahead.x), walk < 1 ? Math.sin(t * 6.4) * 0.02 : 0)
            this.held.visible = !isThere
            relay.load.visible = false
        }
        // One house after the other
        const lit = this.since('valley')
        this.glows.forEach((group, i) => { group.visible = lit > i * 0.7 })
        // In from behind the mast, out over the valley
        const fly = this.since('helicopters')
        this.helis.forEach(({ group, rotor, tail, lamp }, i) =>
        {
            group.visible = fly >= 0
            if(!group.visible)
                return
            const way = - 40 + (fly - i * 1.2) * 11, { out, middle } = this
            group.position.set(middle.x + out.x * way - out.z * (10 + i * 13), middle.y + 15 + i * 4 + Math.sin(t * 1.3 + i) * 0.4 - smooth(20, 110, way) * 13, middle.z + out.z * way + out.x * (10 + i * 13))
            group.rotation.set(0, Math.atan2(- out.z, out.x), - 0.09)
            rotor.rotation.y = t * 27
            i || this.fly.copy(group.position)
            tail.rotation.z = t * 41
            lamp.visible = (t + i * 0.3) % 0.9 < 0.55 || i === 1
        })
        this.look(t)
    }

    // Six shots. A cut where the place changes, no way through the car or the ground
    look(t)
    {
        const { game: { view: { cinematic, camera }, terrain }, middle, mount, mast, out, heading } = this, { position: eye, target } = cinematic, isUpright = camera.aspect < 1, { done } = this
        const back = this.since('back'), ahead = new THREE.Vector3(Math.cos(heading), 0, - Math.sin(heading)), toMount = mount.clone().sub(middle).setY(0).normalize()
        cinematic.progress = 1
        if(back >= 0)
        {
            // Around the car and away, until the whole mountain is there
            const k = smooth(0, this.scene.seconds - done.back, back), angle = Math.atan2(out.z, out.x) + 2.5 - k * 1.5, far = (isUpright ? 12 : 9) + k * 26
            eye.set(middle.x + Math.cos(angle) * far, middle.y + 2.4 + k * 13, middle.z + Math.sin(angle) * far)
            target.set(middle.x + out.x * k * 14, middle.y + 1.2 + k * 2, middle.z + out.z * k * 14)
        }
        else if(done.valley !== undefined)
        {
            // From the mast, down over the valley
            const k = this.since('valley')
            eye.set(mast.x - out.x * 5, mast.y + 11 + k * 0.12, mast.z - out.z * 5)
            target.set(middle.x + out.x * 60, middle.y - 6 + k * 0.5, middle.z + out.z * 60)
        }
        else if(done.lights !== undefined)
        {
            eye.copy(mount).addScaledVector(toMount, - 7).setY(mount.y + 1.3)
            target.set(mast.x, mast.y + 5 + this.since('lights') * 1.2, mast.z)
        }
        else if(done.connect !== undefined)
        {
            const k = this.since('connect') / 12
            eye.copy(mount).addScaledVector(toMount, - 3.4 + k).addScaledVector(ahead, 2.3 - k * 1.2).setY(mount.y + 1.75)
            target.copy(mount).addScaledVector(toMount, 0.5).setY(mount.y + 1.05)
        }
        else if(done.carry !== undefined)
        {
            const { position } = this.driver
            eye.copy(middle).addScaledVector(ahead, 5.6).addScaledVector(toMount, 0.6 + this.since('carry') * 0.12).setY(middle.y + 1.5)
            target.set(position.x, position.y + 1.1, position.z)
        }
        else
        {
            // Behind the car: its lamps on the tower
            const k = t / 5
            eye.copy(middle).addScaledVector(ahead, - 7.5 + k * 0.8).addScaledVector(toMount, - 2.6).setY(middle.y + 1.6 + k * 0.5)
            target.copy(middle).lerp(mast, 0.45).setY(middle.y + 2.4 + k * 1.6)
        }
        eye.y = Math.max(eye.y, terrain.getHeight(eye.x, eye.z) + 0.9)
    }
}
