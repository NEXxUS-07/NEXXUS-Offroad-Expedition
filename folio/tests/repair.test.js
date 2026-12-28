import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

// The two small scripts of the page itself: they have to work when nothing else does
const html = fs.readFileSync(new URL('../sources/index.html', import.meta.url), 'utf8')
const scripts = [ ...html.matchAll(/<script>([\s\S]*?)<\/script>/g) ].map(([ , code ]) => code), head = scripts.find(code => code.includes('Without storage')), foot = scripts.find(code => code.includes('repairRide'))

class Store
{
    #room
    constructor(data = {}, { room = Infinity } = {}) { Object.assign(this, data); this.#room = room }
    getItem(key) { return Object.hasOwn(this, key) ? this[key] : null }
    setItem(key, value) { if(Object.entries({ ...this, [key]: value }).join().length > this.#room) throw new Error('QuotaExceededError'); this[key] = String(value) }
    removeItem(key) { delete this[key] }
}
const page = ({ local, session = new Store(), name = '', isBlocked = false }) =>
{
    let loads = 0
    const window = { name, addEventListener: () => {}, setInterval: () => 1, clearInterval: () => {}, setTimeout: () => 1, fetch: async () => ({ arrayBuffer: async () => {} }), performance: { getEntriesByType: () => [] }, location: { origin: 'x', reload: () => { loads++ } }, navigator: {}, console, URL, Promise, Object, JSON }
    const node = { hidden: true, querySelector: () => node, addEventListener: () => {} }
    window.document = { documentElement: { classList: { contains: () => false } }, querySelector: () => node, querySelectorAll: () => [], baseURI: 'http://x/' }
    for(const [ name, store ] of [ [ 'localStorage', local ], [ 'sessionStorage', session ] ])
        Object.defineProperty(window, name, { configurable: true, get: () => { if(isBlocked) throw new Error('denied'); return store } })
    window.window = window
    vm.createContext(window)
    vm.runInContext(head, window)
    vm.runInContext(foot, window)
    return window
}
const saves = { 'ride-trail-2': '{"best":1}', 'ride-coins': '900', 'ride-garage': '{"car":"s70"}', 'ride-id': 'me', 'ride-controls-2': '{"w":1}', 'ride-layout': '{"a":1}', 'ride-friends': '[1]', achievements: 'x', distanceDriven: '12', 'other-app': 'mine' }
const chosen = { 'ride-graphics': '{broken', 'ride-weather': 'storm' }
const plain = (store) => JSON.parse(JSON.stringify(store))

test('a repair sets only what is chosen aside, and it can come back, twice', () =>
{
    const local = new Store({ ...saves, ...chosen }), window = page({ local })
    window.repairRide()
    const now = plain(local), name = Object.keys(now).find(key => key.startsWith('ride-aside-'))
    for(const key in saves)
        assert.equal(now[key], saves[key], key)
    assert.deepEqual([ now['ride-graphics'], now['ride-weather'] ], [ undefined, undefined ])
    assert.deepEqual({ ...JSON.parse(now[name]).data }, chosen)
    local.setItem('ride-coins', '950')
    assert.equal(window.restoreRide(), true)
    assert.deepEqual([ local['ride-weather'], local['ride-coins'], local[name] ], [ 'storm', '950', undefined ])
    const before = plain(local)
    assert.equal(window.restoreRide(), false)
    assert.deepEqual(plain(local), before)
})

test('no room for the copy, or a store that writes nothing: everything stays', () =>
{
    const all = { ...saves, ...chosen }
    const full = new Store(all, { room: Object.entries(all).join().length + 40 })
    page({ local: full }).repairRide()
    const { 'ride-safe': safe, ...rest } = plain(full)
    assert.deepEqual(rest, all)
    const deaf = new Store(all)
    Object.defineProperty(deaf, 'setItem', { value: () => {} })
    page({ local: deaf }).repairRide()
    assert.deepEqual(plain(deaf), all)
})

test('what another window wrote meanwhile stays', () =>
{
    const local = new Store({ 'ride-weather': 'storm', 'ride-camera': 'far' }), { setItem } = local
    Object.defineProperty(local, 'setItem', { value: function(key, value) { setItem.call(this, key, value); if(key.startsWith('ride-aside')) this['ride-weather'] = 'calm' } })
    page({ local }).repairRide()
    assert.deepEqual([ local['ride-weather'], local['ride-camera'] ], [ 'calm', undefined ])
})

test('the third failure starts once without the saves, and touches none', () =>
{
    const local = new Store({ ...saves, ...chosen }), session = new Store(), first = page({ local, session })
    first.repairRide(true)
    const { 'ride-safe': safe, ...rest } = plain(local)
    assert.deepEqual(rest, { ...saves, ...chosen })
    const second = page({ local, session })
    assert.equal(second.isRidePlain, true)
    assert.equal(second.localStorage.getItem('ride-graphics'), null)
    second.localStorage.setItem('ride-coins', '1')
    assert.equal(local['ride-coins'], '900')
    const third = page({ local, session })
    assert.equal(third.isRidePlain, undefined)
    assert.equal(third.localStorage.getItem('ride-coins'), '900')
})

test('copies of the version before: lost records come back, newer ones stay', () =>
{
    const local = new Store({ 'ride-aside-all': JSON.stringify({ 'ride-trail-2': 'old', 'ride-coins': '500' }), 'ride-aside': '{malformed', 'ride-coins': '20' }), window = page({ local })
    assert.equal(window.hasAside(), true)
    assert.equal(window.restoreRide(), true)
    assert.deepEqual([ local['ride-trail-2'], local['ride-coins'], local['ride-aside-all'], local['ride-aside'] ], [ 'old', '20', undefined, '{malformed' ])
    assert.equal(window.hasAside(), false)
})

test('blocked storage: the game starts, and what counts the tries outlives the page', () =>
{
    const first = page({ isBlocked: true })
    first.localStorage.setItem('ride-coins', '3')
    first.sessionStorage.setItem('ride-rescued', '2')
    first.sessionStorage.setItem('ride-session', 'secret')
    assert.equal(first.localStorage.getItem('ride-coins'), '3')
    assert.deepEqual(Object.keys(first.localStorage), [ 'ride-coins' ])
    assert.ok(!first.name.includes('secret'))
    const second = page({ isBlocked: true, name: first.name })
    assert.equal(second.sessionStorage.getItem('ride-rescued'), '2')
    assert.equal(page({ isBlocked: true, name: 'something else' }).sessionStorage.getItem('ride-rescued'), null)
})
