import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { clamp } from '../utilities/maths.js'

const random = (min, max) => min + Math.random() * (max - min)
const pick = (list) => list[Math.floor(Math.random() * list.length)]
// What a map sounds like: loops by day and by night, and voices without a place: how many seconds between them, and how loud
const MAPS = {
    peak: { day: null, night: null, wind: 0.5, far: [ { day: 'hawk', every: [ 16, 45 ], loud: 0.16 } ] },
    amazon: { day: 'amazonDay', night: 'amazonNight', wind: 0, far: [ { day: 'macaw', every: [ 9, 26 ], loud: 0.22 }, { day: 'howler', night: 'howler', every: [ 35, 90 ], loud: 0.14 } ] },
    safari: { day: 'safariDay', night: 'safariNight', wind: 0.18, far: [ { day: 'vulture', night: 'hyena', every: [ 22, 55 ], loud: 0.13 }, { night: 'lion', every: [ 45, 110 ], loud: 0.12 } ] },
    // No insects and no hyenas in this desert: at night the wind over the stone, and the crickets every place of the game has
    redrock: { day: null, night: null, wind: 0.42, far: [ { day: 'hawk', every: [ 18, 48 ], loud: 0.14 } ] },
    japan: { day: 'japanDay', night: 'japanNight', wind: 0.2, far: [ { day: 'hawk', every: [ 40, 95 ], loud: 0.08 }, { day: 'temple', night: 'temple', every: [ 70, 150 ], loud: 0.2, from: 3300, to: 4500, at: 4396 } ], bamboo: [ 1500, 3501 ] }
}
// Who is heard when near: the recording, how far away, how loud, and the seconds until it calls again
const VOICES = {
    lion: [ 'lion', 55, 0.6, 14, 40 ], lioness: [ 'lion', 40, 0.4, 20, 50 ], elephant: [ 'elephant', 60, 0.5, 12, 34 ], hyena: [ 'hyena', 45, 0.4, 12, 34 ], hippo: [ 'hippo', 45, 0.5, 8, 24 ],
    zebra: [ 'zebra', 38, 0.4, 12, 32 ], buffalo: [ 'buffalo', 28, 0.42, 7, 20 ], rhino: [ 'buffalo', 28, 0.5, 8, 22 ], monkey: [ 'howler', 40, 0.34, 16, 45 ], toucan: [ 'toucan', 40, 0.34, 8, 22 ]
}
const COUNT = { gear: 3, low: 1, brake: 2, plank: 3, log: 3, branch: 2, twig: 2, drip: 3, howler: 1, toucan: 2, macaw: 2, lion: 2, elephant: 2, hyena: 1, hippo: 1, zebra: 1, buffalo: 2, vulture: 1, hawk: 2, bamboo: 3, temple: 1, radio: 3, cable: 3 }
const LOOPS = [ 'river', 'wind', 'cave', 'scrub', 'frogs', 'amazonDay', 'amazonNight', 'safariDay', 'safariNight', 'japanDay', 'japanNight', 'falls' ]
const OWN = [ 'gear', 'low', 'brake', 'plank', 'log', 'branch', 'twig', 'radio', 'cable' ]
const AWAY = 60                      // Metres to a voice that belongs to nobody in sight: only its direction is heard
const WATER = new Set([ 'River', 'Creek', 'Spillway' ]), WET = new Set([ 'Swamp', 'Mud hole', 'Clay hole' ])

/**
 * Around the car: river, wind, insects, frogs, the animals that stand near, and the last noises of the car itself: the lever, the brakes,
 * boards, timber, branches. Nothing is loaded before a car drives there. Recordings: scripts/wildsounds.py
 */
export class WildSounds
{
    constructor(trail)
    {
        this.game = Game.getInstance()
        this.trail = trail
        this.isOn = false
        this.look = this.rested = 0
        this.wanted = Object.fromEntries(LOOPS.map(name => [ name, 0 ]))
        this.rests = Object.fromEntries(Object.keys(VOICES).map(name => [ name, random(2, 12) ]))
        this.wait = { brake: 0, branch: 0, plank: 0, drip: 0, bamboo: 0, far: [ 0, 0 ] }
        this.wasOnLog = false
        this.pace = 0
        const { audio } = this.game, path = (name) => `sounds/wild/${name}.mp3`
        // The river is where it is: from the bank on it comes from one side, in it from all around
        const bank = this.bank = new THREE.Vector3()
        // The falls stand still, and are heard long before they are seen
        this.falls = new THREE.Vector3()
        this.loops = Object.fromEntries(LOOPS.map(name => [ name, audio.register({ path: path(name), preload: false, loop: true, volume: 0, ...name === 'river' && { positions: bank, around: 14 }, ...name === 'falls' && { positions: this.falls, around: 40 }, onPlaying: (item) =>
        {
            item.volume += ((this.isOn ? this.wanted[name] : 0) - item.volume) * (name === 'scrub' ? 0.2 : 0.03)
        } }) ]))
        for(const [ name, count ] of Object.entries(COUNT))
            for(let i = 0; i < count; i++)
                audio.register({ group: `wild-${name}`, path: path(name + i), preload: false, volume: 0.4, antiSpam: 0.12, ...!OWN.includes(name) && name !== 'drip' && { positions: new THREE.Vector3(), around: 4, onPlaying: (item) => { item.playing && this.follow(item) } }, onPlay: (item, loud = 0.4, source = null) => { item.volume = loud; item.rate = random(0.92, 1.08); item.source = source; source && this.follow(item) } })
    }

