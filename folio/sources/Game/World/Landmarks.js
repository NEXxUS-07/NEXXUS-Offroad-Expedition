import { getDeadMaterial } from '../Worlds/deadzoneSurfaces.js'
import { getKit, isKit, KIT, KIT_SIZES } from '../../data/kit.js'
import * as THREE from 'three/webgpu'
import { attribute, color, cross, dFdx, dFdy, Fn, mix, normalWorldGeometry, positionWorld, smoothstep, texture, uniform, uv, varying, vec3, vec4 } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { Warmup } from '../Warmup.js'
import { sandstone } from '../Worlds/redrocks.js'
import { loadPictures, pictures, sendPicture } from './Wild.js'
import { soaked } from './Wet.js'
import { DEADZONE, JAPAN } from '../../data/lands.js'
import { Squares } from '../../data/squares.js'

const STEP = 3                                  // Metres between two points of a trail
const NEAR = 70, CLIFF = 130, BACK = 5          // Where the light version takes over, that of the heads in the cliff, and how much closer the full one comes back
const CLOSE = { house: 40, house2: 40, workshop: 45 }        // The houses of a street stand so close that only some can be the full ones
const STAY = 6                                  // Seconds after which a map that was left is thrown away
const PEAK = { x: 213, z: - 128, radius: 135 }
const ORIGIN = { x: 120, y: - 3.3, z: 0 }, getOrigin = (name) => name === 'japan' ? JAPAN : name === 'deadzone' ? DEADZONE : ORIGIN       // The lands lie around the island turned by half a circle, see Worlds/Land.js

// Simple shapes of the data that the models take the place of
const REPLACED = { peak: [ 'trailGate', 'cabin', 'tent' ], amazon: [ 'trailGate', 'hut', 'canoe' ], safari: [ 'trailGate', 'tent', 'tower', 'mound' ], redrock: [ 'trailGate', 'tent' ], japan: [ 'trailGate' ], deadzone: [ 'trailGate' ] }
// Not in front of a large building, one should see it
const TREES = [ 'fir', 'sapling', 'pine', 'gum', 'birch', 'kapok', 'jungle', 'acai', 'banana', 'bamboo', 'acacia', 'juniper', 'pinyon', 'cedar', 'cedar2', 'maple', 'maple2', 'grove', 'grove2', 'broadleaf', 'lowpine', 'snag' ]
const LARGE = { hero: 6, mill: 6, temple: 34, station: 6, covered: 3, covereddark: 3 }      // How many metres in front of it
// Moss, dust or snow on what looks up
const COVER = { peak: '#e9f0f8', amazon: '#5c7032', safari: '#bf9a6a', redrock: '#c98f68', japan: '#5b6f33', deadzone: '#3d4434' }

// Half of the width, metres to the back and to the front. The ground there is kept free of plants, and the floor is laid on it
const SIZES = {
    peak: { hero: [ 6.2, 4.6, 6 ] },
    amazon: { hero: [ 6.2, 3.6, 6.4 ], hut: [ 2.9, 2.6, 4.9 ], dock: [ 1.4, 8.6, 1.7 ], canoe: [ 2.4, 0.6, 0.6 ] },
    safari: { hero: [ 6, 4.4, 6.6 ], tower: [ 1.9, 1.9, 2.4 ], camp: [ 2.7, 2, 2 ], stores: [ 1.5, 0.9, 0.9 ] },
    redrock: { hero: [ 5.3, 3.2, 5.6 ], windpump: [ 1.7, 1.7, 1.7 ], camp: [ 2.7, 2.4, 1.8 ], rockfall: [ 2.4, 1.9, 2.1 ], relief: [ 29.5, 17, 5 ] },
    japan: {
        house: [ 4.9, 4.2, 4.6 ], house2: [ 4.2, 4.2, 5.2 ], mill: [ 7.2, 5.6, 4.9 ], workshop: [ 5.1, 3.9, 5 ], teashed: [ 2.8, 2.4, 2.6 ], temple: [ 6.6, 5.3, 15 ],
        keeperhut: [ 2.7, 1.5, 1.9 ], portaloffice: [ 3.1, 1.9, 3.6 ], forestryhut: [ 4, 1.8, 3.6 ], station: [ 5.6, 3.7, 2.8 ], relaymast: [ 1.5, 1.5, 1.5 ], camp: [ 2.7, 2.4, 1.8 ],
        portal: [ 9.6, 1.6, 2.4 ], portal2: [ 9.6, 1.6, 2.4 ], lantern: [ 0.5, 0.5, 0.5 ], shrine: [ 1.05, 0.95, 2.1 ], torii: [ 2, 0.4, 0.4 ], lanternpost: [ 0.5, 0.4, 0.5 ], mirror: [ 0.4, 0.4, 0.4 ], railcart: [ 2.8, 1, 1 ], pole: [ 0.5, 0.5, 0.5 ]
    },
    deadzone: { covered: [ 9, 6, 6 ], covereddark: [ 9, 6, 6 ], parapet: [ 3, 1.5, 0.3 ], retaining: [ 3.1, 1, 0.9 ], crag: [ 4, 3.6, 1.2 ], crag2: [ 3, 2.7, 0.9 ], headwall: [ 1.3, 0.7, 2.2 ], lamp: [ 0.9, 0.9, 0.9 ], barrier: [ 1.7, 0.5, 0.5 ], shelter: [ 2.5, 1.5, 1.7 ], reflector: [ 0.25, 0.25, 0.25 ], deadlamp: [ 0.6, 0.6, 0.6 ], cone: [ 0.3, 0.3, 0.3 ], camp: [ 2.7, 2.4, 1.8 ],
        booth: [ 2, 1.8, 2 ], bus: [ 5.6, 1.6, 1.6 ], van: [ 3, 1.6, 1.6 ], wreck: [ 2.2, 1.1, 1.1 ], rails: [ 3, 1.4, 1.4 ], signalbox: [ 3.4, 4.4, 1.4 ], trolley: [ 2, 1.2, 1.2 ], buggy: [ 1.6, 0.9, 0.9 ], flats: [ 11.5, 9.6, 2.2 ], laundry: [ 7, 8.6, 2.6 ], hospital: [ 21.6, 11.6, 6.4 ], ambulance: [ 3, 1.6, 1.6 ],
        school: [ 13.6, 10, 3.4 ], playground: [ 6.6, 2, 2.6 ], ferris: [ 11, 4.4, 4.4 ], fair: [ 7.4, 5.4, 5.4 ], digger: [ 3.4, 1.8, 1.8 ], crane: [ 9.6, 2.6, 2.6 ], tank: [ 9.2, 3.4, 4.2 ], works: [ 12.6, 12.6, 2.4 ], tents: [ 7, 4.4, 3.4 ], stall: [ 10.4, 6, 7 ], garage: [ 8, 9.6, 2.4 ], pylon: [ 2.8, 2.8, 2.8 ],
        pier: [ 1.2, 1.2, 1.2 ], eye: [ 0.9, 0.9, 0.6 ], sign: [ 0.4, 0.4, 0.4 ], trestle: [ 6, 2.4, 2.4 ], busstop: [ 2.6, 1.1, 1.5 ], signal: [ 0.5, 0.4, 0.6 ], pump: [ 0.7, 0.5, 0.7 ], outlet: [ 2.3, 0.6, 1.3 ], pipes: [ 7.8, 1.1, 1.1 ], railbreak: [ 0, 0, 0 ],
        drainwall: [ 3, 0.5, 0.5 ], rockfall: [ 4.2, 1, 1.2 ], shoulder: [ 3, 1, 1 ], shoulder2: [ 3, 1, 1 ], luggage: [ 0.8, 0.3, 0.3 ], depot: [ 8.2, 10.2, 1.8 ]
    }
}

