import { Warmup } from '../Warmup.js'
import { Mechanic } from './Mechanic.js'

const SIZE = 1.05
const FROM = 60, UNTIL = 66                     // Metres from the camera
const SEAT = 0.4 * SIZE                         // The log at the fire is that high
const GREETS = 13                               // Metres: somebody stands up for a car that comes closer

/**
 * The people of the camps at the checkpoints: one sits at the fire, one waits for the cars and checks a gauge. Two figures for all camps,
 * always at the closest one
 */
export class Crew
{
    constructor(game)
    {
        this.game = game
        this.people = []
        this.camp = null
        this.time = 0
    }

    load()
    {
        this.loading ??= Mechanic.load().then((model) => { this.people = [ 0, 1 ].map(() => new Mechanic(model, SIZE)); new Warmup().draw(this.people[0].details.flat()) }).catch((error) => { this.loading = null; console.warn('The crew did not load:', error.message) })
    }

    // In the space of the camp: the fire is at 1.9, the tent behind it
    at(camp, x, z)
    {
        const { mesh } = camp, cos = Math.cos(mesh.rotation.y), sin = Math.sin(mesh.rotation.y)
        return { x: mesh.position.x + x * cos + z * sin, z: mesh.position.z - x * sin + z * cos }
    }

    place(camp)
    {
        this.camp = camp
        const [ sitter, helper ] = this.people, ground = this.ground = (x, z) => this.game.terrain.getHeight(x, z)
        const put = (person, x, z, turn, name) =>
        {
            const place = this.at(camp, x, z)
            person.group.position.set(place.x, ground(place.x, place.z), place.z)
            person.home = person.group.rotation.y = camp.mesh.rotation.y + turn
            person.play(name, { fade: 0, time: Math.random() * 2 })
        }
        put(sitter, 1.9, 1.35, Math.PI / 2, 'sit')
        put(helper, 0.2, 2.35, - 0.5, 'check')
        this.wait = 0
    }

    update(delta, camps)
    {
        if(!camps.length && !this.camp)
            return
        const { view, player } = this.game, eye = view.camera.position
        let best = this.camp ? UNTIL : FROM, camp = null
        for(const item of camps)
        {
            const away = Math.hypot(item.x - eye.x, item.z - eye.z) - (item === this.camp ? 6 : 0)
            if(item.mesh.visible && away < best)
                best = away, camp = item
        }
        if(camp && !this.people.length)
            return this.load()
        if(camp !== this.camp)
        {
            camp ? this.place(camp) : this.camp = null
            this.people.forEach(person => person.setVisible(!!camp))
        }
        if(!camp)
            return
        const [ sitter, helper ] = this.people, { x, z } = player.position, { position, rotation } = helper.group
        // The helper turns to whoever comes, and goes back to the gauge
        const dx = x - position.x, dz = z - position.z, isClose = Math.hypot(dx, dz) < GREETS
        const wanted = isClose ? Math.atan2(- dz, dx) : helper.home, off = Math.atan2(Math.sin(wanted - rotation.y), Math.cos(wanted - rotation.y))
        rotation.y += off * Math.min(1, delta * 2.5)
        helper.play(isClose ? 'idle' : 'check', { fade: 0.5 })
        // Far away every third image is enough
        this.skip = best > 25 && !((this.count = (this.count ?? 0) + 1) % 3 === 0)
        this.time += delta
        if(this.skip)
            return
        for(const person of [ sitter, helper ])
            person.update(this.time, this.ground)
        this.time = 0
    }
}
