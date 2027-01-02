import { Warmup } from '../../Warmup.js'
import { Clock, getPrize, getSequences, locate, QUIET, readClocks } from '../../../data/events.js'
import { clamp } from '../../utilities/maths.js'
import { Avalanche } from './Avalanche.js'
import { Flood } from './Flood.js'
import { Herd } from './Herd.js'
import { Rescue } from './Rescue.js'
import { Slide } from './Slide.js'
import { Storm } from './Storm.js'
import { rumble } from './sounds.js'

const SCENES = { avalanche: Avalanche, storm: Storm, rescue: Rescue, flood: Flood, herd: Herd, slide: Slide }
const NEAR = 170                // Metres of the trail. Further away only the seconds go on
const BEAT = 4                  // Seconds between two words to the friends while one is on

/**
 * The large events of a drive, a part of World/Hazards.js: which one is on, who began it, and what the friends know of it. When and where is in data/events.js.
 * Each has a clock and a scene. The clock goes in the fixed steps and is the same for everybody, the scene only shows and does what belongs to that second
 */
export class Sequences
{
    constructor(hazards)
    {
        this.hazards = hazards
        this.trail = hazards.trail
        this.game = hazards.game
        this.run = null
        this.items = []
        this.lines = []
        this.posts = []
        this.paid = []
        this.quiet = QUIET
        this.beat = this.wind = this.sand = 0
        this.game.ticker.steps.on(() => { this.step(this.game.ticker.deltaScaled / 2) }, 0)
    }

    // With the posts of the drive, see Recovery/Points.js. Nothing in a race, in Extreme and in practice
    build(run)
    {
        this.clear()
        const list = getSequences(run)
        if(!list.length)
            return this
        const { was } = run
        this.run = run
        this.paid = [ ...was?.paid ?? [] ]
        this.items = list.map((spec) =>
        {
            const clock = new Clock(spec)
            for(const item of was?.list ?? [])
                clock.merge(item)
            return { spec, clock, state: clock.state, isTold: clock.age >= 0 }
        })
        for(const item of this.items)
        {
            item.scene = new SCENES[item.spec.kind](this, item)
            item.scene.setSigns()
        }
        // One hidden picture for the shaders of all of them, not one for each. With the next image: the start of a drive has enough to do
        const { items } = this
        this.game.ticker.wait(1, () =>
        {
            this.items === items && new Warmup().draw(items.flatMap(({ scene }) => scene.meshes.map(({ mesh }) => mesh)))
        })
        this.lines = this.items.flatMap(({ scene }) => scene.lines)
        this.posts = list.flatMap(({ posts = [] }) => posts)
        this.quiet = QUIET
        return this
    }

    clear()
    {
        for(const { scene } of this.items)
            scene.clear()
        this.items = []
        this.lines = []
        this.posts = []
        this.paid = []
        this.run = null
        this.wind = this.sand = 0
    }

    // Coins of this drive
    get bonus()
    {
        return getPrize(this.items.map(({ spec }) => spec), this.paid)
    }

    pay({ id, bonus }, words)
    {
        if(this.paid.includes(id))
            return
        this.paid.push(id)
        this.trail.warn(`${words}  +${bonus}`, 'good')
        this.trail.told = 4
        this.game.audio.groups.get('note5')?.play?.()
    }

    // One is on around the car: nothing else begins there
    get isBusy()
    {
        const { metres } = this.trail
        return this.items.some(({ spec, clock }) => clock.isOn && metres > spec.at - 60 && metres < spec.to + 20)
    }

    // Metres the edge of the trail is further away here
    getRoom(metres, side)
    {
        for(const { spec: { pullout, wall } } of this.items)
            if(pullout && side * wall < 0)
                return pullout.room * clamp(Math.min(metres - pullout.from, pullout.to - metres) / 4, 0, 1)
        return 0
    }

    // How much higher the river stands at a place, and how much faster it runs
    getRise(x, z)
    {
        return this.items[0]?.scene.getRise?.(x, z) ?? 0
    }

    // The same for a land with several waters, by the metre of the trail where one of them runs
    getLift(metre)
    {
        return this.items.reduce((most, { spec, scene }) => spec.river === metre ? Math.max(most, scene.rise ?? 0) : most, 0)
    }

    getRush(metre)
    {
        return this.items.reduce((most, { spec, scene }) => spec.river === metre ? Math.max(most, scene.rush ?? 1) : most, 1)
    }

