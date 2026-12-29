/**
 * What a car carries, and what that does to it: weight, where its middle is, and how hard it is to turn. "tall" and "front" of cars.js are
 * those of a car at the start: full tank, the spare cans on the roof, the repair kits behind the seats. So a car that has all of them
 * drives as it always did, and each thing counts once
 */
export const KILOS = 880                    // For one unit of mass: 2.5 is about 2.2 tonnes
const FUEL = 0.75                           // Kilos of a litre of petrol
const CAN = 0.45                            // Of a tank, as Trail.js pours it
const STEEL = 5, KIT = 7                    // An empty can stays on the roof
export const START = { fuel: 1, cans: 2, kits: 1 }
export const PLACES = { tank: { x: - 1.05, tall: 0.5 }, roof: { x: - 0.25, tall: 1.95 }, floor: { x: - 0.7, tall: 0.85 } }

const finite = (value, other = 0) => Number.isFinite(value) ? value : other
export const getHeight = (tall) => - 0.64 + (tall - 0.68) * 1.3       // From metres above the ground to the frame of the body

// "extra": anything else, { kilos, place: 'roof' | 'floor' }
export const getCargo = ({ tank = 85 } = {}, { fuel = 1, cans = 0, kits = 0, pour = 0 } = {}, extra = []) =>
{
    const litres = tank * FUEL, count = Math.max(0, finite(cans))
    return [
        { kilos: litres * Math.min(1, Math.max(0, finite(fuel, 1))), place: 'tank' },
        // The one that is being poured is still up there with its rest
        { kilos: count * litres * CAN + litres * Math.max(0, finite(pour)) + Math.max(START.cans, count) * STEEL, place: 'roof' },
        { kilos: Math.max(0, finite(kits)) * KIT, place: 'floor' },
        ...extra
    ].map(({ kilos, place }) => ({ mass: Math.max(0, finite(kilos)) / KILOS, x: PLACES[place].x, y: getHeight(PLACES[place].tall), z: 0 }))
}

/**
 * "base": { mass, middle, inertia } of the car with the load "was". The same car with the load "now" instead. Inertia by the theorem of
 * the parallel axes, about its own middle each time
 */
export const reload = (base, was, now) =>
{
    const axes = [ 'x', 'y', 'z' ], items = [ { mass: base.mass, ...base.middle }, ...was.map(item => ({ ...item, mass: - item.mass })), ...now ]
    const mass = items.reduce((sum, item) => sum + item.mass, 0), middle = {}, inertia = {}
    for(const axis of axes)
        middle[axis] = items.reduce((sum, item) => sum + item.mass * item[axis], 0) / mass
    for(const axis of axes)
    {
        const [ a, b ] = axes.filter(other => other !== axis)
        inertia[axis] = base.inertia[axis] + items.reduce((sum, item) => sum + item.mass * ((item[a] - middle[a]) ** 2 + (item[b] - middle[b]) ** 2), 0)
    }
    return { mass, middle, inertia }
}

// Races and Extreme: everybody drives with the same weight from start to finish, as the best times were driven
export const isWeighed = (run) => !!run && run.mode !== 'race' && run.mode !== 'extreme' && !run.drill
