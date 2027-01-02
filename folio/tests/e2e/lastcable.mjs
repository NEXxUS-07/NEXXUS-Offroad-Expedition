import assert from 'node:assert/strict'
import { open } from './kit.mjs'

/**
 * Extreme on Japan and in the Dead Zone with real driving: every ledge stops the tyres and lets the cable up, the tree turns only when it is pulled, and the winch at
 * the back holds the car on the slides. "cars" one after the other, "sites": 0 or 1 for every other ledge
 */
export const lastcable = async (cars, sites = null, map = 'japan') =>
{
    const kit = await open(), { run, problems } = kit, notes = []
    await kit.trail(map, { mode: 'extreme', isPractice: true })
    const count = await run(() =>
    {
        test.hold()
        const { trail } = game.world, v = game.physicalVehicle, { course } = trail.extreme
        trail.hazards.update = () => {}
        trail.hazards.rain = trail.hazards.wet = 0.4
        window.place = (car, metres, side = 0) =>
        {
            trail.truck.setLook(car, 0)
            trail.truck.set(true)
            trail.release(true)
            v.car.clearGround()
            v.car.items.forEach((wheel) => { wheel.isFlat = false })
            Object.assign(trail, { damage: 0, taken: { steer: 0, axle: 0, engine: 0 }, corners: [ 0, 0, 0, 0 ], fuel: 1, locks: 3, metres, index: Math.floor(metres / 3) })
            Object.assign(trail.run, { patches: 2, over: 0, astray: 0 })
            trail.psi = trail.goal = 8.5
            trail.setTyres()
            trail.setGear('L-')
            trail.winch.charge = trail.other.charge = 1
            // A car that was just started has its parking brake on, until somebody presses the gas
            trail.kit.park(false)
            test.pads = {}
            trail.put(trail.getPlace(metres, side))
            test.go(1)
        }
        // Up one ledge, 0.1 seconds at a time, on the best of three lanes without the cable
        window.climb = (car, { at, post }, isCable) =>
        {
            let best = { far: 0 }
            for(const side of isCable ? [ 0.6 ] : [ - 1.6, 0, 1.6 ])
            {
                place(car, at - 16, side)
                let far = 0, time = 0, hooks = 0, still = 0
                const seat = trail.anchors.filter(([ metres ]) => metres === post).at(- 1)
                // Six seconds with spinning wheels and not a hand's breadth further: it stands
                for(; time < (isCable ? 60 : 16) && far < at + 6 && (isCable || still < 6); time += 0.1)
                {
                    const { metres } = trail, { x, z } = v.position, goal = trail.getPlace(metres + 5, side), turn = Math.atan2(v.forward.z, v.forward.x) - Math.atan2(goal.z - z, goal.x - x)
                    if(isCable)
                    {
                        if(!trail.winch.isOn && Math.hypot(seat[1] - x, seat[2] - z) < 21 && metres < post - 5)
                        {
                            trail.pull({ x: seat[1], y: game.terrain.getHeight(seat[1], seat[2]) + 1.2, z: seat[2] })
                            hooks += trail.winch.isOn
                        }
                        trail.winch.reel = trail.winch.isOn && !trail.winch.isHot ? 1 : 0
                    }
                    test.pads = { steer: Math.max(- 1, Math.min(1, Math.atan2(Math.sin(turn), Math.cos(turn)) * 2.2)), go: v.forwardSpeed > 1.5 ? 0.15 : 1 }
                    test.go(0.1)
                    still = trail.metres > far + 0.02 ? 0 : still + 0.1
                    far = Math.max(far, trail.metres)
                }
                trail.release(true)
                if(far > best.far)
                    best = { far: + (far - at).toFixed(1), time: Math.round(time), hooks, up: v.upward.y > 0.7, damage: + trail.damage.toFixed(2) }
                best.far = Math.max(best.far, - 99)
            }
            return best
        }
        return course.pulls.length + course.slides.length + course.fallen.length
    })
    assert.ok(count >= 12 && count <= 18, `${count}`)
    const wrong = [], pulls = await run(() => game.world.trail.extreme.course.pulls)
    for(const car of cars)
    {
        const times = []
        for(const item of pulls.filter((_, i) => sites === null || i % 2 === sites))
        {
            const tyres = await run(([ car, item ]) => climb(car, item, false), [ car, item ]), cable = await run(([ car, item ]) => climb(car, item, true), [ car, item ])
            times.push(cable.time)
            tyres.far < 2.5 || wrong.push(`${car} ${item.at} without the cable: ${JSON.stringify(tyres)}`)
            cable.far >= 5.5 && cable.up && cable.hooks > 0 && cable.damage < 0.35 || wrong.push(`${car} ${item.at} with the cable: ${JSON.stringify(cable)}`)
        }
        notes.push(`${car} ${times.join(' ')} s`)
    }
    assert.deepEqual(wrong, [])
    assert.deepEqual(problems, [])
    kit.note = notes.join('; ')
    return kit
}

