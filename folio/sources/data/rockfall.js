/**
 * A loose rock on its way down: it falls, strikes, loses what a heavy stone loses, rolls on over the slope, and lies still. Without the
 * world around it, so that it can be looked at in a test. World/Hazards.js draws it
 */
export const GRAVITY = 19             // As the rocks of the trails always fell
const STEP = 1 / 60, HOLD = 9.5, LONGEST = 14
export const CLEAR = 4.3              // Metres from the middle of the trail: nearer nothing stays

// "way" is the direction over the trail to the valley. A big one is slower to turn and bounces less
export const drop = ({ x, y, z, radius, way: [ wx, wz ], speed }) =>
    ({ x, y, z, radius, wx, wz, vx: wx * speed, vy: 0, vz: wz * speed, speed, mass: (radius / 0.6) ** 3, ax: 1, az: 0, spin: 0, turn: 0, left: 0, still: 0, isResting: false, age: 0 })

/**
 * "getHeight" is the ground, "getAway" how far a place is from the middle of the trail. Returns the hardest blow in these seconds as speed
 * into the ground, 0 if there was none
 */
export const fall = (rock, seconds, getHeight, getAway) =>
{
    let blow = 0
    rock.turn = 0
    rock.left += Math.min(seconds, 0.25)
    while(rock.left >= STEP && !rock.isResting)
    {
        rock.left -= STEP
        rock.age += STEP
        rock.vy -= GRAVITY * STEP
        rock.x += rock.vx * STEP
        rock.y += rock.vy * STEP
        rock.z += rock.vz * STEP
        const { x, z, radius } = rock, ground = getHeight(x, z) + radius * 0.8
        const isIn = getAway(x, z) < CLEAR
        if(rock.y <= ground)
        {
            const e = 0.5, nx = (getHeight(x - e, z) - getHeight(x + e, z)) / (2 * e), nz = (getHeight(x, z - e) - getHeight(x, z + e)) / (2 * e), long = Math.hypot(nx, 1, nz), n = [ nx / long, 1 / long, nz / long ]
            const into = - (rock.vx * n[0] + rock.vy * n[1] + rock.vz * n[2])
            rock.y = ground
            if(into > 0)
            {
                // What a stone gives back: a third at most, less if it is big, nothing of a small blow
                const back = into > 1.6 ? 0.36 / (1 + rock.mass * 0.12) : 0
                rock.vx += n[0] * into * (1 + back)
                rock.vy += n[1] * into * (1 + back)
                rock.vz += n[2] * into * (1 + back)
                // Rubbing on the ground: strong in a blow, weak while it rolls
                const rub = 1 - Math.min(0.3, into * 0.035)
                rock.vx *= rub
                rock.vz *= rub
                into > 2 && (blow = Math.max(blow, into))
            }
            // Beside the trail earth and scrub hold it: up to a slope of one in two it comes to rest, as loose stones do
            const going = Math.hypot(rock.vx, rock.vz), slow = isIn ? 1 - 0.15 * STEP : Math.max(0, going - HOLD * STEP) / Math.max(going, 0.001)
            rock.vx *= slow
            rock.vz *= slow
            // It never ends on the trail: what is left of its swing carries it over
            if(isIn)
            {
                const on = rock.vx * rock.wx + rock.vz * rock.wz, least = rock.speed * 0.62
                if(on < least)
                {
                    rock.vx += rock.wx * (least - on) * Math.min(1, STEP * 9)
                    rock.vz += rock.wz * (least - on) * Math.min(1, STEP * 9)
                }
            }
            // It rolls: the turn belongs to the way it goes
            const fast = Math.hypot(rock.vx, rock.vz)
            if(fast > 0.05)
            {
                rock.ax = rock.vz / fast
                rock.az = - rock.vx / fast
            }
            rock.spin += (fast / radius - rock.spin) * Math.min(1, STEP * 14 / Math.max(0.6, rock.mass ** 0.5))
            rock.still = fast < 0.55 && !isIn ? rock.still + STEP : 0
            if(rock.still > 0.3 || rock.age > LONGEST && !isIn)
            {
                rock.isResting = true
                rock.vx = rock.vy = rock.vz = rock.spin = 0
            }
        }
        rock.turn += rock.spin * STEP
    }
    return blow
}
