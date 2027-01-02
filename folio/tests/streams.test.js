import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { askStream, getSoak, getStorm, getSwell, getWaterAt, SOAKED, STORM } from '../sources/data/streams.js'
import { getRise, SEQUENCES } from '../sources/data/events.js'

const data = JSON.parse(readFileSync(new URL('../sources/data/deadzone.json', import.meta.url)))

test('the water of the last rain is the same for everybody, and never more than the signs say', () =>
{
    const run = { map: 'deadzone', mode: 'explore', time: 0 }
    for(const seed of [ 3, 7, 4711 ])
        for(let time = 0; time < 1500; time += 50)
        {
            const a = getStorm('deadzone', seed, 4200, time), b = getStorm('deadzone', seed, 4200, time + 0.5)
            assert.equal(a, getStorm('deadzone', seed, 4200, time))
            assert.ok(a >= 0 && a <= 1 && Math.abs(a - b) < 0.02, 'No jump')
            assert.ok(getSwell({ ...run, time }, seed, { metre: 4200 }) <= STORM)
        }
})

test('a stream runs downhill, slower at its edge, and ends at its bank', () =>
{
    for(const water of data.waters.filter(({ points }) => points))
    {
        const i = Math.floor(water.points.length / 2), [ u, w ] = water.points[i], [ u2, w2 ] = water.points[i + 1], long = Math.hypot(u2 - u, w2 - w), out = {}, at = (far) => askStream(water, u - (w2 - w) / long * far, w + (u2 - u) / long * far, {})
        assert.ok(askStream(water, u, w, out), water.name)
        assert.ok(Math.hypot(at(0).x, at(0).z) > Math.hypot(at(water.half * 0.9).x, at(water.half * 0.9).z), water.name)
        // At a road it is as wide as the dip it fills: the fourth number of a point, and never further than that
        const wide = Math.max(...water.points.slice(i - 6, i + 7).map(([ , , , far ]) => far ?? water.half + 2.4))
        assert.ok(wide <= water.half + 8.5, `${water.name} is ${wide} m wide`)
        assert.ok(at(Math.min(water.points[i][3] ?? 99, water.points[i + 1][3] ?? 99, water.half + 2.4) - 0.3), water.name)
        assert.equal(at(wide + 1), null, water.name)
        assert.ok(water.points[0][2] >= water.points.at(- 1)[2] - 0.05, `${water.name} does not run uphill`)
    }
})

test('banks are soaked as far as the water is high, and dry a little way off', () =>
{
    assert.equal(getSoak(0, 100, 95, 105), 0)
    assert.equal(getSoak(2, 100, 95, 105), 1)
    assert.ok(getSoak(0.2, 100, 95, 105) < getSoak(0.3, 100, 95, 105))
    assert.ok(getSoak(1, 110, 95, 105) < 1)
    assert.equal(getSoak(1, 105 + SOAKED.reach, 95, 105), 0)
})

test('every flood belongs to a water, and falls again', () =>
{
    const floods = SEQUENCES.deadzone.filter(({ kind }) => kind === 'flood')
    assert.ok(floods.length >= 3 && floods.length <= 5)
    for(const spec of floods)
    {
        const place = getWaterAt(data.waters, spec.river, spec.from, spec.to), end = spec.times.reduce((a, b) => a + b, 0)
        assert.equal(place?.metre, spec.river, spec.id)
        assert.ok(getRise(spec, end + 60) < getRise(spec, spec.times[0] + 6) * 0.35, spec.id)
        // It is seen and can be stopped for before the water
        assert.ok(spec.from - spec.at > 40 && spec.signs.length, spec.id)
    }
})
