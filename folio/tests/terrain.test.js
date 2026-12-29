// Ground, plants, stones, water, paint and animals that a drive leaves its traces on: the numbers behind them
import test from 'node:test'
import assert from 'node:assert/strict'
import * as fc from 'fast-check'
import { getBank, getBound, getMost, getPress, getRest, getSlick, RutField, TILES } from '../sources/data/ruts.js'
import { getKnock, getSpin, isAway, isFree, settle } from '../sources/data/stones.js'
import { BANK, float, FLOW, getFlow, getRipple } from '../sources/data/river.js'
import { coat, getClean, getDirt } from '../sources/data/coat.js'
import { BendField, CELL, SIZE } from '../sources/data/bend.js'
import { getBow, getCorridor, getDay, getMoment, HERDS, isAlarmed } from '../sources/data/herds.js'

const MUD = { deep: 1, load: 1, slip: 0, psi: 20, wet: 0.3, speed: 2 }
// A tyre is over one place for about a third of a second at walking pace
const pass = (was, ground = MUD, seconds = 0.35) => { for(let t = 0; t < seconds; t += 1 / 60) was = Math.min(getMost(ground.deep), was + getPress({ ...ground, was }) / 60); return was }

test('ruts: each pass goes deeper by less, up to a bound', () =>
{
    const list = []
    for(let n = 0, was = 0; n < 40; n++)
        list.push(was = pass(was))
    for(let n = 1; n < 6; n++)
        assert.ok(list[n] > list[n - 1] + 0.001, `pass ${n + 1}: ${list[n]}`)
    assert.ok(list[2] - list[1] < list[0], 'The first does the most')
    assert.ok(list[39] <= getBound(MUD) + 1e-9 && list[39] > getBound(MUD) * 0.97, `${list[39]} of ${getBound(MUD)}`)
    assert.ok(getBound(MUD) < getMost(1))
})

test('ruts: load, wetness, tyre pressure and slip dig deeper, firm ground never', () =>
{
    assert.ok(getRest({ ...MUD, load: 1.4 }) > getRest(MUD) && getRest({ ...MUD, wet: 1 }) > getRest(MUD) && getRest({ ...MUD, psi: 10 }) < getRest(MUD))
    assert.ok(pass(0, { ...MUD, slip: 1 }, 3) === getMost(1), 'A wheel that spins digs to the firm ground')
    assert.equal(getPress({ ...MUD, deep: 0 }), 0)
    assert.equal(getPress({ ...MUD, load: NaN }), 0)
    // Standing still digs no further than the tyre sinks
    assert.ok(Math.abs(pass(0, { ...MUD, speed: 0 }, 30) - getRest(MUD)) < 0.001)
})

test('ruts: only a trench with water takes grip, eight in a hundred at most', () =>
{
    assert.equal(getSlick(0.3, 0), 0)
    assert.equal(getSlick(0.02, 1), 0)
    assert.ok(getSlick(0.34, 1) === 0.08 && getSlick(0.1, 0.5) > 0 && getSlick(0.1, 0.5) < 0.08)
    assert.ok(getBank(0.34) <= 0.17 && getBank(0.2) > getBank(0.05))
})

test('ruts: the field keeps the near ones, gives the oldest away and never grows over its bound', async () =>
{
    const field = new RutField()
    field.put(0, 0, 0.2)
    field.put(- 5, - 300, 0.1)
    assert.ok(Math.abs(field.at(0, 0) - 0.2) < 1e-6 && Math.abs(field.at(- 5, - 300) - 0.1) < 1e-6 && field.at(1, 0) === 0)
    // Far away and back, within the bound: still there
    for(let i = 1; i < TILES - 2; i++)
        field.put(i * 16, 0, 0.1)
    assert.ok(field.at(0, 0) > 0.19)
    for(let i = 0; i < 3000; i++)
        field.put(20000 + i * 16, 0, 0.1)
    assert.equal(field.size, TILES)
    assert.equal(field.at(0, 0), 0)
    assert.ok(field.at(20000 + 2999 * 16, 0) > 0)
    // Friends send squares by their number
    await fc.assert(fc.property(fc.integer({ min: - 9000, max: 9000 }), fc.integer({ min: - 9000, max: 9000 }), (i, k) =>
    {
        const one = new RutField(), key = i * 65536 + k
        one.put(i, k, 0.25)
        return one.get(key) === 0.25 && [ ...one.keys() ].length === 1 && [ ...one.keys() ][0] === key
    }))
})