// At which metre of the trail, how many metres to its side, and how far turned away from looking at it. "floor" is the height: of the road, the
// highest or the lowest ground below, the ground in front of the stairs, the water, that in the middle, or so many metres above the road.
// scripts/landmarks.py makes the parts
const PLACES = {
    peak: [
        [ 'start', 22 ], [ 'hero', 303, 13, 0, 'top' ],
        ...[ [ 1179, 5.2 ], [ 1218, 5.2 ], [ 1251, 5.2 ], [ 1284, - 5.4 ], [ 1323, 5.2 ], [ 1383, - 5.4 ], [ 1416, - 5.4 ], [ 1461, 5.2 ], [ 1554, 5.2 ], [ 1581, 5.2 ], [ 1647, 5.2 ], [ 1674, 5.2 ], [ 1713, 5.2 ], [ 1944, 5.2 ], [ 1977, 5.2 ] ].map(place => [ 'pole', ...place ])
    ],
    amazon: [
        [ 'start', 39 ], [ 'hero', 897, - 17, 0, 'foot' ], [ 'hero', 2283, - 16, 0, 'foot' ], [ 'dock', 909, - 18.5, 0, 'water' ], [ 'canoe', 913, - 23, 1.4, 'water' ]
    ],
    safari: [ [ 'start', 63 ], [ 'hero', 1743, 14.5, 0, 'top' ], [ 'tower', 1760, 11 ], [ 'stores', 1752, 6.6, 0, 'low' ] ],
    redrock: [
        [ 'start', 63 ], [ 'hero', 5943, - 19.5, 0, 'top' ], [ 'windpump', 5924, 12, 0.6 ], [ 'relief', 3045, 0, 0, 'low' ],
        ...[ [ 282, 7.4 ], [ 741, - 7.4 ], [ 1227, - 7.4 ], [ 1668, 7.4 ], [ 2568, 7.4 ], [ 3513, 8.2 ], [ 4854, - 7.4 ], [ 5700, 7.4 ], [ 6582, 7.4 ], [ 7437, - 8.2 ], [ 8112, 7.4 ] ].map(([ metres, side ]) => [ 'rockfall', metres, side, metres, 'low' ])
    ],
    japan: [
        [ 'start', 21 ],
        // The village: house by house on both sides of the stone street, some with the gable to it. The mill at the bridge with its wheel in the river
        [ 'house', 38, - 10.9, 0.02, 'top' ], [ 'house2', 48.1, - 12, - 0.04, 'top' ], [ 'house', 58.3, - 11, 0.06, 'top' ], [ 'house2', 69, - 11.3, - 1.59, 'top' ], [ 'house2', 78.4, - 11.8, 0.04, 'top' ], [ 'house', 88.1, - 10.9, - 0.06, 'top' ],
        [ 'house', 99.5, - 11.7, 1.59, 'top' ], [ 'house', 109.8, - 11, - 0.04, 'top' ], [ 'house2', 119.7, - 12.3, 0.06, 'top' ], [ 'house', 129.2, - 11.2, - 0.02, 'top' ], [ 'house2', 139.8, - 10.5, - 1.53, 'top' ], [ 'house2', 148.5, - 12, - 0.06, 'top' ],
        [ 'house', 159.2, - 11, 0.02, 'top' ], [ 'house', 168.8, - 12, 1.53, 'top' ], [ 'house', 178.9, - 11.2, 0.06, 'top' ], [ 'house2', 188.6, - 11.5, - 0.02, 'top' ], [ 'house', 198.5, - 11.4, 0.04, 'top' ], [ 'house2', 209.9, - 10.7, - 1.63, 'top' ],
        [ 'house2', 221.6, - 12.3, 0.02, 'top' ], [ 'house', 233.5, - 11.2, - 0.04, 'top' ], [ 'house', 247.4, - 11.2, 1.63, 'top' ], [ 'house', 260.8, - 11.4, - 0.02, 'top' ], [ 'house2', 272.9, - 11.7, 0.04, 'top' ], [ 'house', 284.6, - 11.7, - 0.06, 'top' ],
        [ 'house2', 297, - 10.8, - 1.55, 'top' ], [ 'house2', 307.4, - 11.5, - 0.04, 'top' ], [ 'house', 318.1, - 11.4, 0.06, 'top' ],
        [ 'workshop', 62, 11.2, - 0.03 ],
        [ 'house2', 40, 11.5, 0.02, 'top' ], [ 'house', 49.8, 11.4, - 0.04, 'top' ], [ 'house2', 73.6, 10.7, 1.63, 'top' ], [ 'house', 85.3, 11.7, - 0.02, 'top' ], [ 'house2', 103.4, 11.8, 0.04, 'top' ], [ 'house', 114, 10.9, - 0.06, 'top' ],
        [ 'house2', 125, 12, 0.02, 'top' ], [ 'house', 136.1, 11, - 0.04, 'top' ], [ 'house2', 148.5, 11.3, 1.63, 'top' ], [ 'house', 159.9, 11.2, - 0.02, 'top' ], [ 'house2', 170.7, 11.5, 0.04, 'top' ], [ 'house', 181.5, 11.4, - 0.06, 'top' ],
        [ 'house2', 191.8, 11.7, 0.02, 'top' ], [ 'house', 202.5, 11.7, - 0.04, 'top' ], [ 'house2', 213.1, 10.8, 1.63, 'top' ], [ 'house', 222.7, 10.9, - 0.02, 'top' ], [ 'house2', 232.2, 12, 0.04, 'top' ], [ 'house', 241.3, 11, - 0.06, 'top' ],
        [ 'house2', 252.7, 12.3, 0.02, 'top' ], [ 'house', 262.1, 11.2, - 0.04, 'top' ], [ 'house2', 272.4, 10.5, 1.63, 'top' ], [ 'house', 281.7, 11.4, - 0.02, 'top' ], [ 'house2', 291, 11.7, 0.04, 'top' ], [ 'house', 301.7, 11.7, - 0.06, 'top' ],
        [ 'house2', 311.3, 11.8, 0.02, 'top' ], [ 'house', 320.9, 10.9, - 0.04, 'top' ],
        [ 'mirror', 302, 6.4 ], [ 'mill', 383.75, - 15.2, 0.07, 0.2 ],
        // Their arms across the way, the lines along it: Japan.js hangs them up
        ...[ [ 104, - 5.6 ], [ 150, - 5.6 ], [ 182, 5.6 ], [ 228, - 5.6 ], [ 286, 5.6 ], [ 330, - 6.2 ], ...Array.from({ length: 11 }, (_, i) => [ 392 + i * 48, 6.6 ]) ].map(place => [ 'pole', ...place, Math.PI / 2 ]),
        [ 'teashed', 1759, 8.8 ], [ 'keeperhut', 3958, - 8.6, 0.1 ], [ 'temple', 4038, - 41, 0.38, 'top' ],
        // A hall one drives towards, up on the left before the first tunnel, with steps down the slope. Small shrines beside the way
        [ 'temple', 4396.5, - 35.4, - 0.63, 6.5 ], ...[ [ 1330, 9 ], [ 2604, 9 ], [ 3896, 9 ], [ 4246, 10.4 ] ].map(place => [ 'shrine', ...place ]), [ 'torii', 1330, 6.4 ], [ 'torii', 4246, 6.8 ],
        ...[ [ 31, - 6 ], [ 174, - 5.5 ], [ 3992, - 5.4 ], [ 4012, - 5.4 ], [ 4072, - 5.4 ], [ 4098, - 5.4 ], [ 4128, - 5.4 ], [ 4160, - 5.4 ], [ 4404, - 5 ], [ 4404, 5 ] ].map(place => [ 'lantern', ...place ]),
        ...[ [ 64, - 5.5 ], [ 131, 5.5 ], [ 218, 5.5 ], [ 278, - 5.5 ], [ 4196, - 5.4 ], [ 4232, - 5.4 ], [ 4270, - 5.4 ], [ 4310, - 5.4 ], [ 4350, - 5.4 ], [ 4386, - 5.2 ] ].map(place => [ 'lanternpost', ...place ]),
        // Both ends of each tunnel. The far one looks the other way
        [ 'portal', 4422 ], [ 'portal', 4503, 0, Math.PI ], [ 'portal2', 5400 ], [ 'portal2', 5511, 0, Math.PI ], [ 'portal2', 5700 ], [ 'portal2', 6012, 0, Math.PI ],
        [ 'portaloffice', 5049.5, 10.6 ], [ 'railcart', 5252, - 7.4, 0.04 ], [ 'forestryhut', 7060, - 9.6, 0.08 ], [ 'station', 11970, 14.6, - 0.12, 'road' ], [ 'relaymast', 11958, 13.2 ]
    ],
    // The stretch around the blocked culvert. Each "lamp" burns: 150 metres to the next one, see Worlds/DeadZone.js
    deadzone: [
        [ 'start', 21 ],
        ...[ [ 3318, 5.2 ], [ 3348, 5.2 ], [ 3378, 5.3 ], [ 3408, 5.2 ], [ 3438, 5.2 ], [ 3474, - 5.2 ], [ 3504, 5.2 ], [ 3540, 5.2 ], [ 3656, 5.2 ], [ 3686, 5.2 ], [ 3716, 5.2 ], [ 3752, 5.2 ], [ 3790, 5.2 ], [ 3860, 5.2 ], [ 3930, 5.2 ] ].map(place => [ 'reflector', ...place ]),
        [ 'headwall', 3602, 5.4, 0, 'low' ], [ 'lamp', 3598, 7.4, 0, 'middle' ], [ 'barrier', 3583, 5.6, 0.5, 'middle' ], [ 'cone', 3590, 3.9, 0, 'middle' ], [ 'cone', 3596, 3.9, 0, 'middle' ], [ 'deadlamp', 3336, - 7, 0, 'middle' ], [ 'deadlamp', 3420, - 7, 0, 'middle' ], [ 'deadlamp', 3700, - 7.2, 0, 'middle' ],
        [ 'shelter', 3744, 8.6, 0, 'middle' ], [ 'lamp', 3752, 7.2, 0, 'middle' ],
        // Of the owner's roadside kit: what this road did not have yet
        [ 'busstop', 2406, 8.6, 0, 'middle' ], [ 'signal', 6456, 7.5, 1.1, 'middle' ], [ 'pump', 9248, 7.6, 0, 'middle' ], [ 'pump', 9404, 7.6, 0, 'middle' ], [ 'outlet', 10629, 10.2, 0, 0.5 ], [ 'pipes', 6830 ], [ 'pipes', 15160 ],
        // And of its second part: the broken end of the railway on both sides of the road, the walls of the flooded street, edges that were washed out, a hall
        [ 'railbreak', 5902, 7, - Math.PI / 2, 0 ], [ 'railbreak', 5902, - 7, - Math.PI / 2, 0 ], ...Array.from({ length: 30 }, (_, i) => [ 'drainwall', 9778 + (i >> 1) * 6, i % 2 ? 6.3 : - 6.3, 0, - 0.12 ]),
        [ 'shoulder', 13008, - 5.6, Math.PI, 0.03 ], [ 'shoulder2', 13014, - 5.6, Math.PI, 0.03 ], [ 'shoulder2', 12810, - 5.6, Math.PI, 0.03 ], [ 'shoulder', 15756, 5.6, Math.PI, 0.03 ], [ 'shoulder', 15774, - 5.6, Math.PI, 0.03 ], [ 'shoulder2', 15780, 5.6, Math.PI, 0.03 ],
        [ 'luggage', 2410, 7.6, 0.3, 'middle' ], [ 'depot', 16541, - 14.5, 0, 'middle' ]
    ]
}
// The wheel of the mill turns on a shaft in its left wall: where that is from the middle of the mill, HUB in scripts/landmarks.py
const HUB = [ - 5.25, - 1.6, 0.3 ]
// The cliff stands across the way out of a slot, where the trail bends: at x, z of the land, looking at who comes. Seen from metre 3009 to 3081
const RELIEF = { x: 312, z: - 480, angle: 135 / 180 * Math.PI, up: 5.4 }

