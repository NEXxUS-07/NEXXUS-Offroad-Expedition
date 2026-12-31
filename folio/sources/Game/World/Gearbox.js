import { UNIT } from '../../data/clock.js'
import { clamp, lerp } from '../utilities/maths.js'
import { getModel } from '../../data/engine.js'
import { Drivetrain, getPush } from './Drivetrain.js'

/**
 * Six gears. The first four, reverse and the 2.49 of the transfer case are those of the H150F box in the Land Cruiser 78 (4.529, 2.464, 1.490,
 * 1.000, reverse 4.313, low 2.488). No such box has six: the fifth and the sixth are a calibration of this game, and so is what a car has in
 * "gears" of data/cars.js. AXLE is made for "topHigh" 0.9 and 2.4 m of tyre: see getAxle() and getTransfer() for each car
 */
export const RATIOS = [ 4.53, 2.46, 1.49, 1, 0.83, 0.67 ]
const REVERSE = 4.31, AXLE = 4.1, LOW = 2.49
const TYRE = 2.4                    // Metres in one turn
const IDLE = 700, FULL = 4000, LIMIT = 4300     // Turns of the engine in a minute
// For the dial: where the engine idles, has all its power and is held by its governor
export const LIMITS = { idle: IDLE, full: FULL, limit: LIMIT }
// How many gears each place of the lever uses. In "L-" it stays in the first: the engine holds the car downhill
const PLACES = { A: 6, 'L+': 3, L: 2, 'L-': 1, R: 1, N: 0 }
// The most it gains, in parts of the weight, in each gear
const GAINS = [ 0.15, 0.1, 0.065, 0.045, 0.036, 0.03 ]
// When it changes. Turns of the engine in a minute, seconds, and pull in parts of the weight
const SHIFT = { up: 0.28, down: 0.24, rest: 0.5, again: 0.3 }
const EARLY = 1900, LATE = 3600     // Where the next gear goes in with a light foot, and with the foot down
const SAFE = 4100                   // No lower gear that would turn the engine faster than this
const KICK = 3300                   // The foot to the floor: the lowest gear that stays below
const DOWNHILL = 0.06               // Steeper than this and without gas it keeps a low gear
const GRADE = 0.2                   // Steeper than this low range wants more in hand before it changes up
const OVER = LIMIT + 300            // Only a hill turns it that fast: the governor has no say in it
const AIR = 0.00145                 // As in Physics/CarPhysics.js
const KMH = 7.2                     // A second of the physics is two of them
const ENGINE = 0.15                 // What a turning engine without gas holds back in the first gear, in parts of the weight
// The transfer case has more than any tyre holds: too much foot spins the wheels
const SLOW = 5                      // The slowest of the walking speeds, km/h: from here up the box lets nobody into reverse or low range
const HOLD = 0.14, LEAVE = 0.165      // The automatic brake holds up to 8 degrees, and lets go over 9.5
const BRAKED = 0.3                  // Seconds on the brake, or it was only a touch
const CLOSES = 0.12, OPENS = 0.25   // Seconds it takes to close and to open
const AGAIN = 0.5                   // Seconds before it may close again after it let go
const CLIMB = 1                     // Seconds it waits for the engine on a hill, at most
const CARRIED = 0.5                 // Of its weight on the wheels, before the brake can hold it
const CREEP = 0.055                 // What an idling engine pushes through the converter, in parts of the weight
// One engine for all places of the lever: they differ in the gears they use, not in torque.
const HIGH_PULL = 1.3
const DRINK = 12                    // Of the fuel at full load in low range, for the tank

/**
 * Engine, torque converter, automatic gearbox and transfer case of a car. The foot asks, the box gives what this gear can: a low
 * one pulls more and ends sooner. Without gas the engine holds the car back, in neutral nothing does.
 */
export class Gearbox
{
    constructor(trail)
    {
        this.trail = trail
        this.train = getModel() === 'torque' ? new Drivetrain() : null
        this.reset()
    }