test('stones: none where a car is or comes back to, and they rest', () =>
{
    assert.equal(isFree(100, [ 101 ]), false)
    assert.equal(isFree(110, [ 100 ]), false)
    assert.equal(isFree(130, [ 100, 200 ]), true)
    assert.equal(isAway(3, 0, 0.2, [ { x: 0, z: 0 } ]), false)
    assert.equal(isAway(5, 0, 0.2, [ { x: 0, z: 0 } ]), true)
    const stone = {}
    let steps = 0
    while(!settle(stone, 0.1, 0.1))
        steps++
    assert.ok(steps < 20)
    // On a steep slope it goes on
    for(let i = 0; i < 100; i++)
        assert.equal(settle(stone, 0.1, 0.6), false)
    assert.ok(getSpin(0.5) < getSpin(0) && getKnock(0.2, 0.2) === 0 && getKnock(4, 0.3) > getKnock(1.2, 0.3) && getKnock(99, 1) <= 1)
})

test('river: one rule for the picture and the force, nothing at the bank', () =>
{
    assert.equal(getFlow(0), FLOW)
    assert.equal(getFlow(BANK), 0)
    assert.equal(getFlow(40), 0)
    for(let a = 0, was = Infinity; a <= BANK; a += 0.2)
    {
        assert.ok(getFlow(a) <= was && getRipple(a) > 0)
        was = getFlow(a)
    }
    // What drifts against a car goes around it, never through
    const thing = { x: - 6, z: 0.3, turn: 0, spin: 1 }, car = { x: 0, z: 0, u: 0, w: 1, isIn: true }
    for(let i = 0; i < 600; i++)
    {
        float(thing, { x: FLOW, z: 0 }, 1 / 60, car)
        assert.ok(Math.abs(thing.x) >= 1.149 || Math.abs(thing.z) >= 2.299, `${thing.x} ${thing.z}`)
    }
})

test('car: mud from mud, dust from dry tracks, snow only where it is cold', () =>
{
    const drive = (state, how, seconds) => { for(let t = 0; t < seconds; t += 0.1) coat(state, { delta: 0.1, ...how }); return state }
    const car = drive(getClean(), { moves: 1, deep: 1, kind: 'mud' }, 10)
    assert.ok(car.mud > 0.9 && car.dust < 0.06, JSON.stringify(car))
    const mud = car.mud
    drive(car, { rain: 1 }, 30)
    assert.ok(car.mud < mud - 0.3 && car.washed === 1, `rain: ${JSON.stringify(car)}`)
    drive(car, { moves: 1, isRiver: true }, 5)
    assert.equal(car.mud, 0.04)
    const dry = drive(getClean(), { moves: 1, kind: 'sand' }, 60)
    assert.ok(dry.dust > 0.4 && dry.mud === 0.04)
    assert.equal(drive(getClean(), { moves: 1, kind: 'sand', rain: 0.5 }, 60).dust, 0.05)
    // The same snowfall: it stays on the mountain, on a warm engine and at speed less of it
    const cold = drive(getClean(), { falls: 1, cold: 1 }, 40).snow, warm = drive(getClean(), { falls: 1, cold: 1, engine: 1, speed: 6 }, 40).snow
    assert.ok(cold > 0.8 && warm < cold && drive(getClean(), { falls: 1, cold: 0 }, 40).snow === 0, `${cold} ${warm}`)
    const snowy = { ...getClean(), snow: 0.8 }
    assert.ok(drive({ ...snowy }, { cold: 1 }, 20).snow === 0.8 && drive({ ...snowy }, { cold: 0 }, 10).snow === 0)
    assert.ok(getDirt(getClean()) < 0.1 && getDirt(car) <= 1)
})

test('car: any weather keeps every number between nothing and all', async () =>
{
    await fc.assert(fc.property(fc.array(fc.record({ moves: fc.double({ min: 0, max: 1, noNaN: true }), deep: fc.double({ min: 0, max: 1, noNaN: true }), kind: fc.constantFrom('mud', 'dirt', 'snow', 'ice', 'sand'), rain: fc.double({ min: 0, max: 1, noNaN: true }), falls: fc.double({ min: 0, max: 1, noNaN: true }), isRiver: fc.boolean(), engine: fc.double({ min: 0, max: 1, noNaN: true }), cold: fc.constantFrom(0, 1), speed: fc.double({ min: - 9, max: 30, noNaN: true }), delta: fc.double({ min: 0, max: 1, noNaN: true }) }), { maxLength: 40 }), (list) =>
    {
        const state = getClean()
        for(const how of list)
            coat(state, how)
        return Object.values(state).every(value => value >= 0 && value <= 1)
    }))
})