// A tree that no car pushes away, and the slides
export const lasttree = async (cars, map = 'japan') =>
{
    const kit = await lastcable([], null, map), { run, problems } = kit, wrong = [], notes = []
    for(const car of cars)
    {
        const out = await run((car) =>
        {
            const { trail } = game.world, v = game.physicalVehicle, tree = trail.extreme.fallen[0], out = {}
            const steer = (side) => { const { x, z } = v.position, goal = trail.getPlace(trail.metres + 5, side), turn = Math.atan2(v.forward.z, v.forward.x) - Math.atan2(goal.z - z, goal.x - x); return Math.max(- 1, Math.min(1, Math.atan2(Math.sin(turn), Math.cos(turn)) * 2.2)) }
            tree.put(0)
            tree.isDone = tree.isSaid = false
            tree.told = 0
            place(car, tree.metres - 16, - 1)
            // Pushed: it stays
            for(let t = 0; t < 9; t += 0.1) { test.pads = { steer: steer(- 1), go: v.forwardSpeed > 1.5 ? 0.15 : 1 }; test.go(0.1) }
            out.pushed = [ + (trail.metres - tree.metres).toFixed(1), tree.turned ]
            place(car, tree.metres - 13, - 1)
            test.pads = { brake: 1 }
            const spot = trail.getSpots().find(({ vehicle }) => vehicle === tree.tip)
            out.isSpot = !!spot
            trail.pull(spot)
            out.isOn = trail.winch.isOn
            test.go(2)
            out.slack = tree.turned
            trail.winch.reel = 1
            let time = 0
            for(; time < 45 && !tree.isOpen && trail.winch.isOn; time += 0.2) test.go(0.2)
            out.time = Math.round(time)
            out.turned = + tree.turned.toFixed(4)
            trail.release(true)
            test.pads = {}
            for(let t = 0; t < 20 && trail.metres < tree.metres + 8; t += 0.1) { test.pads = { steer: steer(- 1.2), go: v.forwardSpeed > 2 ? 0.15 : 1 }; test.go(0.1) }
            out.past = + (trail.metres - tree.metres).toFixed(1)
            // Down the slides on the cable: let out bit by bit it never runs away
            out.slides = trail.extreme.course.slides.map(({ post, to }) =>
            {
                // On the brakes alone it goes down by itself
                place(car, post + 5.5, 0.4)
                test.pads = { brake: 1 }
                const top = trail.metres
                test.go(6)
                const slid = trail.metres - top
                place(car, post + 5.5, 0.4)
                const seat = trail.anchors.filter(([ metres ]) => metres === post).at(- 1)
                trail.pull({ x: seat[1], y: game.terrain.getHeight(seat[1], seat[2]) + 1.2, z: seat[2] }, true)
                const isOn = trail.winch.isOn && trail.winch.isRear
                test.go(1.5)
                const from = trail.metres
                test.go(6)
                const held = trail.metres - from
                let most = 0
                trail.winch.reel = - 1
                for(let t = 0; t < 14 && trail.metres < post + 19; t += 0.1) { test.pads = { steer: steer(0) }; test.go(0.1); most = Math.max(most, v.xzSpeed) }
                const far = trail.metres - post
                trail.release(true)
                return { slid: + slid.toFixed(1), isOn, held: + held.toFixed(2), most: + most.toFixed(1), far: + far.toFixed(1), up: v.upward.y > 0.7 }
            })
            return out
        }, car)
        const { pushed, isSpot, isOn, slack, turned, past, slides } = out
        pushed[0] < - 1 && pushed[1] === 0 && isSpot && isOn && slack === 0 && turned > 1.2 && past > 6 && slides.every(({ slid, isOn, held, most, far, up }) => slid > 3 && isOn && held < 0.6 && most < 4 && far > 9 && up) || wrong.push(`${car}: ${JSON.stringify(out)}`)
        notes.push(`${car} tree ${out.time} s, slides ${slides.map(({ held, most }) => `${held} m ${most} m/s`).join(' ')}`)
    }
    assert.deepEqual(wrong, [])
    assert.deepEqual(problems, [])
    kit.note = notes.join('; ')
    return kit
}