// A gate stands a metre behind the line of its cache, or further where a winch needs the tree beside the way
const SHIFTED = { peak: { 339.3: 3, 1097.8: 4 } }
export const getGate = (name, metres) => metres + (SHIFTED[name]?.[metres] ?? 1)

// On NEXX Peak the caches stand on slopes: its camps have ledges of their own along the way, [ metre, metres to the side ]. See TrailGates.js
export const CAMPS = { peak: [ [ 360, 7 ], [ 480, 8 ], [ 964, 7 ] ] }
const ROOM = 4.4                                // Metres around the middle of such a camp without plants and stones

const kept = new Map()

// The roads that were cut into the cliffs of the Dead Zone, data.cuts: [ from, to, side of the wall, metres up, metres down ]. Blocks of rock at the foot
// of the walls, walls of concrete that hold some of them, and the edge above the deep ravines: no road stands in the air by itself
const OVER = new Set([ 'covered', 'covereddark', 'parapet', 'retaining', 'pipes', 'drainwall' ])
const getCliffs = (data, getPlace) =>
{
    const list = [], free = (metres, room) => ![ ...data.checks, 1400, 6400, 9700, 12800, 13387 ].some(check => Math.abs(check - metres) < room)
    const isHeld = (metres, side, room) => { const { x, z } = getPlace(metres, side); return data.anchors.some(([ , ax, az ]) => Math.hypot(ax - x, az - z) < room) }
    for(const [ from, count ] of data.halls)          // From there so many pieces of 12 metres
        for(let i = 0; i < count; i++)
            list.push([ i % 3 === 1 ? 'covereddark' : 'covered', from + i * 12 ])
    data.cuts.forEach(([ from, to, wall, , down ], n) =>
    {
        // A third of the walls is held, where the cut is at its full height
        const start = from + 34, held = n % 3 === 1 ? 5 : n % 3 === 2 ? 3 : 0
        for(let i = 0; i < held; i++)
            if(start + i * 6 < to - 30 && free(start + i * 6, 14))
                list.push([ 'retaining', start + i * 6, wall * 6.95, 0, 0 ])
        for(let metres = start + held * 6 + 9, i = n; metres < to - 22; i++)
        {
            const isLarge = i * 0.618 % 1 > 0.5, isFallen = i * 0.382 % 1 > 0.58, side = wall * (isFallen ? 6.95 : isLarge ? 8.1 : 7.5)
            if(free(metres, 16) && !isHeld(metres, side, 5))
                list.push([ isFallen ? 'rockfall' : isLarge ? 'crag' : 'crag2', metres, side, (i * 0.37 % 1 - 0.5) * (isFallen ? 0.24 : 0.7), isFallen ? 'middle' : 'low' ])
            metres += 19 + (i * 0.733 % 1) * 30
        }
        if(down < 19)
            return
        const long = Math.min(17, Math.floor((to - from - 70) / 6)), first = (from + to) / 2 - long * 3
        for(let i = 0; i < long; i++)
            if(free(first + i * 6, 12))
                list.push([ 'parapet', first + i * 6, - wall * 6.1, 0, - 0.04 ])
    })
    return list
}

