import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three/webgpu'
import * as lead from '../sources/Game/Party/Lead.js'

// What a page has: a store for all tabs, and one for each
const store = () =>
{
    const items = {}
    return Object.defineProperties(items, Object.fromEntries(Object.entries({
        getItem: (key) => items[key] ?? null, setItem: (key, value) => { items[key] = String(value) }, removeItem: (key) => { delete items[key] }
    }).map(([ name, value ]) => [ name, { value, configurable: true } ])))
}
globalThis.localStorage = store()
const own = { a: store(), b: store() }
const seats = await import('../sources/Game/Party/Seat.js')
const on = (tab, action) => { globalThis.sessionStorage = own[tab]; return action() }
const later = (ms, action) => { const { now } = Date; Date.now = () => now() + ms; try { return action() } finally { Date.now = now } }

test('a tab does not write over the seat of another one, nor take it away when it leaves', () =>
{
    on('a', () => seats.keepSeat({ room: '11111', name: 'a', drive: { map: 'peak' } }))
    on('b', () => seats.keepSeat({ room: '22222', name: 'b', drive: null }))
    assert.equal(on('a', seats.getSeat).room, '11111')
    on('b', () => seats.keepSeat(null))
    assert.equal(on('a', seats.getSeat)?.room, '11111')
})

test('a seat whose tab is gone is offered, one that is still in use is not', () =>
{
    assert.equal(on('b', seats.getSeat), null)
    later(8000, () =>
    {
        const seat = on('b', seats.getSeat)
        assert.equal(seat.room, '11111')
        on('b', () => seats.takeSeat({ room: seat.room, name: 'a', drive: seat.drive }, seat.key))
        assert.equal(Object.keys(localStorage).length, 1)
        assert.equal(on('b', seats.getSeat).drive.map, 'peak')
    })
    later(16 * 60000, () => assert.equal(on('b', seats.getSeat), null))
    assert.equal(Object.keys(localStorage).length, 0)
})

test('a full storage does not cost the seat of the tab before', () =>
{
    on('a', () => seats.keepSeat({ room: '44444', name: 'a', drive: { map: 'peak' } }))
    later(8000, () =>
    {
        const seat = on('b', seats.getSeat), { setItem } = localStorage
        Object.defineProperty(localStorage, 'setItem', { value: () => { throw new DOMException('full', 'QuotaExceededError') }, configurable: true })
        try { on('b', () => seats.takeSeat({ room: seat.room, name: 'a', drive: seat.drive }, seat.key)) }
        finally { Object.defineProperty(localStorage, 'setItem', { value: setItem, configurable: true }) }
        assert.equal(on('b', seats.getSeat)?.room, '44444')
        on('b', () => seats.takeSeat({ room: seat.room, name: 'a', drive: seat.drive }, seat.key))
        assert.equal(Object.keys(localStorage).length, 1)
        on('b', () => seats.keepSeat(null))
    })
    assert.equal(Object.keys(localStorage).length, 0)
})

test('a duplicated tab is another rider, a reload and the way back are the same one', async () =>
{
    const { claimTab } = await import('../sources/Game/Party/tab.js')
    const open = (storage, type = 'navigate') =>
    {
        const on = {}, page = { performance: { getEntriesByType: () => [ { type } ] }, addEventListener: (name, act) => { on[name] = act } }
        return { isCopy: claimTab(page, storage), on }
    }
    const names = (storage) => [ storage.getItem('ride-tab'), storage.getItem('ride-session') ], one = store()
    const first = open(one)
    one.setItem('ride-tab', 'aaaa')
    one.setItem('ride-session', '{"id":"x"}')
    // The browser copies everything while the first one is still there
    const copy = store()
    for(const key of Object.keys(one))
        copy.setItem(key, one[key])
    assert.deepEqual([ first.isCopy, open(copy).isCopy, names(copy), names(one) ], [ false, true, [ null, null ], [ 'aaaa', '{"id":"x"}' ] ])
    // Reloaded, by the browser or by the game, and back from another site
    first.on.pagehide()
    assert.equal(open(one, 'reload').isCopy, false)
    assert.equal(open(one, 'reload').isCopy, false)
    const again = open(one, 'reload')
    again.on.pagehide()
    assert.equal(open(one).isCopy, false)
    assert.deepEqual(names(one), [ 'aaaa', '{"id":"x"}' ])
})

