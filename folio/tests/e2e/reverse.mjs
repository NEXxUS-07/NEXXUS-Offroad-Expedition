/**
 * Backwards, with the wheel turned, in and out of the gear, where cars were thrown into the air: from the seat and from outside. The drives
 * are rows of numbers that are the same every time. "at": those where it once happened, then as many others as asked for
 */
import assert from 'node:assert/strict'
import { open } from './kit.mjs'

const GEARS = [ 'R', 'R', 'A', 'R', 'L', 'R' ]
const chances = (seed) => { let s = seed * 7919 + 13; return () => (s = s * 16807 % 2147483647) / 2147483647 }

// Beside a post of the plank bridge the car was thrown over: 4.1 m/s upwards. Beside a bend of Safari the edge of the track hit it with 2.2 m/s in one step
const DRIVES = {
    peak: [ { car: 'runner', fps: 24, seed: 5, at: [ 575 ] }, { car: 's79', fps: 30, seed: 1, at: [ 1350 ], isSeat: true } ],
    safari: [ { car: 's79', fps: 40, seed: 4, at: [ 366 ], isSeat: true }, { car: 'ridge', fps: 60, seed: 12, at: [] } ],
    amazon: [ { car: 's79', fps: 30, seed: 8, at: [ 2196 ], isSeat: true }, { car: 's70', fps: 60, seed: 3, at: [] } ],
    redrock: [ { car: 'ridge', fps: 60, seed: 7, at: [], isSeat: true }, { car: 'runner', fps: 30, seed: 9, at: [] } ],
    japan: [ { car: 's79', fps: 60, seed: 11, at: [], isSeat: true }, { car: 's70', fps: 30, seed: 12, at: [] } ],
    deadzone: [ { car: 'ridge', fps: 30, seed: 6, at: [], isSeat: true }, { car: 's79', fps: 60, seed: 13, at: [] } ]
}