/**
 * Where everything of a map stands, in the coordinates of its data: { part, x, y, z, angle, scale, metres }. "getHeight" is that of the ground
 * there. Who is on the way sees the front of a gate, everything else looks at the trail
 */
export const getPlaces = (name, data, getHeight) =>
{
    if(kept.has(name))
        return kept.get(name)
    const { points, checks, anchors, plants = {}, river } = data
    const getPlace = (metres, side = 0) =>
    {
        const t = Math.min(points.length - 1.001, metres / STEP), i = Math.floor(t), a = points[i], b = points[i + 1], k = t - i
        const x = b[0] - a[0], z = b[1] - a[1], length = Math.hypot(x, z) || 1
        return { x: a[0] + x * k - z / length * side, z: a[1] + z * k + x / length * side, y: a[2] + (b[2] - a[2]) * k, angle: Math.atan2(- z, x) }
    }
    const getNearest = (x, z) => points.reduce((best, point, i) => { const away = Math.hypot(point[0] - x, point[1] - z); return away < best.away ? { away, i } : best }, { away: Infinity }).i
    const list = []
    const add = (part, place, floor, scale = 1, metres = 0) =>
    {
        const { x, z, angle } = place, [ wide = 0, back = 0, front = 0 ] = SIZES[name][part] ?? [], cos = Math.cos(angle), sin = Math.sin(angle)
        const at = (across, along) => getHeight(x + cos * across + sin * along, z - sin * across + cos * along)
        const all = [ - 1, - 0.5, 0, 0.5, 1 ].flatMap(i => [ - back, - back / 2, 0, front / 2, front ].map(along => at(i * wide, along)))
        const y = typeof floor === 'number' ? place.y + floor : floor === 'road' ? place.y : floor === 'top' ? Math.max(...all) - 0.12 : floor === 'low' ? Math.min(...all) - 0.08 : floor === 'slope' ? (Math.min(...all) * 2 + at(0, 0)) / 3 - 0.13 : floor === 'foot' ? at(0, front)
            : floor === 'water' ? Math.max(at(0, 0) - 0.05, river.reduce((best, point) => { const away = Math.hypot(point[0] - x, point[1] - z); return away < best.away ? { away, y: point[2] } : best }, { away: Infinity }).y) : at(0, 0) - 0.12
        list.push({ part, x, y: y + (place.up ?? 0), z, angle, scale, metres })
    }
    for(const [ part, metres, side = 0, turn = 0, floor = side ? 'middle' : 'road' ] of [ ...PLACES[name], ...data.places ?? [], ...data.cuts ? getCliffs(data, getPlace) : [] ])
    {
        const place = part === 'relief' ? { ...RELIEF } : getPlace(metres, side)
        // As the board with the name of the map, which looks two points ahead
        if(part === 'start' && name !== 'peak')
            place.angle = Math.atan2(points[metres / STEP][1] - points[metres / STEP + 2][1], points[metres / STEP + 2][0] - points[metres / STEP][0])
        if(part !== 'relief')
            place.angle += side ? (side > 0 ? Math.PI : 0) + turn : turn - Math.PI / 2
        add(part, place, floor, 1, metres)
        if(part === 'mill')
        {
            const { x, y, z, angle } = list.at(- 1), cos = Math.cos(angle), sin = Math.sin(angle)
            list.push({ part: 'wheel', x: x + cos * HUB[0] + sin * HUB[2], y: y + HUB[1], z: z - sin * HUB[0] + cos * HUB[2], angle, scale: 1, metres })
        }
    }
    // A gate at every cache, just behind the line. The boards of World/TrailGates.js hang in some of them
    for(const metres of checks)
    {
        const at = getGate(name, metres), place = getPlace(at)
        add('checkpoint', { ...place, angle: place.angle - Math.PI / 2 }, 'road', 1, at)
    }
    // The huts, tents, towers and mounds of the data get a better shape: a little further from the way, and huts and tents in front of the gate
    const inside = (x, z) => list.some(place => isInside(name, place, x, z, 1.6)) || (data.pools ?? []).some(([ poolX, poolZ, , radius ]) => Math.hypot(poolX - x, poolZ - z) < radius + 1)
    for(const [ type, part, away, back ] of [ [ 'hut', 'hut', 11, 10 ], [ 'canoe', 'canoe', 7.5, 0 ], [ 'tent', 'camp', 7.6, 7 ], [ 'tower', 'tower', 8.8, 0 ] ])
        for(const [ x, z, , scale ] of REPLACED[name].includes(type) ? plants[type] ?? [] : [])
        {
            // Of two tents that stand side by side the smaller one is what the car brought
            const i = getNearest(x, z), road = getPlace(i * STEP), side = Math.sign((x - road.x) * Math.sin(road.angle) + (z - road.z) * Math.cos(road.angle)), isStores = type === 'tent' && scale < 1
            const getSpot = (metres) => { const place = getPlace(metres, side * (isStores ? 8.5 : away)); place.angle += side > 0 ? Math.PI : 0; return place }
            // Nor where a winch needs a tree
            const metres = [ 0, 2, 4, 8 ].map(more => i * STEP - (isStores ? 0 : back + more)).find((metres) => { const place = { part, ...getSpot(metres) }; return !anchors.some(([ , anchorX, anchorZ ]) => isInside(name, place, anchorX, anchorZ, 0.7)) }) ?? i * STEP - back
            const place = getSpot(metres)
            // The door of a tent is to the right
            if(type === 'tent' && !isStores)
                place.angle -= Math.PI / 2
            if(!isStores || name === 'safari')
                add(isStores ? 'stores' : part, place, { hut: 'foot', canoe: 'water', tower: 'middle' }[type] ?? (isStores ? 'low' : 'slope'), 1, metres)
        }
    if(name === 'safari')
        for(const [ x, z, turn, size ] of plants.mound)
        {
            const i = getNearest(x, z), [ roadX, roadZ ] = points[i], length = Math.hypot(x - roadX, z - roadZ), far = Math.max(1, 5.9 / length), scale = Math.min(size, (length * far - 4.65) / 1.5)
            const place = { x: roadX + (x - roadX) * far, z: roadZ + (z - roadZ) * far, angle: turn }
            if(inside(place.x, place.z))
                continue
            const around = [ 0, 1, 2, 3, 4, 5, 6, 7 ].map(k => getHeight(place.x + Math.cos(k * Math.PI / 4) * scale, place.z + Math.sin(k * Math.PI / 4) * scale))
            list.push({ part: 'mound', ...place, y: Math.min(...around) - 0.1, scale, metres: i * STEP })
        }
    for(const [ part, x, z, y, angle, lean ] of data.kit ?? [])
        // Not where the edge of the road is a wall, or a hall stands over it
        if(!data.cuts || part === 'streetdash' || !list.some(place => OVER.has(place.part) && Math.hypot(place.x - x, place.z - z) < 9 && isInside(name, place, x, z, 0.9)))
            list.push({ part, x, y, z, angle, lean, scale: 1, metres: 0, isKit: true })
    if(KIT[name])
        list.push(...getKit(name, data, getPlace, getHeight, (x, z) => !inside(x, z)))
    list.anchors = anchors
    list.camps = (CAMPS[name] ?? []).map(([ metres, side ]) => getPlace(metres, side))
    kept.set(name, list)
    return list
}

