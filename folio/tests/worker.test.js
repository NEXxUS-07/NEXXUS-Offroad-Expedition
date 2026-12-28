import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { createHash } from 'node:crypto'

const code = fs.readFileSync(new URL('../../sw.js', import.meta.url), 'utf8'), ORIGIN = 'https://game.test'
const hash = (text) => createHash('sha256').update(text).digest('hex')
const page = (version) => `<script type="module" src="/world/assets/${version}.js"></script>`

// A worker with stores in the memory, and a server that says what it is told to
const start = () =>
{
    const stores = new Map(), listeners = {}, clients = new Set(), server = {}
    const open = async (name) =>
    {
        stores.has(name) || stores.set(name, new Map())
        const items = stores.get(name), key = (path) => String(path?.url ?? path).replace(ORIGIN, '')
        return {
            match: async (path, { ignoreSearch } = {}) => { const found = [ ...items ].find(([ name ]) => ignoreSearch ? name.split('?')[0] === key(path).split('?')[0] : name === key(path)); return found && new Response(found[1]) },
            put: async (path, response) => { items.set(key(path), await response.text()) }, keys: async () => [ ...items.keys() ].map(name => ({ url: ORIGIN + name }))
        }
    }
    const self = { location: { origin: ORIGIN }, addEventListener: (name, listener) => { listeners[name] = listener }, clients: { get: async (id) => clients.has(id) ? { id } : undefined }, registration: {} }
    vm.runInNewContext(code, { self, caches: { open, keys: async () => [ ...stores.keys() ], delete: async (name) => stores.delete(name) }, Response, URL, crypto, Uint8Array, Map, Set, setTimeout, console,
        fetch: async (path) => { const name = String(path?.url ?? path).replace(ORIGIN, '').split('?')[0], answer = await server[name]; return answer === undefined ? new Response('', { status: 404 }) : new Response(answer) } })
    const deploy = (version, files = {}) =>
    {
        for(const name of Object.keys(server)) delete server[name]
        const all = { '/': page(version), [`/world/assets/${version}.js`]: `run ${version}`, ...files }
        Object.assign(server, all, { '/world/lock.json': JSON.stringify({ version, files: Object.fromEntries(Object.entries(all).map(([ name, text ]) => [ name === '/' ? '/index.html' : name, hash(text) ])) }) })
    }
    const tell = (data) => new Promise((resolve) => { listeners.message({ data, ports: [ { postMessage: resolve } ], waitUntil: () => {} }) })
    const ask = async (path, { mode = 'cors', clientId = '', resultingClientId = '' } = {}) => { let answer; listeners.fetch({ request: { url: ORIGIN + path, method: 'GET', mode, headers: new Headers() }, clientId, resultingClientId, respondWith: (promise) => { answer = promise } }); return (await answer).text() }
    return { stores, clients, server, deploy, tell, ask, keep: (version, more = []) => tell({ type: 'keep', version, paths: [ `/world/assets/${version}.js`, ...more ] }), kept: () => [ ...stores.keys() ].filter(name => name.startsWith('ride-good-')) }
}

test('back on the kept version: a file of the same name that changed on the server is the kept one', async () =>
{
    const it = start()
    it.deploy('index-one', { '/world/car.glb': 'car of one' })
    assert.equal(await it.keep('index-one', [ '/world/car.glb' ]), true)
    it.deploy('index-two', { '/world/car.glb': 'car of two' })
    assert.equal(await it.ask('/world/car.glb'), 'car of two')
    assert.equal(await it.tell({ type: 'back', version: 'index-two' }), true)
    assert.equal(await it.ask('/', { mode: 'navigate', resultingClientId: 'a' }), page('index-one'))
    assert.equal(await it.ask('/world/car.glb', { clientId: 'a' }), 'car of one')
    // The next good one is taken at once, the window from before stays whole
    it.deploy('index-three', { '/world/car.glb': 'car of three' })
    assert.equal(await it.ask('/', { mode: 'navigate', resultingClientId: 'b' }), page('index-three'))
    assert.equal(await it.ask('/world/car.glb', { clientId: 'b' }), 'car of three')
    assert.equal(await it.ask('/world/car.glb', { clientId: 'a' }), 'car of one')
    it.clients.add('a')
    assert.equal(await it.keep('index-three', [ '/world/car.glb' ]), true)
    assert.deepEqual(it.kept(), [ 'ride-good-index-one', 'ride-good-index-three' ])
    assert.equal(await it.ask('/world/car.glb', { clientId: 'a' }), 'car of one')
    it.clients.clear()
    it.deploy('index-four')
    await it.keep('index-four')
    assert.deepEqual(it.kept(), [ 'ride-good-index-four' ])
})

test('a version that is not whole, or was called bad meanwhile, never becomes the good one', async () =>
{
    const it = start()
    it.deploy('index-one')
    await it.keep('index-one')
    it.deploy('index-two', { '/world/car.glb': 'car' })
    it.server['/world/car.glb'] = 'cut o'
    assert.match((await it.keep('index-two', [ '/world/car.glb' ])).error, /Not as locked/)
    assert.deepEqual(it.kept(), [ 'ride-good-index-one' ])
    // Two windows: in one it fails, in the other one it is just being kept
    it.server['/world/car.glb'] = 'car'
    const [ back, kept ] = await Promise.all([ it.tell({ type: 'back', version: 'index-two' }), it.keep('index-two', [ '/world/car.glb' ]) ])
    assert.deepEqual([ back, kept ], [ true, false ])
    assert.deepEqual(it.kept(), [ 'ride-good-index-one' ])
    assert.equal(await it.ask('/', { mode: 'navigate' }), page('index-one'))
})
