/**
 * Where everything stands at the headquarters. The same places as in scripts/headquarters.py, which builds the picture of it.
 * "x" to the right as a visitor sees it, "z" towards the visitor, both from the middle of a site
 */
export const START = { x: 85, z: 99, rotation: 2.356 }
const U = [ - 0.7071, - 0.7071 ], V = [ 0.7071, - 0.7071 ]
const at = (v, u) => [ START.x + V[0] * v + U[0] * u, START.z + V[1] * v + U[1] * u ]

const site = ([ x, z ], face = [ START.x, START.z ]) => ({ x, z, turn: Math.atan2(face[0] - x, face[1] - z) })
export const SITES = {
    sign: site(at(0, 6.6)),
    garage: site(at(- 11.4, 2.4)),
    trails: site(at(10, 3.6)),
    convoy: site([ 98.2, 84.4 ]),
    studio: site([ 97.6, 94.4 ]),
    records: site([ 95.8, 104.6 ]),
    news: site(at(- 8.4, 8.4)),
    school: site([ 91, 110.4 ], [ 91, 200 ]),
    bridge: site([ 70.6, 82 ], [ 92, 86 ])
}

export const toWorld = ({ x, z, turn }, a, b) => [ x + a * Math.cos(turn) + b * Math.sin(turn), z - a * Math.sin(turn) + b * Math.cos(turn) ]

// Solid: half of the width, height and depth, then the middle, and a tilt. Posts and walls, nothing that stands on a way
export const SOLID = {
    sign: [ [ 3.95, 0.75, 0.15, 0, 0.75, 0 ] ],
    garage: [ [ 2.95, 1.4, 0.1, 0, 1.4, - 2.1 ], [ 0.12, 1.4, 2.1, - 2.9, 1.4, 0 ], [ 0.12, 1.4, 2.1, 2.9, 1.4, 0 ], [ 0.8, 0.6, 0.35, - 1.8, 0.6, - 1.6 ], [ 1.1, 0.5, 0.35, 1.5, 0.5, - 1.6 ], [ 3.4, 0.1, 1.4, 0, 3.3, 1.25, 0.41 ], [ 3.4, 0.1, 1.4, 0, 3.3, - 1.25, - 0.41 ], [ 0.5, 0.6, 0.5, 3.7, 0.6, 1.3 ], [ 0.5, 0.3, 0.5, 4.6, 0.3, 0.7 ] ],
    trails: [ [ 4.9, 1.7, 0.2, 0, 1.7, 0 ] ],
    convoy: [ [ 1.2, 0.8, 1.4, - 2.9, 0.8, - 1.2 ], [ 1.3, 0.8, 1.5, 2.7, 0.8, - 1.5 ], [ 0.7, 0.25, 0.7, 0, 0.25, 1.6 ], [ 0.4, 0.5, 0.9, 4.25, 0.5, 1 ] ],
    studio: [ [ 3.1, 1.6, 0.15, 0, 1.6, - 1.7 ], [ 0.15, 1.6, 1.8, - 2.95, 1.6, 0 ], [ 0.15, 1.6, 1.8, 2.95, 1.6, 0 ], [ 3.1, 0.4, 0.15, 0, 0.4, 1.65 ], [ 0.4, 0.4, 0.4, - 3.7, 0.4, 1.6 ], [ 0.4, 0.4, 0.4, 3.7, 0.4, 1.6 ] ],
    records: [ [ 2.4, 1.5, 0.15, 0, 1.5, - 0.5 ], [ 1.75, 0.35, 0.45, 0, 0.35, 0.75 ] ],
    news: [ [ 1.5, 1.2, 0.12, 0, 1.2, 0 ] ],
    school: [ [ 0.12, 1.6, 0.12, - 8.2, 1.6, - 3.1 ], [ 0.12, 1.6, 0.12, - 8.2, 1.6, 3.1 ], [ 7, 0.12, 0.35, - 0.6, 0.12, - 3.1 ], [ 7, 0.12, 0.35, - 0.6, 0.12, 3.1 ] ],
    // The deck, its two ends and the ropes
    bridge: [ [ 1.65, 0.1, 11.7, 0, 0.58, 0 ], [ 1.65, 0.1, 1, 0, 0.33, 12.35, 0.33 ], [ 1.65, 0.1, 1, 0, 0.33, - 12.35, - 0.33 ], [ 0.08, 0.6, 11.7, 1.75, 1.2, 0 ], [ 0.08, 0.6, 11.7, - 1.75, 1.2, 0 ] ]
}

// Metres from one picture of the trail board to the next
export const TRAIL_STEP = 1.49

/**
 * What can be done there: site, place in front of it, words, and the name of what Headquarters.js does. Two are never closer than five
 * metres but for the trails, where the nearest one counts
 */
export const POINTS = [
    [ 'garage', 0, 3.4, 'Garage', 'garage' ],
    ...[ [ 'NEXX Peak', 'peak' ], [ 'Amazon', 'amazon' ], [ 'Safari', 'safari' ], [ 'Red Rock', 'redrock' ], [ 'Japan Expedition', 'japan' ], [ 'Dead Zone', 'deadzone' ] ].map(([ words, map ], i) => [ 'trails', (i - 2.5) * TRAIL_STEP, 2.2, words, map ]),
    [ 'convoy', 0, 4.6, 'Ride together', 'convoy' ],
    [ 'studio', 0, 3.3, 'Portfolio', 'studio' ],
    [ 'records', 0, 3.2, 'My records', 'records' ],
    [ 'news', 0, 2, 'What’s new', 'news' ],
    [ 'school', - 9.6, 0, 'Driving school', 'school' ]
]
// Where the car of the visitor waits: in the garage, the nose to the way out
export const PARKED = [ 'garage', 0.3, 0.15 ]
// Where a car stands to be looked at from all sides: in front of the garage, or beside that
export const BAYS = [ [ 0, 4.9 ], [ 5.4, 4.9 ], [ - 5.4, 4.9 ] ]
// Nothing grows on it: bushes and trees of the island whose middle is closer than that
export const GROUND = { x: 87, z: 98, reach: 12.5 }
export const isOutside = ({ position }) => Math.hypot(position.x - GROUND.x, position.z - GROUND.z) > GROUND.reach