const getSize = (name, part) => SIZES[name][part] ?? KIT_SIZES[part.replace(/_[abc]$/, '')]

// On the ground of a building, or less than "more" metres from it. "ahead": where one looks at it from
const isInside = (name, { part, x: placeX, z: placeZ, angle }, x, z, more, ahead = 0) =>
{
    const size = getSize(name, part), dx = x - placeX, dz = z - placeZ, cos = Math.cos(angle), sin = Math.sin(angle), across = dx * cos - dz * sin, along = dx * sin + dz * cos
    return !!size && Math.abs(across) < size[0] + more && along > - size[1] - more && along < size[2] + more + ahead
}

// For Worlds/Land.js and World/Biomes.js: is something of the data not needed any more? Because a model takes its place, or stands there
export const isCleared = (name, places, type, x, z) =>
{
    // The tents elsewhere on the island stay
    if(name === 'peak' && Math.hypot(x - PEAK.x, z - PEAK.z) > PEAK.radius)
        return false
    if(REPLACED[name].includes(type))
        return true
    const near = getSquares(name, places)
    // What belongs to the way stays, and so do the trees that a winch holds on to
    if([ 'fuelCache', 'bridge', 'ring', 'coin', 'boost', 'marker', 'liana' ].includes(type) || near.anchors.at(x, z).some(([ , anchorX, anchorZ ]) => Math.hypot(anchorX - x, anchorZ - z) < 1))
        return false
    if(places.camps.some(camp => Math.hypot(camp.x - x, camp.z - z) < ROOM))
        return true
    const isTree = TREES.includes(type)
    return near.places.at(x, z).some(place => LARGE[place.part] && isTree ? isInside(name, place, x, z, 4, LARGE[place.part]) : isInside(name, place, x, z, 0.7))
}