    reset()
    {
        this.gear = 0
        this.rpm = IDLE
        this.kmh = 0            // For the dial
        this.last = this.gained = this.shifting = 0
        this.time = 1               // How long this change takes
        this.from = this.to = null  // The gears of a change: "gear" is the one that is in
        this.foot = this.kick = this.over = 0
        this.isOver = false         // A hill turns the engine faster than its governor would
        this.below = 0              // The speed that lets in what the lever waits for, km/h
        this.most = this.goal = this.gain = this.back = this.flow = 0
        this.rest = 0
        this.pedal = this.raw = 0
        // What is really in, not where the lever is: see engage()
        this.place = this.trail.gear
        this.isLow = this.place[0] === 'L'
        this.waits = null
        this.reach = HOLD           // How steep it may be where it holds now
        this.isHeld = false         // The automatic brake of a car that stands: only when its wheels carry it
        this.isParked = true        // Just placed here: it closes with the first good stand, without waiting
        this.isCoupled = this.isTooSteep = this.wasBraking = false
        this.grasp = 0              // How far that brake is closed, 0 to 1
        this.braked = 0             // Seconds the driver has been braking
        this.open = 0               // Seconds it stays open after it let go
        this.start = 0              // Seconds it waits for the engine on a hill
        this.idle = 0
        this.train?.reset()
    }

    /**
     * The lever asks, the box decides. Reverse goes in when the car hardly rolls forward, and a forward gear when it hardly rolls back:
     * until then nothing is in. The transfer case changes its range only below a walking pace: until then the old one stays.
     * Reverse has the range that was in before. Three things are kept apart: "trail.gear" is where the lever is, "place" what the box works in,
     * and "gear" what is really in. "count" is the highest gear of that place, "waits" what is asked for and can't be done yet:
     * the way, the range, or a gear that would turn the engine too fast
     */
    engage(speed)
    {
        const { gear } = this.trail, kmh = speed * KMH, isBack = gear === 'R'
        const isLow = gear === 'A' ? false : gear[0] === 'L' ? true : this.isLow
        this.waits = null
        let place = gear
        // One that is in already stays in: on a hill the engine goes on pushing against the car that rolls back
        const isIn = this.place !== 'N' && (this.place === 'R') === isBack
        if(gear !== 'N' && !isIn && (isBack ? kmh > SLOW : kmh < - SLOW))
        {
            place = 'N'
            this.waits = 'way'
        }
        else if(isLow !== this.isLow && Math.abs(kmh) > SLOW)
        {
            place = this.place === 'R' ? 'N' : this.place
            this.waits = 'range'
        }
        else if(isLow !== this.isLow)
        {
            this.isLow = isLow
            this.stop(0.45)
            this.trail.feel.wild.gear(true)
        }
        if(place === this.place)
            return
        // The other way round everything turns: a moment without drive, and the clunk of the gears
        if(place === 'R' || this.place === 'R')
        {
            this.stop(Math.max(this.shifting, 0.35))
            this.gear = 0
        }
        // Back from neutral: the gear for this speed. The first one at 60 km/h would take the engine apart
        else if(this.place === 'N')
        {
            this.stop(0.3)
            this.gear = this.getFitting(Math.max(0, kmh), 3000, PLACES.A - 1)
        }
        else if(place === 'N')
            this.stop(0)
        this.place = place
    }

    // Nothing changes any more: what was on its way in is forgotten
    stop(seconds)
    {
        this.from = this.to = null
        this.shifting = this.time = seconds
    }

    // The lowest gear that turns the engine no faster than "rpm" at this speed, up to "most"
    getFitting(kmh, rpm, most)
    {
        let gear = 0
        while(gear < most && this.getTurns(gear, kmh) > rpm)
            gear++
        return gear
    }

    // Picked in the options
    get isWanted()
    {
        return this.trail.assists.hold
    }