    // "source": the animal that calls, or a place. How loud it is has the distance in it already
    play(name, loud, source = null)
    {
        pick(this.game.audio.groups.get(`wild-${name}`).items).play(loud, source)
    }

    // An animal that walks on takes its voice along
    follow({ positions: [ place ], source })
    {
        if(source)
            place.set(source.lastX ?? source.x, source.y ?? this.game.player.position.y + 1, source.lastZ ?? source.z)
    }

    // Somewhere out there, all around
    getFar(away = AWAY)
    {
        const { x, y, z } = this.game.player.position, angle = Math.random() * Math.PI * 2
        return { x: x + Math.cos(angle) * away, y: y + Math.min(12, away / 4), z: z + Math.sin(angle) * away }
    }

    setOn(isOn)
    {
        this.isOn = isOn
        this.look = 0
        if(!isOn)
        {
            // Nobody calls from a land that is gone
            for(const name of Object.keys(COUNT))
                for(const item of this.game.audio.groups.get(`wild-${name}`).items)
                {
                    item.source = null
                    item.howl.playing() && item.howl.stop()
                    item.playing = false
                }
            for(const name of LOOPS)
            {
                this.wanted[name] = this.loops[name].volume = 0
                this.loops[name].howl.playing() && this.loops[name].howl.stop()
            }
        }
        // The car's own noises are ready before they are needed: 60 KB
        else if(this.game.audio.initiated)
            for(const name of OWN)
                for(const item of this.game.audio.groups.get(`wild-${name}`).items)
                    if(!item.loaded)
                    {
                        item.loaded = true
                        item.howl.load()
                    }
        const { far } = MAPS[this.trail.map.name] ?? MAPS.peak
        far.forEach(({ every }, i) => { this.wait.far[i] = random(4, every[1]) })
    }

    /**
     * Once
     */
    // "isLow": the transfer case goes in too
    gear(isLow = false)
    {
        if(!this.isOn)
            return false
        this.play('gear', 0.5)
        isLow && this.play('low', 0.3)
        return true
    }

    brake() { this.play('brake', random(0.16, 0.28)) }

    plank(strength = 1) { this.play('plank', 0.2 + strength * 0.35) }

    // Somebody calls: the key, noise, the key again
    radio() { this.isOn && this.play('radio', 0.3) }

    // The rope of the winch under load
    cable(load) { this.isOn && this.play('cable', 0.08 + load * 0.3) }

    branch(strength = 1) { this.play(Math.random() < 0.6 ? 'branch' : 'twig', 0.12 + strength * 0.25) }

    /**
     * Update
     */
    update(delta)
    {
        if(!this.isOn || delta <= 0)
            return
        this.drive(delta)
        this.look -= delta
        if(this.look <= 0)
        {
            this.look = 0.5
            this.listen(0.5)
        }
    }

    // What the car itself touches
    drive(delta)
    {
        const { trail, wait, wanted } = this, { physicalVehicle: vehicle, player } = this.game, { items } = vehicle.car, pace = vehicle.xzSpeed * 2
        const [ left, right ] = items, kind = left.ground?.kind, isBridge = left.inContact && kind === 'wood'
        // Each board says something when a wheel comes on to it
        if(isBridge)
        {
            wait.plank -= pace * delta
            if(wait.plank <= 0 && pace > 0.4)
            {
                wait.plank = random(0.7, 1.3)
                this.plank(clamp(pace / 7, 0.15, 1))
            }
        }
        const isOnLog = left.on === 'log' || right.on === 'log'
        if(isOnLog && !this.wasOnLog && pace > 0.5)
            this.play('log', clamp(0.2 + pace * 0.07, 0.2, 0.55))
        this.wasOnLog = isOnLog
        // A tyre that turns on bare rock or timber rubs
        const slip = Math.max(items[0].slip, items[1].slip, items[2].slip, items[3].slip)
        wanted.scrub = (kind === 'rock' || kind === 'logs' || kind === 'slope') && slip > 0.12 ? clamp((slip - 0.12) * 0.45, 0, 0.26) : 0
        this.start('scrub')
        // Slow and on the brakes
        wait.brake -= delta
        if(wait.brake <= 0 && pace > 0.5 && pace < 3.6 && pace < this.pace && (player.braking > 0.3 || vehicle.handbrake))
        {
            wait.brake = random(2.5, 6)
            this.brake()
        }
        this.pace = pace
        // The forest is close on both sides
        wait.branch -= delta
        if(trail.map.name === 'amazon' && wait.branch <= 0 && pace > 1.2 && !isBridge)
        {
            const near = clamp((Math.abs(trail.side) - 1.1) / 1.2, 0, 1)
            if(near > 0.05 || kind === 'leaves')
            {
                wait.branch = random(0.7, 2.6)
                this.branch(Math.max(near, 0.25) * clamp(pace / 6, 0.3, 1))
            }
        }
    }