    get rush()
    {
        return this.items[0]?.scene.rush ?? 1
    }

    // What stands there and can be hooked on
    get vehicles()
    {
        return this.items.flatMap(({ scene }) => scene.vehicles)
    }

    // All that drive here: places of the own car and of the friends
    getCars()
    {
        const { position } = this.game.physicalVehicle, friends = this.trail.run ? this.trail.getVehicles() : []
        return [ position, ...friends.map(rider => rider.position) ]
    }

    // Whether one of the friends is between two places of the trail
    isTaken(from, to)
    {
        return this.trail.getVehicles().some(({ position: { x, y, z } }) =>
        {
            const { metres, side } = locate(this.trail.points, from - 6, to + 6, x, z)
            return metres > from && metres < to && Math.abs(side) < 9 && Math.abs(this.trail.getPlace(metres).y - y) < 9
        })
    }

    step(delta)
    {
        const { trail, run, items } = this
        if(!run || trail.run !== run || delta <= 0)
            return
        const isRunning = run.state === 'running'
        if(!isRunning || trail.isTowing || run.calm > 0.6 || trail.repair.isOn || trail.first.isOn || trail.second.isOn)
            this.quiet = QUIET
        else
            this.quiet = Math.max(0, this.quiet - delta)
        for(const item of items)
        {
            const { spec, clock, scene } = item, { metres } = trail
            if(clock.age < 0 && isRunning && this.quiet === 0 && metres >= spec.at && metres < spec.late && !this.hazards.active && !this.isBusy && !this.isTaken(spec.from - 4, spec.to))
            {
                clock.start()
                this.tell()
            }
            clock.step(delta)
            if(metres > spec.at - NEAR && metres < spec.to + NEAR)
                scene.step(delta)
            if(clock.state !== item.state)
                this.enter(item)
        }
        this.beat -= delta
        if(this.beat <= 0 && items.some(({ clock }) => clock.isOn))
            this.tell()
    }

    // A new state: what is said and heard, only for who is there
    enter(item)
    {
        const { spec, clock, scene } = item, { trail } = this, was = item.state
        item.state = clock.state
        const isNear = this.run.state === 'running' && trail.metres > spec.at - 50 && trail.metres < spec.to + 6
        if(clock.state === 'idle')
            item.isTold = false
        else if(!item.isTold && isNear && (clock.state === 'cue' || clock.state === 'active'))
        {
            item.isTold = true
            trail.warn(spec.words, 'gust')
            trail.told = 5
            this.game.haptics?.play('tap')
            spec.kind === 'avalanche' || spec.kind === 'slide' ? rumble(spec.times[0] + spec.times[1], 1) : spec.kind === 'flood' && rumble(spec.times[0] + 6, 0.6)
        }
        else if(clock.state === 'resolved' && was !== 'idle' && spec.calm && isNear)
            trail.warn(spec.calm, 'good')
        scene.enter(clock.state)
    }

    // After a reset, when the car stands before it again: from the beginning, unless a friend is in there
    retry(metres)
    {
        let isAny = false
        this.quiet = QUIET
        for(const { spec, clock } of this.items)
            if(!spec.waits && metres < spec.from && !this.isTaken(spec.at - 4, spec.to))
                isAny = clock.retry() || isAny
        isAny && this.tell()
    }

    // Each picture, "delta" in seconds
    update(delta)
    {
        const { items, trail } = this
        this.wind = this.sand = 0
        for(const { spec, scene } of items)
        {
            scene.isNear = trail.metres > spec.at - NEAR && trail.metres < spec.to + NEAR
            scene.show(delta)
        }
    }

    /**
     * Friends, and the seat that is kept
     */
    pack()
    {
        return { list: this.items.map(({ clock }) => clock.pack()), paid: [ ...this.paid ] }
    }

    tell()
    {
        this.beat = BEAT
        const { run, game } = this
        run?.isTogether && game.party?.link.say({ e: 'trail-event', r: run.seed, c: this.items.map(({ clock }) => clock.pack()) }, 'trail-event')
    }

    hear({ r, c }, late = 0)
    {
        if(!this.run || r !== this.run.seed)
            return
        for(const news of readClocks(c))
            this.items.find(({ spec }) => spec.id === news[0])?.clock.merge(news, Number.isFinite(late) ? late : 0)
    }
}