export const reverse = async (map, more = 3) =>
{
    const kit = await open(), { run, page } = kit, notes = []
    for(const { car, fps, seed, at: known, isSeat = false } of DRIVES[map])
    {
        // The clock is in the hand of the test from the second car on
        await run(([ map, car ]) => { const { trail } = game.world; test.pads = {}; trail.run && (trail.run.isOld = true); trail.start({ map, car, seed: 11, stage: 4, mode: 'explore' }) }, [ map, car ])
        for(let i = 0; i < 300 && !await run(() => { test.time && test.go(0.25); const { run } = game.world.trail; return run?.state === 'running' && !run.isOld }); i++)
            await page.waitForTimeout(100)
        await run((isSeat) => { const { chase } = game.view; for(let i = 0; i < 9 && (chase.carView === 'interior') !== isSeat; i++) chase.toggle() }, isSeat)
        await run(() =>
        {
            const { trail } = game.world, { body } = game.physicalVehicle.chassis.physical
            test.hold()
            const { car } = game.physicalVehicle, { feel } = car
            // How much shorter one step makes a spring, beyond the way the car itself went
            car.feel = function(wheel, ...rest)
            {
                const from = Math.min(wheel.length, wheel.rest), way = Math.hypot(this.speed.x, this.speed.y, this.speed.z) + Math.hypot(this.turning.x, this.turning.y, this.turning.z) * 2.2
                feel.call(this, wheel, ...rest)
                test.jump = Math.max(test.jump ?? 0, from - wheel.length - way * game.ticker.deltaScaled * 2.9)
            }
            const keep = trail.constructor.prototype.keep
            trail.keep = function()
            {
                const { x, y, z } = body.linvel()
                keep.call(this)
                const now = body.linvel()
                test.shove = Math.max(test.shove ?? 0, Math.hypot(now.x - x, now.y - y, now.z - z))
            }
        })
        const length = await run(() => game.world.trail.points.length * 3), chance = chances(seed), left = [ ...known ]
        let others = 0, jump = 0, up = 0, shove = 0, longest = 0, back = 0
        for(let n = 0; n < 99 && (left.length || others < more); n++)
        {
            const at = Math.round(20 + chance() * (length - 90))
            const plan = Array.from({ length: 9 }, () => ({ gear: GEARS[Math.floor(chance() * 6)], go: chance() < 0.15 ? 0 : 0.4 + chance() * 0.6, steer: chance() * 2 - 1, time: 0.4 + chance() * 1.8, brake: chance() < 0.2 ? 1 : 0 }))
            const off = (chance() - 0.5) * 5, isKnown = left.includes(at)
            if(isKnown)
                left.splice(left.indexOf(at), 1)
            else if(++others > more)
                continue
            const seen = await run(([ at, plan, off, fps ]) =>
            {
                const { trail } = game.world, vehicle = game.physicalVehicle, { car } = vehicle, { body } = vehicle.chassis.physical, seen = { up: 0, longest: 0, back: 0, isFine: true }
                trail.hazards.events = []
                trail.hazards.clear()
                Object.assign(trail, { fuel: 1, damage: 0 })
                trail.corners.fill(0)
                const { x, z, angle } = trail.getPlace(at, off)
                vehicle.moveTo({ x, y: game.terrain.getHeight(x, z) + 1.5, z, clone() { return { x: this.x, y: this.y, z: this.z } } }, angle)
                trail.settle()
                trail.box.reset()
                Object.assign(trail, { index: Math.floor(at / 3), metres: at, gear: 'A' })
                test.pads = {}
                const go = (seconds, look) =>
                {
                    for(let i = 0; i < Math.round(seconds * fps); i++)
                    {
                        test.time += 1000 / fps
                        game.ticker.update(test.time)
                        look?.()
                    }
                }
                go(1.5)
                test.shove = test.jump = 0
                for(const { gear, go: gas, steer, brake, time } of plan)
                {
                    test.pads = { go: gas, steer, brake }
                    trail.gear = gear
                    go(time, () =>
                    {
                        const { y } = body.linvel()
                        seen.up = Math.max(seen.up, y)
                        seen.longest = Math.max(seen.longest, ...car.items.map(({ length }) => length))
                        seen.back = Math.min(seen.back, vehicle.forwardSpeed)
                        seen.isFine &&= Number.isFinite(y + car.items[0].length)
                    })
                }
                return { ...seen, shove: test.shove, jump: test.jump, state: trail.run?.state }
            }, [ at, plan, off, fps ])
            const what = `${map} ${car} at ${at}: ${JSON.stringify(seen)}`
            assert.ok(seen.isFine && seen.state === 'running', what)
            // A metre and a half a second is what a wheel gives that climbs a stone. Faster upwards is a throw
            assert.ok(seen.up < 2.8, `Thrown up, ${what}`)
            assert.ok(seen.shove < 1.3, `Hit by the edge of the track, ${what}`)
            assert.ok(seen.longest < 2.2, `A spring without an end, ${what}`)
            // A spring that is loaded all at once by a post beside a slow tyre is what threw the cars
            assert.ok(seen.jump < 0.06, `A spring jumps, ${what}`)
            jump = Math.max(jump, seen.jump)
            up = Math.max(up, seen.up)
            shove = Math.max(shove, seen.shove)
            longest = Math.max(longest, seen.longest)
            back = Math.min(back, seen.back)
        }
        assert.deepEqual(left, [], 'The known drives are not in the row any more')
        assert.ok(back < - 0.8, `${map} ${car}: hardly drove backwards, ${back}`)
        notes.push(`${car}${isSeat ? ' from the seat' : ''}: up ${up.toFixed(1)}, edge ${shove.toFixed(1)}, spring ${jump.toFixed(2)} m, back ${(- back * 7.2).toFixed(0)} km/h`)
    }
    kit.note = notes.join('; ')
    return kit
}