test('plants: grass lies along the tyre and rises slowly, a branch swings back and rests', () =>
{
    const field = new BendField()
    field.goTo(0, 0)
    for(let x = - 2; x < 2; x += 0.1)
        field.roll(x, 0, 1, 0)
    field.step(1 / 60)
    const lies = field.get(0, 0)
    assert.ok(lies.lie > 0.9 && lies.lieX > 0.95)
    assert.equal(field.get(0, 1.4).lie, 0, 'Only where the tyre was')
    for(let i = 0; i < 600; i++)
        field.step(1 / 60)
    const later = field.get(0, 0).lie
    assert.ok(later > 0.4 && later < 0.8, `after 10 s ${later}`)
    for(let i = 0; i < 60 * 80; i++)
        field.step(1 / 60)
    assert.equal(field.count, 0)
    assert.ok(field.data.every(value => value === 128))
    // The body at the side of a bush, then gone
    for(let i = 0; i < 40; i++)
    {
        field.shove(0, 0, 1, 0)
        field.step(1 / 60)
    }
    const z = Math.round(1.02 / CELL) * CELL
    assert.ok(field.get(0, z).push > 0.8 && field.get(0, z).pushZ > 0.9)
    let least = 1
    for(let i = 0; i < 240; i++)
    {
        field.step(1 / 60)
        least = Math.min(least, field.get(0, z).push)
    }
    assert.ok(least < - 0.2, 'It swings over')
    assert.equal(field.get(0, z).push, 0)
})

test('plants: the field never holds more than its squares, and forgets what is far away', () =>
{
    const field = new BendField()
    for(let x = 0; x < 400; x += 0.3)
    {
        field.goTo(x, 0)
        field.roll(x, 0.8, 1, 0)
        field.shove(x, 0, 1, 0, 5, 0)
        field.step(1 / 60)
    }
    assert.ok(field.count < SIZE * SIZE / 2)
    assert.equal(field.get(100, 0.8).lie, 0)
    field.clear()
    assert.equal(field.count, 0)
})

test('animals: a day has all its parts, without a jump, the same each time', () =>
{
    const settings = { path: 6, pace: 0.7, long: 40 }, day = getDay(settings), seen = new Set(), kind = HERDS.antelope
    let last = null
    for(let t = 0; t < day.all; t += 1 / 60)
    {
        const now = getMoment(t, day, kind)
        seen.add(now.mode)
        assert.deepEqual(now, getMoment(t + day.all * 0, day, kind))
        if(last)
            for(const [ name, most ] of [ [ 'gone', 0.02 ], [ 'down', 0.05 ], [ 'lie', 0.05 ] ])
                assert.ok(Math.abs(now[name] - last[name]) < most, `${name} at ${t}: ${last[name]} to ${now[name]}`)
        // The head is never down while it walks
        now.mode === 'move' && assert.equal(now.down, 0)
        last = now
    }
    assert.deepEqual([ ...seen ], [ 'graze', 'move', 'drink', 'rest' ])
    assert.equal(getDay({ ...settings, long: 0 }).drink, 0)
    for(const [ name, herd ] of Object.entries(HERDS))
        for(const value of Object.values(getBow(herd)))
            assert.ok(value >= 0 && value < 2.5, `${name}: ${value}`)
    assert.ok(isAlarmed(1, 2, 10) && !isAlarmed(1, 1.1, 10) && !isAlarmed(undefined, 5, 1) && !isAlarmed(1, 9, 10))
})

test('animals: the way to the water never crosses the trail, a cliff or another pool', () =>
{
    const flat = () => 0, shores = [ [ 30, 0 ], [ 0, 45 ] ]
    assert.deepEqual(getCorridor({ x: 0, z: 0, shores, points: [], getHeight: flat }), { x: 30, z: 0, long: 30 })
    // The trail lies between
    const trail = Array.from({ length: 40 }, (_, i) => [ 15, i * 3 - 60 ])
    assert.equal(getCorridor({ x: 0, z: 0, shores, points: trail, getHeight: flat }).z, 45)
    assert.equal(getCorridor({ x: 0, z: 0, shores, points: [], getHeight: (x) => x > 10 ? 9 : 0 }).z, 45)
    assert.equal(getCorridor({ x: 0, z: 0, shores: [ [ 200, 0 ] ], points: [], getHeight: flat }), null)
    assert.equal(getCorridor({ x: 0, z: 0, shores: [ [ 30, 0 ] ], points: [], getHeight: flat, isWet: (x) => x > 8 && x < 15 }), null)
})
