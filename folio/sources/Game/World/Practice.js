import { MAPS, getWhole } from '../../data/offroad.js'
import { advise, getMeter, getObstacles, isBetter, measure, rate, readStore } from '../../data/practice.js'

const KEY = 'ride-practice'

/**
 * One obstacle alone, again and again: the same place, a whole car, a full tank, the same tyres and ground nobody has driven on. It is a drive
 * of World/Trail.js with "drill", and leaves nothing behind but its own best and last try: no stars, times, coins, missions or friends
 */
export class Practice
{
    constructor(trail)
    {
        this.trail = trail
        this.game = trail.game
        let saved = null
        try { saved = JSON.parse(localStorage.getItem(KEY)) } catch(error) { this.game.core.errors.add('practice', error) }
        this.store = readStore(saved)
    }

    // "one" from getObstacles()
    start(map, one)
    {
        const { party, worlds } = this.game, { trail } = this
        if(party?.isOn || trail.run && !trail.run.drill)
            return false
        // The exercise before is over: as long as it is there no other drive can begin
        if(trail.run && !trail.isTowing && !worlds.isMoving)
            trail.stop()
        if(!worlds.canMove)
            return false
        this.map = map
        this.next = null
        return trail.start({ map, stage: getWhole(map), mode: 'explore', isNight: false, isPractice: false, seed: 1, drill: one })
    }

    // The land is there and the car stands before it. The short countdown of the trail goes on: its end gives the car to the driver
    begin()
    {
        document.documentElement.classList.add('is-drill')
        this.trail.set('placeName', this.trail.run.drill.lesson ? 'Academy' : 'Practice')
        this.trail.set('leftName', 'Finish')
        this.clean()
        this.trail.academy.begin()
    }

    // All of the car and of the ground as in the first try
    clean()
    {
        const { trail } = this, { run, box } = trail, { car } = this.game.physicalVehicle
        trail.fuel = 1
        trail.damage = 0
        trail.taken = { steer: 0, axle: 0, engine: 0 }
        trail.corners = [ 0, 0, 0, 0 ]
        trail.winch.charge = trail.other.charge = 1
        box.reset()
        box.train?.cool(MAPS[run.map].air)
        trail.setTyres()
        car.clearGround()
        trail.marks.clear()
        trail.aids.count?.reset()
        run.winchLine = null
        Object.assign(run, { time: 0, hurt: 0, towed: 0, winches: 0, lost: 0, over: 0, dry: 0, kits: 1, patches: 2, cans: 1, pour: 0, used: 0, saved: [] })
        this.meter = getMeter()
        this.result = null
    }

    // At once, without the picture of the trail. Called by the way back to the start, see Trail.getRespawn()
    reset()
    {
        const { trail } = this, { run } = trail
        run.keep = trail.metres = run.from + 1
        trail.index = Math.floor(trail.metres / 3)
        // What was set by hand stays: the pressure, the gear and the locks are what somebody wants to try
        this.clean()
        run.state = 'running'
        this.game.welcome.card.hide()
        run.drill.lesson && trail.academy.begin(true)
    }

    again()
    {
        const { trail } = this
        if(!trail.run?.drill || trail.isTowing)
            return
        trail.release(true)
        trail.isTowing = true
        this.game.player.respawn()
    }

    update(delta)
    {
        const { trail, game } = this, { car, xzSpeed } = game.physicalVehicle
        if(game.party?.isOn)
            return trail.stop()
        measure(this.meter, { delta, metres: trail.metres, slip: car.slip, wheels: car.items.filter(wheel => wheel.inContact).length, gear: trail.gear === 'A' ? trail.isLow ? 'A low' : 'A' : trail.gear, locks: trail.locks, speed: xzSpeed })
    }

    finish()
    {
        // Around it is through, but not the line
        if(this.trail.run.drill.isWinch && this.trail.run.winchLine !== 'done')
            return this.tell(false, 'the easy way around')
        this.end(true)
        this.game.audio.groups.get('fanfare')?.play()
        this.game.haptics?.play('win')
        this.tell(true)
    }

    // Rolled over, out of the way, or R was pressed. By hand it is the next try at once
    fail(reason)
    {
        const { trail } = this
        if(trail.run.drill.lesson)
            return trail.academy.fail()
        if(!reason || !this.meter.isOn)
            return this.again()
        trail.run.state = 'done'
        trail.release(true)
        this.tell(false, reason)
    }

    tell(isDone, reason = null)
    {
        const { trail, game } = this, { run } = trail, { name } = run.drill, { map } = this
        const result = this.result = rate(this.meter, { hurt: run.hurt, winches: run.winches, flats: trail.repair.flats.length, isDone, isWinch: !!run.drill.isWinch })
        const known = this.store[map][name] ?? { best: null, last: null, tries: 0 }, { best, last } = known, isBest = isBetter(result, best)
        this.store[map][name] = { best: isBest ? result : best, last: result, tries: known.tries + 1 }
        this.save()
        const list = getObstacles(map), next = list[list.findIndex(one => one.name === name) + 1]
        const than = best && isDone ? isBest ? ', your best' : `, best ${best.clean} %` : ''
        const before = last ? ` Last time ${last.isDone ? `${last.clean} %${last.clock ? `, ${last.time.toFixed(1)} s` : ''}` : 'not through'}.` : ''
        const facts = [ `${result.time.toFixed(1)} s`, `wheelspin ${result.spin} %`, `grip ${result.grip} %`, `damage ${result.harm} %`, `gear ${result.gear}`, ...result.back ? [ `rolled back ${result.back}×` ] : [], ...result.winches ? [ `winch ${result.winches}×` ] : [] ]
        game.welcome.card.show({
            title: isDone ? `${name}: ${result.clean} % clean${than}` : `${name}: ${reason}`,
            text: `${facts.join(' · ')}.${before} ${advise(name, result)}`,
            acts: [ [ 'Again', () => { this.again() } ], ...next ? [ [ `Next: ${next.name}`, () => { this.start(map, next) } ] ] : [], [ 'All obstacles', () => { this.choose(map) } ], [ 'Finish', () => { this.leave() } ] ],
            close: () => { this.leave() }
        })
    }

    save()
    {
        if(this.game.quality.isTest)
            return
        try { localStorage.setItem(KEY, JSON.stringify(this.store)) } catch(error) { this.game.core.errors.add('practice', error) }
    }

    async choose(map = 'peak') { (await import('./PracticePanel.js')).PracticePanel.show(map) }

    leave()
    {
        this.trail.run?.drill && this.trail.stop()
        this.game.player.respawn('headquarters')
    }

    // The drive is over, however
    end(isFinished = false)
    {
        if(isFinished || !document.documentElement.classList.contains('is-drill'))
            return
        document.documentElement.classList.remove('is-drill')
        this.game.welcome?.card.hide()
    }
}
