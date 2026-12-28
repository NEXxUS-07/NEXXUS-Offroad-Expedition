// The two watches over the speed, Quality.js and Load.js as they are, with a clock and a device that are made up. Nothing is drawn
import { registerHooks } from 'node:module'

const STUBS = { './Game.js': 'export const Game = { getInstance: () => globalThis.paceGame }', './Rescue.js': 'export const Rescue = { isSafe: false }' }
registerHooks({ resolve: (name, context, next) => STUBS[name] && /Game\/(Quality|Load)\.js/.test(context.parentURL) ? { url: `data:text/javascript,${encodeURIComponent(STUBS[name])}`, shortCircuit: true } : next(name, context) })
const from = process.env.PACE_SOURCES ?? new URL('../../sources/Game/', import.meta.url).href
const { Quality } = await import(`${from}Quality.js`), { Load } = await import(`${from}Load.js`)

// The page around them. "clock": { now } in milliseconds
export const setUp = ({ clock, isMobile = false, saved = {}, hertz = 60, speed = 10, battery = null, chip = 'A fast chip' }) =>
{
    const store = { ...saved }, sizes = [], listeners = []
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: isMobile ? 'Android Mobile' : 'Linux', maxTouchPoints: 0, hardwareConcurrency: 8, deviceMemory: 8 } })
    Object.assign(globalThis, {
        window: { devicePixelRatio: isMobile ? 2.6 : 1 }, location: { hash: '' }, addEventListener: () => {},
        document: { hidden: false, documentElement: { classList: { toggle: () => {} } }, createElement: () => ({ getContext: () => ({ getExtension: () => null, getParameter: () => chip }) }) },
        localStorage: { getItem: (key) => store[key] ?? null, setItem: (key, value) => { store[key] = value } }
    })
    Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => clock.now } })
    const realDate = Date.now
    Date.now = () => 1.8e12 + clock.now
    const game = globalThis.paceGame = {
        reveal: { step: 2 }, warmup: { isReady: true }, view: { chase: {} }, player: { steering: 0, accelerating: 1, braking: 0 }, overlay: { mesh: { visible: false } }, physicalVehicle: { xzSpeed: speed }, world: { trail: { run: {} } }, core: { errors: { add: (name, error) => { throw error } } },
        ticker: { events: { on: (name, callback) => { listeners.push(callback) } } }
    }
    const quality = game.quality = new Quality()
    game.viewport = { width: 800, height: 400, refresh: () => { sizes.push([ (clock.now - 1000) / 1000, quality.scale ]) } }
    const load = game.load = new Load()
    quality.show = null
    quality.period = 1 / hertz
    load.battery = battery
    return { game, store, listeners, sizes, done: () => { Date.now = realDate } }
}

/**
 * gap(i, state): milliseconds of image "i", state has the scale, the step of the details and the time. Every change of the size of the
 * picture is in "sizes", as [ second, scale ]
 */
export const ride = ({ gap, seconds = 30, isMobile = false, hertz = 60, speed = 10, work = 2, saved = {}, events = {}, steering = () => 0, battery = null, chip = 'A fast chip' }) =>
{
    const clock = { now: 1000 }, levels = [], { game, store, listeners, sizes, done } = setUp({ clock, isMobile, saved, hertz, speed, battery, chip }), { quality, load } = game
    const begin = quality.scale, state = { quality, load, game }
    let time = 0
    for(let i = 0; time < seconds; i++)
    {
        Object.assign(state, { time, scale: quality.scale, level: load.level, begin })
        const ms = gap(i, state)
        clock.now += ms
        time += ms / 1000
        game.player.steering = steering(time)
        events[i]?.(state)
        quality.watch(ms / 1000)
        quality.setWork(work)
        for(const listener of listeners)
            listener()
        quality.follow(ms / 1000)
        if(load.level !== (levels.at(- 1)?.[1] ?? 0))
            levels.push([ time, load.level ])
    }
    done()
    return { quality, load, sizes, levels, begin, later: quality.later, store }
}
export { Quality, Load }