// Japan asks for tens of thousands of plants, with hundreds of places each time
const getSquares = (name, places) =>
{
    if(places.squares)
        return places.squares
    const squares = places.squares = { places: new Squares(), anchors: new Squares(4) }
    for(const place of places)
    {
        const size = getSize(name, place.part)
        size && squares.places.add(place.x, place.z, Math.hypot(size[0] + 4, Math.max(size[1], size[2] + (LARGE[place.part] ?? 0)) + 4), place)
    }
    for(const anchor of places.anchors)
        squares.anchors.add(anchor[1], anchor[2], 1, anchor)
    return squares
}

/**
 * Buildings, gates at the start and at every cache, camps, and the heads in the cliff of Red Rock. One file for each map, world/landmarks,
 * that is loaded for the map the rider is on and thrown away some seconds after leaving it. Far away stands a light version of each part
 */
export class Landmarks
{
    constructor()
    {
        this.game = Game.getInstance()
        this.name = null
        this.wanted = null
        this.away = 0
        this.wait = 0
        this.known = 0
        this.items = []
        this.colliders = []
        this.night = uniform(0)
        this.object = new THREE.Object3D()
    }

    // The map around the camera
    getName()
    {
        const { worlds, view, world } = this.game, { trail } = world, eye = view.camera.position
        if(!trail || worlds?.isAway)
            return null
        const name = trail.run?.map ?? (Math.hypot(eye.x - PEAK.x, eye.z - PEAK.z) < PEAK.radius ? 'peak' : worlds?.getRing(eye.x, eye.z))
        return name && trail.maps[name] && (name === 'peak' || worlds?.getLand(name)?.isShown) ? name : null
    }

    // The strip that every surface is taken from: slopes of the small shapes in red and green, brightness in blue
    getMaterial(name, picture)
    {
        if(name === 'deadzone')
            return getDeadMaterial(picture, this.night, color(COVER[name]))
        const { lighting, fog, quality: { isMobile } } = this.game, base = attribute('color', 'vec4').rgb, more = attribute('color_1', 'vec4')
        const strip = texture(picture, uv()), side = varying(normalWorldGeometry).normalize()
        const normalNode = isMobile ? side : Fn(() =>
        {
            const n = side.toVar(), across = dFdx(positionWorld).toVar(), down = dFdy(positionWorld).toVar(), a = dFdx(uv()).toVar(), b = dFdy(uv()).toVar()
            const first = cross(down, n).toVar(), second = cross(n, across).toVar()
            const u = first.mul(a.x).add(second.mul(b.x)).toVar(), v = first.mul(a.y).add(second.mul(b.y)).toVar(), size = u.dot(u).max(v.dot(v)).max(1e-9).inverseSqrt()
            const slope = strip.xy.sub(0.5).mul(1.5).toVar()
            return n.sub(u.mul(size).mul(slope.x)).sub(v.mul(size).mul(slope.y)).normalize()
        })()
        const material = new MeshDefaultMaterial({ hasWater: false, hasLightBounce: false, normalNode, colorNode: Fn(() =>
        {
            const result = base.mul(strip.z.mul(1.35).add(0.28)).toVar()
            // A phone has no normals from the picture, but the light on the small shapes
            if(isMobile)
                result.mulAssign(strip.y.sub(0.5).mul(- 0.7).add(1))
            result.assign(mix(result, color(COVER[name]).mul(more.a.mul(0.6).add(0.4)), smoothstep(0.55, 0.8, side.y).mul(more.g)))
            // Rain makes it darker, smooth things less. A window is a dark pane by day
            result.mulAssign(soaked.mul(more.r).mul(0.38).oneMinus())
            return mix(result, result.mul(vec3(0.42, 0.44, 0.5)), more.b.mul(this.night.oneMinus()))
        })() })
        // Lamps and windows are lit from inside
        const seen = material.outputNode
        material.outputNode = Fn(() =>
        {
            const result = vec4(seen).toVar()
            return vec4(result.rgb.add(base.mul(more.b).mul(this.night.mul(1.5).add(0.12)).mul(fog.strength.oneMinus())), result.a)
        })()
        return material
    }

