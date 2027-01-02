/**
 * What the driver is told for one second before a place, by the part of the trail. "if" names what must still be missing: who drives like that
 * already is told nothing (see World/cue-math.js). Arch and Gravel ask for nothing
 */
export const MESSAGES = {
    lamps: { icon: 'fog', words: 'Fog · lights on' },
    fog: { icon: 'fog', words: 'Fog · slow down' },
    ease: { icon: 'slip', words: 'Ease off' },
    low: { icon: 'down', words: 'Select low range' },
    steady: { icon: 'sand', words: 'Steady throttle' },
    depth: { icon: 'water', words: 'Check depth' },
    crawl: { icon: 'rock', words: 'Crawl slowly' },
    level: { icon: 'tilt', words: 'Hold your line' },
    centre: { icon: 'line', words: 'Stay centred' },
    winch: { icon: 'winch', words: 'Winch point' },
    space: { icon: 'paw', words: 'Give space' }
}

export const PARTS = {
    River: 'depth', Creek: 'depth', Spillway: 'depth', 'Wet roots': 'ease', 'Wet stone': 'ease', Clay: 'steady', 'Clay hole': 'steady', 'Clay ruts': 'centre', Tunnel: 'centre', Ridge: 'level', Washout: 'level',
    Ice: 'ease', Snow: 'ease', Roots: 'ease', 'Leaf track': 'ease',
    Sand: 'steady', 'Deep sand': 'steady', Mud: 'steady', 'Mud hole': 'steady', Swamp: 'steady',
    Ledges: 'crawl', 'Rock steps': 'crawl', 'Rock garden': 'crawl', 'Rock slabs': 'crawl', Logs: 'crawl', Twist: 'crawl', 'Hot tub': 'crawl', 'Cross axle': 'crawl', Crest: 'crawl',
    'Side slope': 'level', Fin: 'level', Rim: 'level', Slot: 'centre', 'Plank bridge': 'centre', Ruts: 'centre',
    Culvert: 'depth', 'Washed bank': 'winch', 'Washed road': 'level', 'Flooded street': 'depth', 'Flooded track': 'depth', Rubble: 'crawl', 'Cracked slabs': 'crawl'
}

/**
 * Where one sees little: [ from, to ] in metres of the trail. "far" is how far one sees in the middle of it, in metres, the same at
 * every quality. "wind" is how fast it drifts
 */
export const POCKETS = {
    peak: { far: 30, colours: [ '#e3e9f2', '#c3cfdf' ], wind: 1.1, places: [ [ 520, 640 ], [ 1430, 1575 ] ] },
    amazon: { far: 30, colours: [ '#dbe4d3', '#b3c5b6' ], wind: 0.35, places: [ [ 296, 392 ], [ 1180, 1290 ], [ 2262, 2390 ] ] },
    safari: { far: 32, colours: [ '#e0b27c', '#c08a58' ], wind: 1.9, places: [ [ 1080, 1200 ], [ 3352, 3470 ], [ 5030, 5170 ] ] },
    redrock: { far: 38, colours: [ '#e2b094', '#b98570' ], wind: 0.8, places: [ [ 1720, 1850 ], [ 4540, 4660 ], [ 5570, 5710 ] ] },
    japan: { far: 32, colours: [ '#dfe6e4', '#b4c4c2' ], wind: 0.45, places: [ [ 1990, 2110 ], [ 7300, 7440 ], [ 10520, 10640 ] ] },
    deadzone: { far: 34, colours: [ '#2c3944', '#1c2730' ], wind: 0.3, places: [ [ 2540, 2640 ], [ 4430, 4520 ], [ 9640, 9755 ] ] }
}