    // The axles belong to the high range, whatever is left of the low one to the transfer case
    getAxle()
    {
        return AXLE * 0.9 / (this.settings.topHigh ?? 0.9)
    }

    getTransfer()
    {
        return LOW * AXLE * 0.4 / (this.settings.topLow ?? 0.4) / this.getAxle()
    }

    // Turns of the engine for one of the wheel
    getRatio(gear, isBack = false)
    {
        return (isBack ? REVERSE : (this.settings.gears ?? RATIOS)[gear]) * this.getAxle() * (this.isLow ? this.getTransfer() : 1)
    }

    getTurns(gear, kmh, isBack = false)
    {
        return kmh * 1000 / 60 / TYRE * this.getRatio(gear, isBack)
    }

    getSpeed(ratio, rpm = FULL)
    {
        return rpm / ratio * TYRE * 60 / 1000
    }

    // How many gears are used in this place of the lever
    get count()
    {
        return PLACES[this.place] ?? 0
    }

    // Where this place of the lever ends, km/h
    get top()
    {
        const { place, isFree } = this
        if(place === 'N' || !this.settings)
            return 0
        const top = this.getSpeed(this.getRatio(PLACES[place] - 1, place === 'R'))
        // Backwards nobody drives fast, and the crawler is for control: its foot ends at three quarters
        return place === 'A' ? Math.min(top, isFree ? 85 : 66) : place === 'R' ? Math.min(top, isFree ? 25 : 18) : place === 'L-' ? top * 0.75 : top
    }

    getTorque(rpm)
    {
        return rpm < 3000 ? 1 : rpm < FULL ? lerp(1, 0.8, (rpm - 3000) / (FULL - 3000)) : lerp(0.8, 0, clamp((rpm - FULL) / (LIMIT - FULL), 0, 1))
    }

