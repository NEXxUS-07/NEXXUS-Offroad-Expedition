import { LandAnimals } from './LandAnimals.js'
import { VULTURE } from './SafariAnimals.js'
import { clamp } from '../utilities/maths.js'
import data from '../../data/japan.json'

const MOST = { macaque: 7, sika: 6, heron: 3, wagtail: 5, kite: 3, fox: 2, tanuki: 3, boar: 4, bear: 1, owl: 2, pondfrog: 5, koi: 8, goldkoi: 4, butterfly: 5 }
const BEARS = [ 5560, 9730 ]          // Seldom, and far from the trail
const POND = [ 'Swamp', 'Clay hole', 'Creek' ]
const TUNNELS = data.parts.filter(([ name ]) => name.includes('Tunnel') || name.includes('tunnel'))

/**
 * What lives in the valley of the Japan Expedition: deer at the edge of the wood, monkeys that sit beside the road and look after the
 * car, herons in the shallow water, wagtails on wet stones and kites over the ridge. Boars dig in the bamboo, foxes and raccoon dogs are out
 * in the dusk, owls sit in the cedars, frogs at every wet place, carps in the ponds, butterflies while it is dry, and twice a black bear
 */
export class JapanAnimals extends LandAnimals
{
    constructor(world)
    {
        super(world, { kite: VULTURE }, MOST, { free: [ 'kite', 'butterfly' ], plain: [ 'butterfly', 'pondfrog', 'koi', 'goldkoi' ] })
    }

    setSpots()
    {
        const { random } = this, { origin } = this.world, isInside = (metres) => TUNNELS.some(([ , from, to ]) => metres > from - 14 && metres < to + 14)
        const list = [ [ 'sika', 13, 4, 7 ], [ 'macaque', 6.4, 3, 2 ], [ 'wagtail', 4.8, 1, 1 ], [ 'sika', 11, 2, 5 ], [ 'macaque', 6.8, 4, 2.6 ], [ 'wagtail', 5, 2, 2 ] ]
        for(let metres = 90, n = 0; metres < data.length - 60; metres += 44 + random() * 18, n++)
        {
            const [ name, far, count, room ] = list[n % list.length], way = random() < 0.5 ? 1 : - 1, [ x, z, angle ] = this.beside(metres, way * (far + random() * 3))
            if(isInside(metres))
                continue
            for(let i = 0; i < count; i++)
                this.add(name, x + (i ? (random() - 0.5) * room * 1.6 : 0), z + (i ? (random() - 0.5) * room * 1.6 : 0), { yaw: random() * 6.28, away: angle - way * Math.PI / 2, ...i === 1 && name !== 'wagtail' && { size: 0.6 } })
        }
        // At the edge of the water, on both sides in turn
        for(let i = 6; i < data.river.length - 6; i += 6)
        {
            const [ x, z, y ] = data.river[i], [ u, w ] = data.river[i + 1], long = Math.hypot(u - x, w - z) || 1, way = i % 12 ? 1 : - 1, off = (data.riverHalf ?? 5) * 0.86
            if(Math.hypot(x - data.fall[0], z - data.fall[1]) < 16)
                continue
            const place = [ origin.x - x + (w - z) / long * off * way, origin.z - z - (u - x) / long * off * way ]
            this.add(i % 18 ? 'heron' : 'wagtail', ...place, { level: origin.y + y, yaw: random() * 6.28, away: Math.atan2(- (u - x) * way, (w - z) * way) })
        }
        // What is seldom seen, between those above
        const place = (name, metres, far, count, room) =>
        {
            const way = random() < 0.5 ? 1 : - 1, [ x, z, angle ] = this.beside(metres, way * far)
            if(!isInside(metres))
                for(let i = 0; i < count; i++)
                    this.add(name, x + (i ? (random() - 0.5) * room : 0), z + (i ? (random() - 0.5) * room : 0), { away: angle - way * Math.PI / 2, ...name === 'boar' && i > 1 && { size: 0.55 } })
        }
        for(let metres = 380, n = 0; metres < data.length - 200; metres += 330 + random() * 120, n++)
            [ [ 'fox', 8.5, 1, 0 ], [ 'boar', 11, 4, 5 ], [ 'tanuki', 7.5, 2, 2.4 ] ].forEach((item, i) => { i === n % 3 && place(item[0], metres, ...item.slice(1)) })
        for(const metres of BEARS)
            place('bear', metres, 20, 1, 0)
        for(let metres = 1700; metres < data.length - 900; metres += 520 + random() * 160)
        {
            const [ x, z ] = this.beside(metres, (random() < 0.5 ? 1 : - 1) * 6.5), seat = isInside(metres) ? null : this.getSeat([ 'cedar', 'cedar2', 'maple', 'maple2', 'broadleaf' ], x, z)
            seat && this.add('owl', seat.x, seat.z, { seat, yaw: seat.yaw })
        }
        for(const [ name, from, to ] of data.parts)
            if(POND.includes(name))
                for(let i = 0; i < 4; i++)
                {
                    const [ x, z, angle ] = this.beside(from + (to - from) * (i + 0.5) / 4, (i % 2 ? 1 : - 1) * (3.2 + random()))
                    this.add('pondfrog', x, z, { away: angle - (i % 2 ? 1 : - 1) * Math.PI / 2, size: 1.2 + random() * 0.3 })
                }
        for(const [ x, z, y, radius ] of data.pools)
            for(let i = 0; i < 9; i++)
                this.add(i % 3 ? 'koi' : 'goldkoi', origin.x - x, origin.z - z, { level: origin.y + y - 0.13 - i % 4 * 0.05, ring: radius * (0.25 + 0.55 * random()), turnBy: i % 2 ? 1 : - 1 })
        for(let i = 0; i < MOST.butterfly; i++)
            this.add('butterfly', 0, 0, { size: 1.15 })
        for(let i = 0; i < MOST.kite; i++)
            this.add('kite', 0, 0, { flock: 0, size: 0.8 })
        this.flocks = [ { x: 0, z: 0, y: 0, turn: 1, radius: 15 } ]
        this.runners = {}
    }

