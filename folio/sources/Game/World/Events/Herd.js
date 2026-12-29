import { CROSSING, getAnimal, getGroups, getLength, getShore } from '../../../data/events.js'
import { Scene } from './Scene.js'

const STOPS = 5                 // Seconds they wait for a car in their way until that is no gap any more
const VERTICES = 1 + 6 * 36     // Of one pool, see addPool() in River.js

/**
 * Buffalo cross the trail to the water, group after group. They have no body a car could touch: whoever stands at the way waits while a car is on it, and whoever is on it
 * hurries over. The water stands lower in a dry year, and then more of them come
 */
export class Herd extends Scene
{
    constructor(...parameters)
    {
        super(...parameters)
        const { run: { seed }, spec: { ponds } } = this, land = this.game.worlds.getLand('safari')
        this.runners = land?.animals.runners.buffalo.slice(0, getGroups(seed).reduce((sum, n) => sum + n, 0)) ?? []
        this.ages = this.runners.map(() => - 1)
        this.beats = this.runners.map((_, i) => i * 1.7)
        this.isCrossed = null
        // The two pools beside the way
        const water = land?.group.children.find(({ geometry }) => geometry?.attributes.flow && geometry.attributes.deep)
        this.shore = getShore(seed, this.owner.hazards.rain)
        this.water = water?.geometry
        this.ponds = ponds
        this.fill(this.shore)
    }

    fill(rise)
    {
        if(!this.water)
            return
        const { position, deep } = this.water.attributes
        for(const i of this.ponds)
            for(let k = i * VERTICES; k < (i + 1) * VERTICES; k++)
            {
                position.array[k * 3 + 1] += rise
                deep.array[k] += rise
            }
        position.needsUpdate = deep.needsUpdate = true
    }

    enter(state)
    {
        if(state === 'idle')
        {
            this.ages.fill(- 1)
            this.isCrossed = null
        }
    }

    // Nothing of World/Hazards.js stands in for them meanwhile
    get isOut()
    {
        return this.clock.age >= 0 && this.isNear
    }

    step(delta)
    {
        const { clock, spec, run: { seed }, trail, ages } = this, { herd } = spec
        if(clock.age < 0)
            return
        const isBlocked = this.owner.isTaken(herd.metres - CROSSING.long, herd.metres + CROSSING.long) || trail.run.state === 'running' && Math.abs(trail.metres - herd.metres) < CROSSING.long && trail.aside < CROSSING.wide
        let isOn = false, isHeld = false
        for(let i = 0; i < ages.length; i++)
        {
            // Late to the drive: they are where they would be
            if(ages[i] < 0 || clock.age - ages[i] > 30)
                ages[i] = clock.age
            const { side, isGoing } = getAnimal(spec, seed, i, ages[i])
            const isNext = side > CROSSING.wide && side < CROSSING.wide + 6, isOver = Math.abs(side) <= CROSSING.wide
            isOn ||= isOver && isGoing
            isHeld ||= isNext && isGoing
            // Those that stood still make up for it later
            ages[i] = Math.min(getLength(spec), ages[i] + (isBlocked && isNext ? 0 : isBlocked && isOver ? delta * 1.9 : delta))
        }
        // Over their way, and none of them had to run
        if(this.isCrossed === null && trail.metres > herd.metres && trail.run.state === 'running' && !trail.isTowing)
        {
            this.isCrossed = !this.isPushed && clock.age < getLength(spec)
            this.isCrossed && this.owner.pay(spec, 'Waited for a gap')
        }
        if(trail.metres < herd.metres - CROSSING.long - 4)
        {
            this.isPushed = false
            this.held = 0
        }
        // Between two of them is fine. To stop there and let them stand is not
        this.held = (this.held ?? 0) + (isBlocked && isHeld ? delta : 0)
        if(isBlocked && (isOn || this.held > STOPS) && !this.isPushed && trail.metres < herd.metres + CROSSING.long && trail.metres > herd.metres - CROSSING.long)
        {
            this.isPushed = true
            trail.warn('Give them room', 'gust')
        }
    }

    draw(delta)
    {
        const { clock, spec, run: { seed }, runners, ages, beats, trail, game } = this, { herd } = spec, { x: ex, z: ez } = game.view.camera.position
        runners.forEach((runner, i) =>
        {
            const now = clock.age < 0 ? null : getAnimal(spec, seed, i, Math.max(0, ages[i]))
            if(!now || clock.age < 0)
                return void (runner.state = null)
            const { side, along, isGoing, part } = now, spot = this.getSpot(herd.metres + along, side), isSeen = Math.hypot(spot.x - ex, spot.z - ez) < 90, run = isGoing && part > 0 ? 1 : 0
            if(!isSeen)
                return void (runner.state = null)
            const state = runner.state ??= {}
            beats[i] += delta * (run ? herd.speed * 2.4 : 0)
            state.beat = beats[i] + Math.sin(game.ticker.elapsedScaled * 0.4 + i * 9) * 0.12 * (1 - run)
            state.x = spot.x
            state.z = spot.z
            state.y = spot.y + Math.abs(Math.sin(beats[i] * 0.5)) * 0.1 * run
            // To the left of the trail, and at the water the head goes down
            const goal = spot.angle + Math.PI / 2 + (run ? 0 : (i % 3 - 1) * 0.5)
            state.yaw = (state.yaw ?? goal) + Math.atan2(Math.sin(goal - (state.yaw ?? goal)), Math.cos(goal - (state.yaw ?? goal))) * Math.min(1, delta * 3)
            state.pitch = run ? Math.sin(beats[i] * 0.5) * 0.05 : part > 0.9 ? - 0.12 : - 0.03
            state.size = runner.size
            run && Math.random() < delta * 5 && game.world.effects.emit('dust', spot.x, spot.y + 0.3, spot.z, (Math.random() - 0.5) * 2, 1 + Math.random(), (Math.random() - 0.5) * 2, 1.5)
        })
        if(!this.isHeard && clock.state === 'cue' && clock.age > 1 && trail.metres > spec.at - 10 && trail.metres < spec.to)
        {
            this.isHeard = true
            trail.feel.wild.isOn !== false && trail.feel.wild.play('buffalo', 0.4, this.getSpot(herd.metres, herd.start))
        }
    }

    show(delta)
    {
        const was = this.wasNear
        super.show(delta)
        this.wasNear = this.isNear
        // Free for the others as soon as nobody is here
        if(was && !this.isNear)
            this.free()
    }

    free()
    {
        for(const runner of this.runners)
            runner.state = null
    }

    clear()
    {
        super.clear()
        this.free()
        this.fill(- this.shore)
    }
}