    /**
     * "gas" is the foot, - 1 to 1, "wheel" the speed at the tyres: a wheel that spins turns the engine too. Leaves what CarPhysics.js
     * needs: the speed the foot asks for ("goal"), how fast it gets there ("gain"), and the most the engine pushes or holds back, both
     * in parts of the weight
     */
    update(delta, { gas, wheel, load, settings, isFree = false, isOpen = false, isRunning = true, weak = 1, share = 0, slope = 0, support = 1, mass = 2.5, isUpright = true, isUnattended = false, isLet = false, limit = HOLD, push = Infinity })
    {
        const { physicalVehicle: vehicle, player } = this.trail.game
        this.settings = settings
        this.isFree = isFree
        const speed = vehicle.forwardSpeed
        this.engage(speed)
        // The gear says which way, never the foot
        const isBack = this.place === 'R', way = isBack ? - 1 : 1, foot = gas * way > 0 ? Math.abs(gas) : 0, kmh = Math.abs(speed) * KMH
        // The way the gear goes. A car that rolls back on a hill has made none: the next gear would only let it go faster
        const progress = Math.max(0, speed * way) * KMH
        this.kmh += (kmh - this.kmh) * Math.min(1, delta * 14)
        if(delta > 0)
            this.gained += (clamp((speed - this.last) * way / (delta * 2 * UNIT * UNIT) / 9.81, - 1, 1) - this.gained) * Math.min(1, delta * 6)
        this.last = speed

        const { isLow } = this, count = isBack ? 1 : PLACES[this.place] || 1, isForward = !isBack && this.place !== 'N'
        const strength = (settings.nm ? getPush(settings.nm, RATIOS[0] * this.getAxle(), mass) : settings.high * HIGH_PULL) * (isLow ? this.getTransfer() : 1)
        const turnsAt = (gear, at) => this.getTurns(gear, at, isBack)
        settings.nm && this.train?.build(settings.nm, settings.engine ?? mass)
        this.advance(delta)
        // The foot goes down quickly
        this.kick = foot > 0.85 && this.foot < 0.85 ? 0.4 : foot < 0.6 ? 0 : Math.max(0, this.kick - delta)
        this.foot += (foot - this.foot) * Math.min(1, delta * 12)
        this.below = 0
        if(isForward)
        {
            const isAsked = this.shifting === 0 && this.pick({ count, foot, kmh, progress, slope: slope * way, load, weak, mass, strength, delta, isDriven: vehicle.wheels.inContactCount > 1 })
            if(isAsked !== false && isAsked !== this.gear)
                this.change(isAsked)
            // What the lever asks for is not in yet
            if(this.gear > count - 1 && !this.waits)
            {
                this.waits = 'gear'
                this.below = this.getSpeed(this.getRatio(count - 1), SAFE)
            }
        }

        const ratio = this.getEased(isBack), locked = turnsAt(this.gear, Math.max(0, wheel * way) * KMH)        // Wheels that turn the wrong way: the converter slips, with all of its pull
        const isGeared = this.isCoupled = this.place !== 'N' && isRunning, cut = this.shifting > 0 ? 0.45 : 1, step = isBack ? REVERSE : (settings.gears ?? RATIOS)[this.gear]
        this.most = isGeared ? strength * weak * step / RATIOS[0] * this.getTorque(locked) * cut : 0
        const { top } = this
        this.goal = isGeared && foot > 0.02 ? way * Math.max(foot * 0.9, top * foot) / KMH : 0
        // Off the brake and without gas an automatic creeps, at the speed of the idling engine. Stopped with the brake it stays, as with
        // the foot left on it, and a driver who does nothing brakes after a while
        const isBraking = player.braking > 0.05 || vehicle.handbrake
        const isStanding = vehicle.wheels.inContactCount > 1 && support > CARRIED, isAir = vehicle.wheels.inContactCount === 0 || support < 0.05
        this.idle = foot > 0.02 || !isGeared || isAir ? 0 : this.idle + delta
        this.hold(delta, { foot, way, kmh, slope, isBraking, isStanding, isAir: isAir || !isUpright, isUnattended, isLet, limit, push })
        const { isWanted } = this
        const isCreeping = isGeared && foot <= 0.02 && !isBraking && !this.isHeld && kmh < 8 && !(isWanted && this.idle > 4)
        if(isCreeping)
        {
            this.goal = way * this.getSpeed(ratio, IDLE) / KMH
            this.most = Math.min(this.most, CREEP * ratio / RATIOS[0] / AXLE)
        }
        this.gain = GAINS[this.gear] * (isLow ? 0.9 : isBack ? 0.75 : 1) * (isFree ? 1.25 : 1) * lerp(0.5, 1, foot) * lerp(2.2, 1, clamp(kmh / 14, 0, 1))
        // The other way round: the wheels turn the engine, and a low gear makes that heavy
        this.back = isGeared ? ENGINE * ratio / RATIOS[0] / AXLE * lerp(0.55, 1, clamp(locked / FULL, 0, 1)) + (isLow ? 0 : isFree ? 0.03 : 0.05) : 0

        if(this.train)
        {
            this.train.set({
                foot: isGeared ? foot : isRunning ? Math.max(0, this.raw ?? 0) : 0, ratio, way, isCoupled: isGeared && !isOpen, isRunning, mass, weak, isTurbo: !!settings.turbo, isBraking,
                isShifting: this.shifting > 0, match: this.isLower ? turnsAt(this.to ?? this.gear, Math.max(0, wheel * way) * KMH) : 0, isStill: isWanted && this.idle > 4 && kmh < 8, isLow, end: isGeared ? top : Infinity, extra: isLow ? 0 : isFree ? 0.03 : 0.05
            })
            // A hill, not the foot: only the brake or a taller gear helps
            const isFast = isGeared && this.train.rpm > OVER
            this.over = isFast ? this.over + delta : 0
            this.isOver = this.over > 0.25
            return
        }

        // The converter slips below its own speed. In the air or in mud the wheels run away, and the engine with them
        const pedal = this.pedal = isGeared ? foot : isRunning ? Math.max(0, this.raw ?? 0) : 0
        const turns = !isRunning ? 0 : isGeared ? Math.max(IDLE, locked, IDLE + pedal * (player.braking ? 400 : 700 + share * 900)) : IDLE + pedal * 3300
        this.rpm += (Math.min(turns, LIMIT) - this.rpm) * Math.min(1, delta * (this.shifting > 0 ? 14 : 8))

        // Diesel, in litres an hour: an idling engine sips, a working one drinks by its turns and by how hard it pushes
        this.flow = isRunning ? 0.9 + this.rpm / FULL * (1 + (isGeared ? foot > 0.02 ? share * (this.place === 'L+' ? 25 : 17) : 0 : pedal * 3)) : 0
    }

