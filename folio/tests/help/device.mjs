// A phone that is made up, around the two real watches over the speed: a screen, a processor, and a graphics chip that needs time for every
// image and more for every pixel. It answers to what the watches take away, so whether they settle, and where, can be counted. No pictures a
// second of any real phone
import { readFileSync } from 'node:fs'
import { Load, Quality, setUp } from './pace.mjs'

const from = process.env.PACE_SOURCES ?? new URL('../../sources/Game/', import.meta.url).href
const isTooSoon = new Function(`return function ${/^    (isTooSoon\(time\)\s*\{[\s\S]*?^    \})/m.exec(readFileSync(new URL(`${from}Rendering.js`), 'utf8'))[1]}`)()

/**
 * "fixed" and "pixels": milliseconds of the graphics chip for one image, whatever its size, and for its usual size. "work": of the processor.
 * "slow(time)": times as long for a while. Returns the images a second of every second, what was felt, and what is left at the end
 */
export const drive = ({ hertz = 60, fixed = 5, pixels = 6, work = 4, slow = () => 1, seconds = 90, saved = {}, speed = () => 10, seed = 7 }) =>
{
    const clock = { now: 1000 }, { game, store, listeners, sizes, done } = setUp({ clock, isMobile: true, saved, hertz })
    const { quality, load } = game
    const rendering = { game, isTooSoon }, period = 1000 / hertz, end = clock.now + seconds * 1000, drawn = [], queue = []
    let ready = 0, busy = 0, last = null, random = seed
    for(let tick = 0; clock.now < end; tick++)
    {
        const time = 1000 + tick * period
        clock.now = time
        // The browser asks for no new image while two wait at the chip, or while the page still calculates
        while(queue.length && queue[0] <= time)
            queue.shift()
        if(queue.length > 1 || busy > time)
            continue
        if(rendering.isTooSoon(time))
            continue
        random = random * 16807 % 2147483647
        const seconds_ = (time - 1000) / 1000, factor = slow(seconds_) * (0.94 + 0.12 * random / 2147483647)
        game.physicalVehicle.xzSpeed = speed(seconds_)
        const gap = last === null ? period : time - last
        last = time
        drawn.push([ seconds_, gap ])
        for(const listener of listeners)
            listener()
        quality.follow(gap / 1000)
        const cost = work * (1 - 0.06 * load.level - 0.05 * quality.light) * factor
        quality.setWork(cost)
        busy = time + cost
        ready = Math.max(ready, busy) + (fixed * (1 - 0.07 * load.level) + pixels * (quality.scale * load.warm.sharp / 0.66) ** 2) * factor
        queue.push(ready)
    }
    done()
    const rates = Array.from({ length: seconds }, (_, i) => drawn.filter(([ time ]) => time >= i && time < i + 1).length)
    const mean = (a, b) => rates.slice(a, b).reduce((sum, value) => sum + value, 0) / (b - a), late = drawn.slice(- 600).map(([ , gap ]) => gap).sort((a, b) => a - b)
    return { rates, mean, p95: late[Math.floor(late.length * 0.95)], quality, load, sizes, store }
}