test('the seat of the version before is still found', () =>
{
    localStorage.setItem('ride-seat', JSON.stringify({ room: '33333', name: 'c', drive: null, date: Date.now() - 60000 }))
    const seat = on('a', seats.getSeat)
    assert.equal(seat.room, '33333')
    on('a', () => seats.keepSeat(null, seat.key))
    assert.equal(Object.keys(localStorage).length, 0)
})

test('what a drive leaves: nothing after the finish, the last place while the next land is loading', () =>
{
    const drive = (run, isMoving) => seats.getSeatDrive(run, isMoving, () => 'here')
    assert.equal(drive({ isTogether: true, state: 'running' }, false), 'here')
    assert.equal(drive({ isTogether: true, state: 'done' }, false), null)
    assert.equal(drive({ isTogether: true, state: 'countdown' }, false), undefined)
    assert.equal(drive(null, true), undefined)
    assert.equal(drive(null, false), null)
    assert.equal(drive({ state: 'running' }, false), null)
})

test('a friend who was quiet for 33 to 65 seconds is heard again', () =>
{
    for(const quiet of [ 10, 33, 45, 65 ])
    {
        const rider = {}
        let time = 1000
        for(let i = 0; i < 30; i++, time += 33)
            lead.getSent(rider, time & 65535, time + 50)
        time += quiet * 1000
        let heard = 0
        for(let i = 0; i < 30; i++, time += 33)
            heard += lead.getSent(rider, time & 65535, time + 50) !== null
        assert.equal(heard, 30, `${quiet} s`)
    }
})

test('news that were overtaken say so', () =>
{
    const rider = {}
    lead.getSent(rider, 1000, 1050)
    lead.getSent(rider, 1066, 1116)
    assert.equal(lead.getSent(rider, 1033, 1120), null)
})

const at = (x, time) => ({ position: new THREE.Vector3(x, 0, 0), time })
test('put back 6 to 25 m is a jump, also when up to 0.4 s of news got lost', () =>
{
    for(const speed of [ 0, 4, 12 ])
        for(const gap of [ 0.033, 0.1, 0.25, 0.4 ])
            for(let way = speed * gap + 8; way <= 25; way += 1)
                assert.equal(lead.isJump(at(0, 1), at(way, 1 + gap), at(- speed * 0.033, 1 - 0.033)), true, `${way} m in ${gap} s at ${speed} m/s`)
})
test('a drive is none, however much is lost and however hard it speeds up', () =>
{
    for(const speed of [ 0, 5, 15, 30, 60 ])
        for(const gap of [ 0.033, 0.1, 0.3, 0.8 ].filter(gap => speed * gap < 20))
            assert.equal(lead.isJump(at(0, 1), at(speed * gap + 5 * gap * gap, 1 + gap), at(- speed * 0.033, 1 - 0.033)), false, `${speed} m/s ${gap} s`)
})

// The server answers when it is told to
const calls = []
Object.assign(globalThis, { addEventListener: () => {}, document: { addEventListener: () => {}, hidden: false } })
globalThis.fetch = (url, { body }) => new Promise((resolve) => { calls.push({ op: url.split('op=')[1], body: JSON.parse(body), answer: (data) => resolve({ ok: true, json: async () => data }) }) })
const { Link } = await import('../sources/Game/Party/Link.js')
const link = () => new Link({ change() {}, state() {}, message() {}, gone() {} }, () => '')

test('left while the server was still answering: not in the room, and the server knows', async () =>
{
    calls.length = 0
    const one = link(), joining = one.join({ name: 'a' })
    one.leave()
    calls[0].answer({ id: 'x', key: 'k', room: '12345', members: [], online: 1, number: 1 })
    await assert.rejects(joining, ({ isLeft }) => isLeft === true)
    assert.equal(one.me, null)
    assert.deepEqual(calls.filter(({ op }) => op === 'leave').map(({ body }) => body.id), [ 'x' ])
    clearTimeout(one.timer)
})

test('a friend who came back has the new number', async () =>
{
    const one = link()
    one.call = async () => {}
    one.me = { id: 'x', number: 2 }
    one.update([ { id: 'y', n: 'y', c: 1, j: 1 } ], 2)
    assert.equal(one.peers.get('y').number, 1)
    one.update([ { id: 'y', n: 'y', c: 1, j: 3 } ], 2)
    assert.equal(one.peers.get('y').number, 3)
})