    // Loops run only as long as they are heard
    start(name)
    {
        const { howl, volume } = this.loops[name], isPlaying = howl.playing(), isWanted = this.wanted[name] > 0.004
        // While it loads, each play would add one more voice
        if(isWanted && !isPlaying && howl.state() !== 'loading')
            this.loops[name].play()
        else if(!isWanted && isPlaying && volume < 0.004)
            howl.stop()
    }

    // Metres along the trail to the nearest part of these kinds, and where that is
    getAway(kinds, place = null)
    {
        const { data, metres } = this.trail
        let best = Infinity
        for(const [ kind, from, to ] of data.parts)
        {
            const away = kinds.has(kind) ? Math.max(0, from - metres, metres - to) : Infinity
            if(away < best)
            {
                best = away
                place?.copy(this.trail.getPlace(clamp(metres, from, to)))
            }
        }
        return best
    }

    listen(delta)
    {
        const { trail, wanted, rests, wait } = this, { name } = trail.map, map = MAPS[name] ?? MAPS.peak, isDark = trail.dark > 0.5, { y } = this.game.player.position
        const cave = name === 'safari' ? clamp(1 - (trail.length - 22 - trail.metres) / 28, 0, 1) : name === 'japan' ? trail.cover ?? 0 : 0, open = 1 - cave * 0.85
        for(const loop of LOOPS)
            if(loop !== 'scrub')
                wanted[loop] = 0
        wanted.river = clamp(1 - this.getAway(WATER, this.bank) / 45, 0, 1) ** 1.6 * 0.4 * open
        wanted.wind = (name === 'peak' ? clamp((y - 8) / 28, 0.12, 1) * map.wind : map.wind) * open
        wanted.cave = cave * 0.5
        const land = this.game.worlds.getLand(name), { fall } = trail.data
        if(fall && land)
        {
            this.falls.copy(land.at(fall[0], fall[2], fall[1]))
            wanted.falls = clamp(1 - this.falls.distanceTo(this.game.player.position) / 260, 0, 1) ** 2 * 0.55 * open
        }
        // Stems that lean on each other, more often in the wind
        wait.bamboo -= delta
        if(map.bamboo && wait.bamboo <= 0 && trail.metres > map.bamboo[0] && trail.metres < map.bamboo[1])
        {
            wait.bamboo = random(3, 11) * (1 - clamp(trail.hazards.wind, 0, 1) * 0.6)
            this.play('bamboo', random(0.12, 0.3), this.getFar(16))
        }
        const around = isDark ? map.night : map.day
        if(around)
            wanted[around] = 0.2 * open
        if(name !== 'peak')
            wanted.frogs = clamp(1 - this.getAway(WET) / 40, 0, 1) ** 1.5 * (isDark ? 0.34 : 0.17)
        for(const loop of LOOPS)
            loop !== 'scrub' && this.start(loop)
        wait.drip -= delta
        if(cave > 0.4 && wait.drip <= 0)
        {
            wait.drip = random(1.5, 5)
            this.play('drip', random(0.08, 0.2))
        }

        // The nearest of each kind may call
        const kinds = land?.animals?.kinds
        if(kinds)
            for(const kind in VOICES)
            {
                rests[kind] -= delta
                if(rests[kind] > 0 || !kinds[kind])
                    continue
                const [ sound, far, loud, least, most ] = VOICES[kind]
                let away = Infinity, source = null
                for(const spot of kinds[kind].near ?? [])
                    if(spot.near < away && (!spot.isRunner || spot.state))
                        away = spot.near, source = spot
                if(away > far)
                    continue
                rests[kind] = random(least, most)
                this.play(sound, loud * (1 - away / far) ** 0.8 + 0.02, source)
            }
        map.far.forEach((voice, i) =>
        {
            wait.far[i] -= delta
            if(wait.far[i] > 0)
                return
            wait.far[i] = random(...voice.every)
            const sound = isDark ? voice.night : voice.day
            // One that belongs to a place comes from there
            if(voice.at && (trail.metres < voice.from || trail.metres > voice.to))
                return
            sound && cave < 0.3 && this.play(sound, voice.loud * random(0.5, 1), voice.at ? trail.getPlace(voice.at) : this.getFar())
        })
    }
}