    /**
     * The automatic brake, not the parking brake of CarKit.js. It takes over from a driver who braked to a stop, from a car that was just
     * placed, and from one nobody looks after: a menu is open or the connection is gone. Gas that is let go and an engine that stalls are no
     * reason. Neutral opens it always. It is only a brake: what the tyres don't hold slides, and a car that slides has it no more.
     * Who lets out the line at the back wants to go down on it ("isLet"): that opens it too.
     * On a hill it waits until the engine carries the car, then it opens softly
     */
    hold(delta, { foot, way, kmh, slope, isBraking, isStanding, isAir, isUnattended, isLet, limit, push })
    {
        const steep = Math.abs(slope), wasTooSteep = this.isTooSteep, isDeliberate = this.braked >= BRAKED
        // Where the driver braked, as steep as the ground carries. By itself never more than a parked car needs
        const most = isDeliberate ? Math.max(HOLD, limit) : HOLD
        this.reach = this.isHeld ? this.reach : most
        this.isTooSteep = false
        this.open = Math.max(0, this.open - delta)
        this.braked = isBraking && !isAir ? this.braked + delta : 0
        // In the air there is nothing to hold, and the landing begins anew
        if(this.place === 'N' || !this.isWanted || kmh > 4 || isAir || isLet)
            this.isHeld = false
        else if(foot > 0.02)
        {
            this.start = this.isHeld ? this.start + delta : 0
            if(this.isHeld && !(slope * way > 0.04 && push < slope * way && this.start < CLIMB))
            {
                this.isHeld = false
                this.open = AGAIN
            }
        }
        // Nobody looks after it: then out of the creeping of the idling engine too
        else if(kmh < (isUnattended ? 3.5 : 1.2) && this.open === 0 && (isDeliberate || this.isParked || isUnattended) && isStanding && steep < most)
            this.isHeld = true
        else if(steep > this.reach * LEAVE / HOLD)
        {
            this.isTooSteep = isStanding && !isBraking && kmh > 0.4 && kmh < 4 && (this.isHeld || wasTooSteep || this.wasBraking)
            this.isHeld = false
        }
        this.wasBraking = isBraking && !isAir
        if(foot > 0.02 || kmh > 4 || this.isHeld)
            this.isParked = false
        this.grasp = clamp(this.grasp + (this.isHeld ? delta / CLOSES : - delta / OPENS), 0, 1)
    }

    // The driver takes the parking brake off: with the foot on the gas this one stands in until the engine carries the car
    take(isStarting)
    {
        this.isHeld = isStarting && this.isWanted && this.place !== 'N'
        this.grasp = this.isHeld ? 1 : this.grasp
        this.open = this.isHeld ? 0 : AGAIN
        this.braked = this.start = 0
    }

    // After the small steps of the physics: what the engine really did, for the dials, the sound and the tank
    settle(delta, wind)
    {
        const { train } = this
        if(!train)
            return
        train.warm(delta, wind)
        if(!train.check())
            this.trail.game.core?.errors.add('engine', 'Its numbers were none, started again')
        this.rpm = train.rpm
        this.pedal = train.gear.foot
        this.flow = train.gear.isRunning ? 0.9 + train.rpm / FULL * (1 + (this.isCoupled ? this.pedal > 0.02 ? train.fuel * (this.isLow ? DRINK : 11) : 0 : this.pedal * 3)) : 0
    }