    // The carved cliff is of the same beds as the land around it. Their shade, and that of the sun on its way, is baked. Close by one sees the
    // stone itself: "stone" is the picture of scripts/cliff.py, twelve metres wide, laid on from the front and from the sides
    getCliffMaterial(stone)
    {
        const own = varying(normalWorldGeometry).normalize(), p = positionWorld, size = 1 / 12
        const wall = Fn(() =>
        {
            const isSide = own.x.abs().greaterThan(own.z.abs())
            return texture(stone, isSide.select(p.zy, p.xy).mul(size)).rgb
        })().toVar()
        const normalNode = Fn(() =>
        {
            const n = own.toVar(), lean = wall.xy.sub(0.5).mul(1.7).mul(n.y.abs().smoothstep(0.92, 0.55)).toVar(), isSide = n.x.abs().greaterThan(n.z.abs())
            return n.sub(isSide.select(vec3(0, lean.y, lean.x), vec3(lean.x, lean.y, 0))).normalize()
        })()
        return new MeshDefaultMaterial({ hasWater: false, hasLightBounce: false, normalNode, colorNode: Fn(() =>
        {
            const n = own.toVar(), side = n.x.abs().greaterThan(n.z.abs()).select(p.zy, p.xy)
            const near = texture(pictures.detail, n.y.lessThan(0.7).select(side, p.xz).mul(0.19)).rgb.toVar(), far = texture(pictures.detail, p.xz.mul(0.031).add(0.37)).rgb.toVar()
            const rock = sandstone({ p: p.xz, side: n, near, far }).div(vec3(0.46, 0.235, 0.145))
            return attribute('color', 'vec4').rgb.mul(mix(vec3(1), rock, 0.5)).mul(wall.z.mul(1.5).add(0.12)).mul(1.5)
        })() })
    }

    // The files of a map. Asked for while it loads: they are there with its first picture then
    getFiles(name)
    {
        // Only this map has the carved cliff
        return [ `landmarks/${name}.glb?cb=1`, 'landmarks/surface.webp?cb=1', ...name === 'redrock' ? [ `landmarks/cliff${this.game.quality.isMobile ? '-small' : ''}.webp?cb=1` ] : [] ]
    }

    fetch(name)
    {
        const files = this.getFiles(name)
        return this.game.resourcesLoader.load([
            [ 'model', files[0], 'gltf' ],
            [ 'picture', files[1], 'texture', (resource) => { resource.flipY = false; resource.wrapS = THREE.RepeatWrapping; resource.anisotropy = 4 } ],
            ...files[2] ? [ [ 'stone', files[2], 'texture', (resource) => { resource.wrapS = resource.wrapT = THREE.RepeatWrapping; resource.anisotropy = 4 } ] ] : []
        ])
    }

    async load(name)
    {
        if(this.loading === name || this.name === name)
            return
        this.loading = name
        const { resourcesLoader, world: { trail }, worlds, terrain, scene } = this.game, files = this.getFiles(name)
        try
        {
            const [ { model, picture, stone } ] = await Promise.all([
                this.fetch(name),
                loadPictures()
            ])
            await Promise.all([ picture, stone ].filter(Boolean).map(sendPicture))
            // Gone somewhere else in the meantime
            if(this.loading !== name || this.wanted !== name)
                return files.forEach(file => resourcesLoader.cache.delete(file))
            this.clear()
            Object.assign(this, { name, files, picture, stone, loading: null })
            const { data } = trail.maps[name], land = name === 'peak' ? null : worlds.getLand(name)
            const places = getPlaces(name, data, land ? (x, z) => land.sample(x, z) : (x, z) => terrain.getHeight(x, z))
            this.places = land ? places.map(({ x, y, z, angle, ...rest }) => ({ ...rest, x: getOrigin(name).x - x, y: ORIGIN.y + y, z: getOrigin(name).z - z, angle: angle + Math.PI })) : [ ...places ]
            this.parts = {}
            model.scene.traverse((child) =>
            {
                if(child.isMesh)
                    this.parts[child.name] = { geometry: child.geometry, matrix: child.matrixWorld, solid: child.userData.solid ?? [] }
            })
            model.scene.updateMatrixWorld(true)
            this.material = this.getMaterial(name, picture)
            this.cliff = this.parts.relief ? this.getCliffMaterial(stone) : null
            this.known = - 1
            this.follow()
            this.setKit()
            for(const part in this.parts)
            {
                if(isKit(part))
                    continue
                const isFar = part.endsWith('-far'), kind = part.replace('-far', ''), count = Math.max(1, this.places.filter(place => place.part === kind).length, kind === 'camp' ? trail.maps[name].checks.length + 3 : 0)
                const { geometry, matrix } = this.parts[part], mesh = new THREE.InstancedMesh(geometry, kind === 'relief' ? this.cliff : this.material, count)
                // The file keeps small numbers, the place of a part says how large they are
                geometry.applyMatrix4(matrix)
                mesh.castShadow = ! isFar || kind === 'relief'
                mesh.receiveShadow = true
                mesh.name = `landmark ${part}`
                this.set(mesh, this.places.filter(place => place.part === kind))
                scene.add(mesh)
                this.items.push({ mesh, kind, isFar })
            }
            this.setColliders()
            new Warmup().draw([ ...this.items, ...this.kit ].map(({ mesh }) => mesh))
            this.wait = 0
        }
        catch(error)
        {
            this.clear()
            this.game.core.errors.add('asset', error)
            this.pause = performance.now() + 20000
        }
        finally
        {
            if(this.loading === name)
                this.loading = null
        }
    }