    get rain() { return this.game.world.trail?.hazards.rain ?? 0 }
    get dark() { return this.game.world.trail?.dark ?? 0 }

    // In heavy rain they stand still under the trees, by day those of the night do the same. A car makes them go all the same
    roam(spot, time, delta, terrain, settings, isOfNight = false)
    {
        const wait = Math.max(clamp((this.rain - 0.45) * 2.2, 0, 0.9), isOfNight ? 0.7 * (1 - this.dark) : 0)
        if(!spot.isScared && !(spot.fled > 0) && spot.walked !== undefined)
            spot.walked -= delta * wait
        return this.walk(spot, time, delta, terrain, settings)
    }

    sika(spot, time, delta, terrain) { return this.roam(spot, time, delta, terrain, { pace: 0.7, path: 5, shy: 11, run: 9 }) }

    boar(spot, time, delta, terrain) { return this.roam(spot, time, delta, terrain, { pace: 0.55, path: 4, shy: 9, run: 8 }) }

    fox(spot, time, delta, terrain) { return this.roam(spot, time, delta, terrain, { pace: 1.1, path: 8, shy: 12, run: 10 }, true) }

    tanuki(spot, time, delta, terrain) { return this.roam(spot, time, delta, terrain, { pace: 0.6, path: 4, shy: 8, run: 5.5 }, true) }

    // Goes long before anybody is near
    bear(spot, time, delta, terrain) { return this.roam(spot, time, delta, terrain, { pace: 0.6, path: 6, shy: 24, run: 8 }) }

    // Asleep by day, looks around at night
    owl(spot, time)
    {
        const isAwake = this.dark > 0.35 || spot.near < 9
        return { x: spot.x, y: spot.seat.y, z: spot.z, yaw: spot.yaw + (isAwake ? Math.round(Math.sin(time * 0.4) * 1.5) * 0.55 : 0), pitch: isAwake ? 0 : - 0.06 + Math.sin(time * 0.7) * 0.01, size: spot.size }
    }

    // Sits, and jumps away from a wheel: two leaps, then it sits again
    pondfrog(spot, time, delta, terrain)
    {
        spot.leap = spot.near < 4 || spot.leap > 0 && spot.leap < 2 || spot.leap > 0 && spot.near < 16 ? Math.min(2, (spot.leap ?? 0) + delta * 2.6) : 0
        const { leap } = spot, x = spot.x + Math.cos(spot.away) * leap * 0.7, z = spot.z + Math.sin(spot.away) * leap * 0.7, isUp = leap > 0 && leap < 2, up = isUp ? Math.sin(leap % 1 * Math.PI) : 0
        return { x, y: terrain.getHeight(x, z) + up * 0.24, z, yaw: leap > 0 ? - spot.away : spot.yaw, pitch: isUp ? (0.5 - leap % 1) * 0.9 : 0, size: spot.size }
    }

    // Around in the pond, some one way and some the other
    koi(spot, time)
    {
        const angle = time * 0.28 / spot.ring * spot.turnBy + spot.phase, r = spot.ring * (0.86 + 0.14 * Math.sin(time * 0.31))
        return { x: spot.x + Math.cos(angle) * r, y: spot.level - 0.1, z: spot.z + Math.sin(angle) * r, yaw: - angle - Math.PI / 2 * spot.turnBy + Math.sin(time * 2.6) * 0.09, size: spot.size }
    }

    goldkoi(spot, time) { return this.koi(spot, time) }