    /**
     * Which gear goes in now, false for the one that is in. By the speed of the car and not of its wheels: one that spins changes nothing up
     */
    pick({ count, foot, kmh, progress, slope, load, weak, mass, strength, delta, isDriven })
    {
        const { gear } = this, turns = (at) => this.getTurns(at, progress), now = turns(gear), falls = (at) => this.getTurns(at, kmh)
        this.rest -= delta
        // Out of this place of the lever: down as far as the engine can follow, one or more at once, and never beyond
        if(gear > count - 1)
        {
            const next = Math.max(count - 1, this.getFitting(kmh, SAFE, gear))
            return next < gear && next
        }
        if(!isDriven)
            return false
        // At the end of its speed most of the pedal is for nothing: it takes the tall gears, as with a light foot
        const isCruising = progress > this.top - 3 && !this.isLow, eager = isCruising ? 0.15 : foot
        const isCoasting = foot < 0.1, isDown = isCoasting && slope < - DOWNHILL
        if(this.kick > 0 && gear > 0)
        {
            const next = this.getFitting(kmh, KICK, gear)
            if(next < gear)
                return next
        }
        // Low range holds the car with the gear it has. The high one can't: its engine is spared, without waiting
        if(isDown && !this.isLow && gear < count - 1 && now > LIMIT + 200)
            return gear + 1
        if(this.rest > 0)
            return false
        // What is left at the tyres in another gear with this foot, after the air has had its part
        const air = AIR * 2.5 / mass * (progress / KMH) ** 2 / 9.81
        const left = (at) => (this.train ? this.train.getPull(this.getRatio(at), turns(at), { mass, weak, isLow: this.isLow }) : strength * weak * (this.settings.gears ?? RATIOS)[at] / RATIOS[0] * this.getTorque(turns(at)))
            * Math.min(1, foot * 1.15) - load - air
        if(gear < count - 1)
        {
            const next = turns(gear + 1), spare = this.isLow ? slope > GRADE ? 0.12 : 0.03 : 0.008
            if(!isDown && now > (isCruising ? 1500 : lerp(EARLY, LATE, foot)) && next > lerp(1100, 1500, eager) && (isCoasting || left(gear + 1) > spare))
                return gear + 1
        }
        if(gear > 0)
        {
            const lower = falls(gear - 1)
            // Slower and slower: more than one at once when the car is braked
            if(now < lerp(950, 1500, eager) && lower < SAFE)
            {
                let next = gear - 1
                while(next > 0 && turns(next) < 950)
                    next--
                return next
            }
            // The hill is too much for this gear, or the car runs away down one
            if(foot > 0.1 && this.gained < - 0.01 && left(gear) < 0 && lower < lerp(2600, 3400, foot))
                return gear - 1
            if(isDown && this.gained > 0.005 && lower < 3500)
                return gear - 1
        }
        return false
    }

    change(to)
    {
        this.from = this.gear
        this.to = to
        this.isLower = to < this.gear
        this.shifting = this.time = this.isLower ? SHIFT.down : SHIFT.up
        // From the end of this one on
        this.rest = this.isLower ? SHIFT.again : SHIFT.rest
    }

    // One clutch opens while the other closes: half way the next gear is in
    advance(delta)
    {
        this.shifting = Math.max(0, this.shifting - delta)
        if(this.to !== null && this.shifting <= this.time / 2)
        {
            this.gear = this.to
            this.to = null
        }
        if(this.shifting === 0)
            this.from = null
    }

    getEased(isBack)
    {
        const { from, to, gear } = this
        if(from === null || isBack)
            return this.getRatio(gear, isBack)
        const share = clamp(1 - this.shifting / this.time, 0, 1), soft = share * share * (3 - 2 * share)
        return this.getRatio(from) ** (1 - soft) * this.getRatio(to ?? gear) ** soft
    }
}
