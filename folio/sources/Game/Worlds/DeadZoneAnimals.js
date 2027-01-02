import { JapanAnimals } from './JapanAnimals.js'
import { LandAnimals, lump, skin, wing } from './LandAnimals.js'
import { coat, plain } from './skins.js'

const MOST = { fox: 2, sika: 3, boar: 2, owl: 2, wolf: 2, crow: 5 }
const BLACK = '#14151a'
// Forward is +x, like all birds
const CROW = () => [ skin([ [ - 0.3, 0, 0, 0.015, 0.07 ], [ - 0.14, 0.01, 0, 0.055 ], [ 0.05, 0.02, 0, 0.07 ], [ 0.17, 0.05, 0, 0.04 ], [ 0.27, 0.04, 0, 0.008 ] ], coat(BLACK, '#23252c', { rough: 0.3 }), { sides: 7 }), ...[ - 1, 1 ].map(s => wing(s, [ 0.1, 0.03, 0.16 ], [ 0.09, 0.22, 0.17 ], [ 0.02, 0.46 ], plain(BLACK), 0.2)), lump(0.045, plain(BLACK), [ 0.17, 0.06, 0 ], [ 1.1, 1, 0.9 ]) ]
// Where a fox stands in the light of the lamps first: metre and side. The first one shows the way to the old stop, see World.md of the plan
const FOXES = [ [ 2706, - 8 ], [ 3474, - 7.5 ], [ 3738, 9.5 ], [ 2210, 8 ], [ 4680, - 8 ], [ 7320, 8 ], [ 9980, - 8 ], [ 13050, 8 ] ]
const DEER = [ [ 2360, 12 ], [ 2720, - 13 ], [ 3240, 12 ], [ 4220, - 12 ], [ 4860, 13 ], [ 6450, - 12 ], [ 12300, 12 ] ]
const BOARS = [ [ 2880, - 12 ], [ 4380, 12 ], [ 6150, 12 ], [ 9212, 13 ] ]
// Two outlines at the edge of the trees. They go long before a car is there
const WOLVES = [ [ 13096, 27 ], [ 13108, 30 ] ]
// Over the sleepers in front of the trestle
const CROWS = [ [ 6440, 5 ], [ 6436, 9 ], [ 6448, 7 ], [ 6443, 12 ], [ 6433, 6 ] ]
const SEATS = [ 2130, 2560, 3100, 3530, 4040, 4560, 6300, 7400 ]

/**
 * Few animals, and those that are out at night: foxes, deer and boars at the edge of the wood, owls in the trees. They go out of the way of a car
 * like everywhere else. Nothing here follows anybody
 */
export class DeadZoneAnimals extends LandAnimals
{
    constructor(world)
    {
        super(world, { crow: CROW }, MOST, { free: [], plain: [] })
    }

    setSpots()
    {
        const { random } = this
        const add = (name, [ metres, side ], count = 1, room = 0) =>
        {
            const [ x, z, angle ] = this.beside(metres, side)
            for(let i = 0; i < count; i++)
                this.add(name, x + (i ? (random() - 0.5) * room : 0), z + (i ? (random() - 0.5) * room : 0), { yaw: random() * 6.28, away: angle - Math.sign(side) * Math.PI / 2 })
        }
        FOXES.forEach(place => add('fox', place))
        DEER.forEach(place => add('sika', place, 2, 6))
        BOARS.forEach(place => add('boar', place, 2, 4))
        WOLVES.forEach(place => add('wolf', place))
        CROWS.forEach((place, i) => { const [ x, z ] = this.beside(...place); this.add('crow', x, z, { size: 1, lift: 7 + i * 0.9, round: 7 + i % 3 * 2.5 }) })
        SEATS.forEach((metres, i) =>
        {
            const [ x, z ] = this.beside(metres, i % 2 ? 7 : - 7), seat = this.getSeat([ 'fir', 'pine', 'snag', 'birch' ], x, z, { within: 45 })
            seat && this.add('owl', seat.x, seat.z, { seat, yaw: seat.yaw })
        })
        this.flocks = []
        this.runners = {}
    }

    // Stand and look, and are gone while the car is still far
    wolf(spot, time, delta, terrain) { return this.roam(spot, time, delta, terrain, { pace: 0.8, path: 6, shy: 24, run: 9 }, true) }

    // Short rounds over one place, a few beats and a glide. They never follow
    crow(spot, time, delta, terrain)
    {
        const a = time * 0.55 + spot.phase, x = spot.lastX = spot.x + Math.cos(a) * spot.round, z = spot.lastZ = spot.z + Math.sin(a) * spot.round * 0.7, isGliding = Math.sin(time * 0.9 + spot.phase) > 0.35
        return { x, y: terrain.getHeight(spot.x, spot.z) + spot.lift + Math.sin(time * 0.7) * 0.7, z, yaw: - Math.atan2(Math.cos(a) * 0.7, - Math.sin(a)), beat: isGliding ? 0.4 : time * 13, open: 1, pitch: Math.sin(time * 0.7) * 0.1 }
    }

    get rain() { return this.game.world.trail?.hazards.rain ?? 0 }
    get dark() { return this.game.world.trail?.dark ?? 0 }
}
// They move as those of Japan do
for(const name of [ 'roam', 'sika', 'boar', 'fox', 'owl' ])
    DeadZoneAnimals.prototype[name] = JapanAnimals.prototype[name]