    // Many small pieces along the road: each is looked at on its own, close by and far away have their own shapes
    setKit()
    {
        const { culling, scene } = this.game, { object } = this
        this.kit = []
        for(const part in this.parts)
        {
            const places = isKit(part) && !/[-_]far$/.test(part) ? this.places.filter(place => place.part === part) : []
            if(!places.length)
                continue
            const matrices = new Float32Array(places.length * 16)
            places.forEach(({ x, y, z, angle, lean = 0 }, i) =>
            {
                object.position.set(x, y, z)
                object.rotation.set(0, angle, lean, 'YXZ')
                object.scale.setScalar(1)
                object.updateMatrix()
                object.matrix.toArray(matrices, i * 16)
            })
            for(const [ file, isFar ] of [ [ part, false ], [ `${part}_far`, true ], [ `${part}-far`, true ] ])
            {
                if(!this.parts[file])
                    continue
                const { geometry, matrix } = this.parts[file], mesh = new THREE.InstancedMesh(geometry, this.material, places.length)
                geometry.applyMatrix4(matrix)
                geometry.computeBoundingSphere()
                mesh.castShadow = !isFar
                mesh.receiveShadow = true
                mesh.frustumCulled = false
                mesh.name = `kit ${file}`
                scene.add(mesh)
                const reach = geometry.boundingSphere.center.length() + geometry.boundingSphere.radius
                const item = culling.add([ { mesh, attribute: mesh.instanceMatrix } ], matrices, new Float32Array(places.length).fill(reach))
                item[isFar ? 'from' : 'to'] = this.game.quality.isMobile ? 22 : 34
                this.kit.push({ mesh, item })
            }
        }
    }

    set(mesh, places)
    {
        const { object } = this
        places.forEach(({ x, y, z, angle, scale }, i) =>
        {
            object.position.set(x, y, z)
            object.rotation.y = angle
            object.scale.setScalar(scale)
            object.updateMatrix()
            mesh.setMatrixAt(i, object.matrix)
        })
        mesh.count = places.length
        mesh.visible = places.length > 0
        if(!places.length)
            return
        mesh.instanceMatrix.needsUpdate = true
        mesh.computeBoundingSphere()
    }

    // The camps of World/TrailGates.js choose a flat place of their own: a tent and a log stand around each of their fires
    follow()
    {
        const { gates } = this.game.world.trail, camps = gates.camps.filter(camp => camp.map === this.name)
        if(camps.length === this.known)
            return
        this.known = camps.length
        // No crates in the middle of a camp
        const isFree = ({ x, z }) => !camps.some(({ mesh: { position } }) => Math.hypot(position.x - x, position.z - z) < 4.5)
        this.places = this.places.filter(place => !place.isCamp && (place.part !== 'stores' || isFree(place))).concat(camps.map(({ mesh: { position: { x, y, z }, rotation } }) => ({ part: 'camp', isCamp: true, x, y, z, angle: rotation.y, scale: 1 })))
    }

    // Boxes for walls, posts and the larger things: [ { position, halfExtents, rotation } ], rotation around y
    getBoxes()
    {
        return this.places.flatMap(({ part, x, y, z, angle, scale }) => (this.parts[part]?.solid ?? []).map(([ width, height, depth, dx, dy, dz, turn = 0 ]) =>
        {
            const cos = Math.cos(angle), sin = Math.sin(angle)
            return { part, position: { x: x + (dx * cos + dz * sin) * scale, y: y + dy * scale, z: z + (dz * cos - dx * sin) * scale }, halfExtents: { x: width * scale, y: height * scale, z: depth * scale }, rotation: angle + turn }
        }))
    }

    setColliders()
    {
        const boxes = this.getBoxes(), up = new THREE.Vector3(0, 1, 0)
        if(boxes.length)
            this.solid = this.game.objects.add(null, { type: 'fixed', friction: 0.4, position: { x: 0, y: 0, z: 0 }, colliders: boxes.map(({ position, halfExtents, rotation }) => ({ shape: 'cuboid', parameters: [ halfExtents.x, halfExtents.y, halfExtents.z ], position, quaternion: new THREE.Quaternion().setFromAxisAngle(up, rotation) })) })
    }

    // Nothing of a map stays in the memory of the graphics card
    clear()
    {
        const { scene, objects, physics, resourcesLoader } = this.game
        for(const { mesh } of this.items)
        {
            scene.remove(mesh)
            mesh.geometry.dispose()
            mesh.dispose()
        }
        for(const { mesh, item } of this.kit ?? [])
        {
            this.game.culling.items.delete(item)
            this.game.culling.owners.delete(mesh.instanceMatrix.array)
            scene.remove(mesh)
            mesh.geometry.dispose()
            mesh.dispose()
        }
        this.kit = []
        this.items = []
        this.material?.dispose()
        this.cliff?.dispose()
        this.picture?.dispose()
        this.stone?.dispose()
        this.files?.forEach(file => resourcesLoader.cache.delete(file))
        if(this.solid)
        {
            physics.remove(this.solid.physical)
            for(const [ key, object ] of objects.list)
                if(object === this.solid)
                    objects.list.delete(key)
        }
        Object.assign(this, { name: null, material: null, cliff: null, picture: null, stone: null, files: null, solid: null, parts: null, places: null })
    }

    update(delta)
    {
        const { view, fog, world: { trail } } = this.game, wanted = this.wanted = this.getName()
        if(wanted && wanted !== this.name && performance.now() > (this.pause ?? 0))
            this.load(wanted)
        this.away = this.name && wanted !== this.name ? this.away + delta : 0
        if(this.away > STAY)
            this.clear()
        this.night.value = trail?.dark ?? 0
        this.wait -= delta
        if(!this.name || this.wait > 0)
            return
        this.wait = 0.2
        this.follow()
        // The full version close by, the light one up to where the mist is thick, nothing behind it
        const eye = view.camera.position, end = fog.far.value + 8
        for(const place of this.places)
        {
            const away = Math.hypot(place.x - eye.x, place.z - eye.z), edge = place.part === 'relief' ? CLIFF : (CLOSE[place.part] ?? NEAR) * (CLOSE[place.part] && this.game.quality.isMobile ? 0.65 : 1)
            place.level = wanted !== this.name || away > end + (SIZES[this.name][place.part]?.[0] ?? 6) ? 0 : away < edge - (place.level === 1 ? BACK : 0) ? 2 : 1
        }
        for(const { mesh, kind, isFar } of this.items)
        {
            const shown = this.places.filter(place => place.part === kind && place.level === (isFar ? 1 : 2)), key = shown.map(({ x, z }) => `${x.toFixed(1)} ${z.toFixed(1)}`).join()
            if(mesh.userData.key === key)
                continue
            mesh.userData.key = key
            this.set(mesh, shown)
        }
    }
}
