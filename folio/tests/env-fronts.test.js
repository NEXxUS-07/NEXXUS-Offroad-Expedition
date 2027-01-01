// The weather over the lands: the same for everybody, never sudden, and never a reason why a car slides
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { FRONTS, getFront, getPlan, getShare, hasFronts, PARTS, RAIN, SNOW } from '../sources/data/fronts.js'

const MAPS = Object.keys(FRONTS), read = (file) => fs.readFileSync(new URL(`../sources/${file}`, import.meta.url), 'utf8')

test('The same seed, clock and place give the same sky, in any order of asking', () =>
{
    const ask = (map, time) => getFront(map, 11, time, { x: 40, z: - 90, metres: 1500 })
    for(const map of MAPS)
    {
        const times = [ 900, 3, 420, 60, 2000 ], first = times.map(time => ask(map, time))
        // Others in between push the plan out of the memory
        for(let seed = 100; seed < 120; seed++)
            getPlan(map, seed, 500)
        assert.deepEqual(times.toReversed().map(time => ask(map, time)).toReversed(), first)
    }
})

test('No sky comes at once, and every number stays between 0 and 1', () =>
{
    for(const map of MAPS)
        for(const seed of [ 1, 7, 23 ])
        {
            let last = null
            for(let time = 0; time < 1500; time++)
            {
                const now = getFront(map, seed, time, { x: 10, z: 10, metres: 1300 })
                for(const part of PARTS)
                {
                    assert.ok(now[part] >= 0 && now[part] <= 1, `${map} ${part} ${now[part]}`)
                    assert.ok(!last || Math.abs(now[part] - last[part]) < 0.075, `${map} ${part} jumps at ${time}`)
                }
                last = now
            }
        }
})

test('Each sky of a map does come in some drive, and none follows itself', () =>
{
    for(const map of MAPS)
    {
        const seen = new Set()
        for(let seed = 1; seed < 30; seed++)
        {
            const names = getPlan(map, seed, 1500).map(([ , { name } ]) => name)
            names.forEach((name, i) => { seen.add(name); assert.notEqual(name, names[i - 1]) })
            assert.equal(names[0], FRONTS[map][0].name)
        }
        assert.equal(seen.size, FRONTS[map].length, map)
    }
})

test('Below a roof nothing falls and nothing blows', () =>
{
    for(const map of MAPS)
        for(let time = 0; time < 2500; time += 20)
        {
            const { rain, snow, dust, drift, mist } = getFront(map, 5, time, { metres: 1500, open: 0 })
            assert.deepEqual([ rain, snow, dust, drift, mist ], [ 0, 0, 0, 0, 0 ])
        }
})

test('At Red Rock it rains seldom, and only where the list says', () =>
{
    let wet = 0, all = 0
    for(let seed = 1; seed < 60; seed++)
        for(let time = 0; time < 1800; time += 30)
        {
            for(const metres of [ 300, 1500, 3000, 4500, 5620, 7000, 8300 ])
                assert.equal(getFront('redrock', seed, time, { metres }).rain, 0, `rain at ${metres}`)
            all++
            wet += getFront('redrock', seed, time, { metres: 5100 }).rain > 0.05
        }
    assert.ok(wet > 0 && wet / all < 0.08, `${(wet / all * 100).toFixed(1)} %`)
    assert.equal(getShare(RAIN.redrock, 5100), 1)
    assert.equal(getShare(SNOW.peak, 300), 0)
})

test('Japan has its own weather, and grip knows nothing of these fronts', () =>
{
    assert.equal(hasFronts('japan'), false)
    for(const file of [ 'data/offroad.js', 'data/extreme.js', 'Game/World/Hazards.js', 'Game/World/TrailBed.js', 'Game/Physics/PhysicsVehicle.js' ])
        assert.doesNotMatch(read(file), /fronts/i, file)
    // And they write nothing that is asked for grip
    assert.doesNotMatch(read('Game/World/Fronts.js'), /hazards\.(?!seed)|\.wet\s*=|setFriction|temperature/)
})