    butterfly(spot, time, delta, terrain)
    {
        const { place: { x: px, z: pz }, chase: { vehicle: { forward } } } = this.game.view
        // Gone while it rains and at night
        spot.shown = clamp((spot.shown ?? 1) + (this.rain > 0.12 || this.dark > 0.4 || this.game.world.trail?.cover > 0.2 ? - delta : delta), 0, 1)
        if(!spot.x || spot.near > 24)
        {
            const side = (Math.random() < 0.5 ? - 1 : 1) * (3 + Math.random() * 6), ahead = 8 + Math.random() * 14
            spot.x = px + forward.x * ahead - forward.z * side
            spot.z = pz + forward.z * ahead + forward.x * side
        }
        const x = spot.x + Math.sin(time * 0.8) * 1.6, z = spot.z + Math.cos(time * 0.63) * 1.6
        return { x, y: terrain.getHeight(x, z) + 1.1 + Math.sin(time * 1.7) * 0.5, z, yaw: time * 0.7, beat: time * 11, open: 1, size: spot.size * spot.shown }
    }

    // Sits and looks after the car. Too close, and it goes into the wood in a few leaps
    macaque(spot, time, delta, terrain)
    {
        const { x: carX, z: carZ } = this.game.view.place
        if(spot.near < 5.5 && !(spot.leaps > 0))
            spot.leaps = 0.001
        if(spot.leaps > 0)
            spot.leaps = spot.near > 40 ? 0 : Math.min(3, spot.leaps + delta / 0.42)
        const leaps = spot.leaps ?? 0, way = leaps * 2.1, x = spot.x + Math.cos(spot.away) * way, z = spot.z + Math.sin(spot.away) * way, isUp = leaps > 0 && leaps < 3, up = isUp ? Math.sin(leaps % 1 * Math.PI) : 0
        const look = spot.near < 24 ? Math.atan2(z - carZ, carX - x) : spot.yaw + Math.round(Math.sin(time * 0.35)) * 0.7
        spot.turn = (spot.turn ?? look) + Math.atan2(Math.sin(look - (spot.turn ?? look)), Math.cos(look - (spot.turn ?? look))) * Math.min(1, delta * 2.4)
        return { x, y: terrain.getHeight(x, z) + up * 0.55, z, yaw: isUp ? - spot.away : spot.turn, pitch: isUp ? (0.5 - leaps % 1) * 0.7 : Math.sin(time * 0.9) * 0.015, size: spot.size }
    }

    // Stands for a long time, then a few steps. From a car it flies off, low over the water, and comes back later
    heron(spot, time, delta, terrain)
    {
        const isAway = spot.near < 9 || spot.gone > 0 && spot.near < 45
        spot.gone = isAway ? Math.min(14, (spot.gone ?? 0) + delta) : 0
        const t = Math.max(0, spot.gone), far = t * t < 1 ? t * t : 2 * t - 1, x = spot.x + Math.cos(spot.away) * far * 2.4, z = spot.z + Math.sin(spot.away) * far * 2.4
        if(t > 12)
            return { x, y: spot.level - 3, z, size: 0 }
        return { x, y: Math.max(spot.level - 0.16, terrain.getHeight(x, z)) + far * 0.55, z, yaw: t > 0 ? - spot.away : spot.yaw + Math.round(Math.sin(time * 0.21) * 1.4) * 0.5, pitch: t > 0 ? - 0.35 : 0, size: spot.size * 1.05 }
    }

    // Runs a little, stops and bobs its tail
    wagtail(spot, time, delta, terrain)
    {
        const round = Math.floor(time / 1.7), k = Math.min(1, time % 1.7 / 0.5), angle = (i) => Math.sin(i * 12.9898) * 43.7 % 6.28, at = (i) => [ Math.cos(angle(i)) * 0.8, Math.sin(angle(i)) * 0.8 ], [ ax, az ] = at(round), [ bx, bz ] = at(round + 1)
        spot.up = spot.near < 6 || spot.up > 0 && spot.near < 30 ? Math.min(6, (spot.up ?? 0) + delta) : 0
        const x = spot.x + ax + (bx - ax) * k + Math.cos(spot.away) * spot.up * 5, z = spot.z + az + (bz - az) * k + Math.sin(spot.away) * spot.up * 5
        return { x, y: Math.max(terrain.getHeight(x, z), spot.level ?? - 100) + spot.up * 1.4 + Math.abs(Math.sin(spot.up * 7)) * 0.4, z, yaw: spot.up > 0 ? - spot.away : Math.atan2(az - bz, bx - ax), pitch: k < 1 ? 0 : Math.sin(time * 15) * 0.16, size: 1.7 }
    }

    kite(...p) { return { ...this.fly(...p, { high: 24, beat: 0.9 }), open: 1, beat: Math.sin(p[1] * 0.7) * 0.4 + 0.5 } }
}
