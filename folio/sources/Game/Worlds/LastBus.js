import * as THREE from 'three/webgpu'
import { box, part, tube } from '../World/Props.js'
import { Story } from './Story.js'
import { Folk } from './Folk.js'
import { Loads } from './Tow.js'
import { Worlds } from './Worlds.js'
import { addDrive, ALL, ENDINGS, getEnding, getPlaceAt, GIFTS, isParked, isTold, newStory, readBook, RECORDS, TOWS } from '../../data/lastbus.js'
import data from '../../data/deadzone.json'

const ORANGE = '#b4561f', OILSKIN = '#3f5138', COAT = '#2f3338', DARK = '#1f2326', STEEL = '#8d9498', AMBER = [ 4.2, 1.9, 0.5 ], SKIN = [ '#c79a78', '#b98a66' ]
// Where somebody waits or something lies: metres, and on which side. Nobody of them stands where a cable runs
export const PLACES = { iva: [ 78, 1 ], ledger: [ 168, - 1 ], marek: [ 1374, - 1 ], ticket: [ 2700, 1 ], marek2: [ 6345, 1 ], sen: [ 9753, 1 ], radio: [ 12801, 1 ], platform: [ 16974, 1 ] }
const KEY = 'ride-lastbus'

const JOBS = [
    { name: 'iva', title: 'Talk to Iva at the gate', action: 'Talk to Iva', doing: 'Looking at the map', seconds: 2.4, say: 'Iva: I am at the booth. Seventeen kilometres, and not one of them is open', late: 'You drove in without Iva’s map', done: 'Iva: they wrote zero in the passenger column. Look at the back of the page' },
    { name: 'ledger', title: 'Look into the old bus', action: 'Read the ledger', doing: 'Turning the page', seconds: 2.4, say: 'Iva: the bus beside the road is not my mother’s. But it has a ledger', late: 'The ledger stays in the bus', done: 'Route 17, last night: passengers 0. On the back: “count them at the crossing”' },
    { name: 'buggy', tow: 'buggy', title: 'Tow the buggy to the striped bay', say: 'Marek: my buggy died on the weighbridge. Hook it on behind you, I keep clear', late: 'The buggy still stands on the lane', done: 'Marek: that will do. Slack first, then take the hook off' },
    { name: 'ticket', record: 'ticket', title: 'Search the abandoned stop', action: 'Look at the stop', doing: 'Searching', seconds: 3, say: 'Iva: there was a stop in the wood. Look for anything with a stamp on it', late: 'Something lay at that stop', done: 'A ticket, stamped twice that night: a transfer, in the middle of the wood' },
    { name: 'trolley', tow: 'trolley', record: 'log', title: 'Pull the trolley past the white paint', say: 'Marek: the trolley blocks the siding. Its box was never opened', late: 'The box on the trolley stays shut', done: 'Marek: seven trips after the bridge went down. They had to be moving people by road' },
    { name: 'van', tow: 'van', record: 'pouch', title: 'Tow the archive van to the dry bay', say: 'Sen: my van died on the viaduct ramp, and the water comes. Can you pull?', late: 'Sen stays with the van', done: 'Sen: the zero was right. Nobody rode the bus. It was the only thing big enough to light the crossing' },
    { name: 'radio', title: 'Listen at lamp eleven', action: 'Turn on the radio', doing: 'Listening', seconds: 5, say: 'Iva: the old bus radio still has a tape in it. Stop at lamp eleven', late: 'The tape runs on without you', done: 'Ada, recorded: “Follow my lights. One truck at a time. I’ll count you out.”' },
    { name: 'platform', title: 'Drive to Platform 17', metres: data.length - 6, say: 'Iva: Platform 17 is above you. Park so that your lamps shine on the shelter', late: 'The platform stays dark' }
]

/**
 * The story of the Dead Zone. Sixteen years ago the last bus was written down as empty, and its driver Ada was blamed. Iva, her daughter, looks for
 * what really happened. Who finds the three records knows it at the end. What is said and counted is in data/lastbus.js
 */
export class LastBus extends Story
{
    constructor(land)
    {
        super(land, 'deadzone', Object.entries(PLACES).map(([ name, [ metres, side ] ]) =>
        {
            const i = Math.round(metres / 3), [ x, z, y ] = data.points[i], [ nx, nz ] = data.points[i + 1], long = Math.hypot(nx - x, nz - z), dx = (nx - x) / long, dz = (nz - z) / long
            return { name, metres, side, x, z, y, turn: Math.atan2(- dz, dx), ground: Math.min(...[ 5.4, 6.2, 7 ].map(far => land.sample(x - dz * side * far, z + dx * side * far))) - y }
        }))
        const { iva, ledger, marek, ticket, marek2, sen, radio, platform } = this.sites, look = (site) => site.side * Math.PI / 2
        const paper = (size, at) => box(0.02, size, size * 0.74, '#d8ceb4', at), torch = [ tube(0.028, 0.036, 0.2, 8, DARK, [ 0.4, 1.12, 0.2 ], [ 0, 0, Math.PI / 2 ]) ]

        this.iva = this.meet(iva, { uniform: [ ORANGE, COAT ], hat: [ 'cap', '#8c3f17' ], skin: SKIN[0], hair: '#3a2418', isWoman: true, hands: [ [ 0.42, 1.2, 0.2 ], [ 0.42, 1.2, - 0.2 ] ] }, [ 0, 5.8 ], look(iva), { habit: 'read', held: [ paper(0.42, [ 0.46, 1.24, 0 ]) ] })
        this.add(ledger, [ box(0.5, 0.06, 0.36, '#4a3b2c', [ 0, 0.94, 0 ]), box(0.44, 0.03, 0.3, '#d8ceb4', [ 0, 0.985, 0 ]), box(0.7, 0.9, 0.5, '#5a5f60', [ 0, 0.45, 0 ]), tube(0.05, 0.05, 0.14, 8, '#8c4830', [ 0.28, 1.04, 0.1 ]) ], [ 0, 5.6 ])
        this.page = this.addGlow(ledger, [ 0, ledger.ground + 1.5, ledger.side * 5.6 ])
        this.meet(marek, { uniform: [ OILSKIN, '#2c3531' ], hat: [ 'cap', DARK ], skin: SKIN[1], hair: '#77716a', hands: [ [ 0.4, 1.12, 0.2 ], [ 0.14, 0.9, - 0.28 ] ] }, [ 0, 6.2 ], look(marek), { held: torch })
        this.add(ticket, [ box(0.1, 2.3, 0.1, '#5a4a3a', [ 0, 1.15, 0 ]), box(0.6, 0.6, 0.06, '#b08a2e', [ 0, 2.1, 0 ]), box(1.6, 0.08, 0.4, '#5f5140', [ 1.3, 0.45, 0.2 ]), ...[ 0.7, 1.9 ].map(x => box(0.08, 0.44, 0.34, '#4a4038', [ x, 0.22, 0.2 ])), box(0.16, 0.02, 0.09, '#d8ceb4', [ 1.2, 0.5, 0.16 ]) ], [ 0, 5.8 ])
        this.stamp = this.addGlow(ticket, [ 1.2, ticket.ground + 1.05, ticket.side * 5.9 ])
        this.meet(marek2, { uniform: [ OILSKIN, '#2c3531' ], hat: [ 'cap', DARK ], skin: SKIN[1], hair: '#77716a', hands: [ [ 0.3, 1.62, 0.26 ], [ 0.14, 0.9, - 0.28 ] ] }, [ 0, 6 ], look(marek2), { habit: 'wave', held: [ tube(0.028, 0.036, 0.2, 8, DARK, [ 0.3, 1.66, 0.26 ]) ] })
        this.sen = this.meet(sen, { uniform: [ COAT, DARK ], skin: SKIN[0], hair: '#1b1715', hands: [ [ 0.36, 1.1, 0.2 ], [ 0.36, 1.1, - 0.2 ] ] }, [ 0, 6 ], look(sen), { held: [ box(0.14, 0.26, 0.36, '#6b5a3a', [ 0.42, 1.06, 0 ]), box(0.15, 0.05, 0.37, DARK, [ 0.42, 1.12, 0 ]) ] })
        this.add(radio, [ box(0.5, 1, 0.5, '#68747c', [ 0, 0.5, 0 ]), box(0.44, 0.28, 0.26, '#39423f', [ 0, 1.14, 0 ]), part(new THREE.CylinderGeometry(0.09, 0.09, 0.03, 14), DARK, [ - 0.1, 1.14, - 0.14 ], [ Math.PI / 2, 0, 0 ]), tube(0.008, 0.008, 0.8, 5, STEEL, [ 0.18, 1.66, 0 ], [ 0, 0, - 0.2 ]) ], [ 0, 5.7 ])
        this.dial = this.addGlow(radio, [ 0.1, radio.ground + 1.18, radio.side * 5.7 - radio.side * 0.15 ], 0.03)

        // The glass of the shelter: hands of those who waited, seen in the light of the lamps. Above it the board of the route
        const marks = Array.from({ length: 17 }, (_, i) => [ (i % 6 + 0.55 + Math.sin(i * 5.1) * 0.22) / 6.4, 0.3 + Math.floor(i / 6) * 0.22 + Math.sin(i * 3.7) * 0.04, 0.8 + Math.sin(i * 2.3) * 0.25, Math.sin(i * 1.9) * 0.4 ])
        this.hands = this.paint(platform, 4.6, 1.9, (c, w, h) =>
        {
            c.fillStyle = '#28343b'
            c.fillRect(0, 0, w, h)
            c.fillStyle = c.strokeStyle = '#c9c4b4'
            for(const [ x, y, size, turn ] of marks)
            {
                c.save()
                c.translate(x * w, y * h)
                c.rotate(turn)
                c.scale(size, size)
                c.beginPath()
                c.ellipse(0, 0, 11, 13, 0, 0, 7)
                c.fill()
                c.lineWidth = 5.5
                c.lineCap = 'round'
                for(const [ fx, fy ] of [ [ - 20, - 4 ], [ - 11, - 27 ], [ - 2, - 31 ], [ 7, - 28 ], [ 15, - 20 ] ])
                {
                    c.beginPath()
                    c.moveTo(fx * 0.45, fy * 0.35)
                    c.lineTo(fx, fy)
                    c.stroke()
                }
                c.restore()
            }
        }, [ 0, platform.ground + 1.6, platform.side * 9.2 ], 0.5)
        this.add(platform, [ - 2.4, 2.4 ].map(x => box(0.14, 3.5, 0.14, '#68747c', [ x, 1.75, 0 ])).concat(box(5.2, 0.16, 1.6, '#4b5459', [ 0, 3.5, 0.5 ]), box(4.8, 0.3, 0.2, '#5a6368', [ 0, 0.5, 0.1 ])), [ 0, 9.35 ])
        const board = (isLit) => this.paint(platform, 3, 0.62, (c, w, h) =>
        {
            c.fillStyle = '#0d0f10'
            c.fillRect(0, 0, w, h)
            c.fillStyle = isLit ? '#ffb347' : '#2a2c2b'
            c.textAlign = 'center'
            c.textBaseline = 'middle'
            c.font = '700 84px "Amatic SC", sans-serif'
            c.fillText('17   Last bus', w / 2, h / 2)
        }, [ 0, platform.ground + 3.1, platform.side * 9.14 ], isLit ? 2.2 : 0.4)
        this.dark = board(false)
        this.lit = board(true)
        this.waiting = this.meet(platform, { uniform: [ ORANGE, COAT ], hat: [ 'cap', '#8c3f17' ], skin: SKIN[0], hair: '#3a2418', isWoman: true, hands: [ [ 0.3, 1.3, 0.2 ], [ 0.14, 0.9, - 0.28 ] ] }, [ - 3.4, 8 ], look(platform))

        this.loads = new Loads(land, (load) => { if(this.run?.story) this.run.story.tows[load.name] = Math.round(load.at * 10) / 10 })
        this.loads.set()
        this.setLit(false)
        addEventListener('keydown', (event) => { this.isFilmed && [ 'Escape', 'Enter' ].includes(event.code) && !event.repeat && this.skip() })
    }

    meet(site, ...rest)
    {
        const folk = new Folk(this, site, ...rest)
        ;(site.folk ??= []).push(folk)
        return folk
    }

    // A small warm light over what can be read
    addGlow(site, at, size = 0.05)
    {
        const group = new THREE.Group()
        this.land.addLight([ [ new THREE.SphereGeometry(size, 10, 8), AMBER ] ], group)
        group.position.set(...at)
        site.group.add(group)
        return group
    }

    paint(site, width, height, draw, at, glow)
    {
        const canvas = document.createElement('canvas')
        canvas.width = 512
        canvas.height = Math.round(512 * height / width)
        const c = canvas.getContext('2d'), map = new THREE.CanvasTexture(canvas), paint = () => { draw(c, canvas.width, canvas.height); map.needsUpdate = true }
        map.colorSpace = THREE.SRGBColorSpace
        paint()
        document.fonts?.load?.('700 84px "Amatic SC"').then(paint)
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), Worlds.boardMaterial(map, glow))
        mesh.position.set(...at)
        mesh.rotation.y = site.side > 0 ? Math.PI : 0
        site.group.add(mesh)
        return mesh
    }

    setLit(isLit)
    {
        this.lit.visible = isLit
        this.dark.visible = !isLit
    }

    start(run)
    {
        const from = Math.max(run.from, run.at ?? 0), hasStory = run.mode !== 'extreme' && run.mode !== 'race', story = run.story ??= newStory(run.from === 0 && run.at === null)
        this.loads.set(story.tows)
        this.setLit(false)
        this.begin(run, JOBS.map(job => ({ ...job, metres: job.metres ?? (job.tow ? TOWS[job.tow].from : this.sites[job.name].metres) }))
            .filter(job => hasStory && job.metres > from + 14 && job.metres <= run.to)
            // A drive that goes on: what was found is found
            .filter(job => !(job.record && story.found.includes(job.record)) && !(job.tow && isParked(job.tow, story.tows[job.tow] ?? 0))))
        this.told = new Set()
    }

    // Somebody is on the radio: no animal calls into it
    get isTalking() { return this.game.ticker.elapsed - (this.talkedAt ?? - 99) < 7 }

    onNext(job)
    {
        super.onNext(job)
        this.talkedAt = this.game.ticker.elapsed
        ;/^(Iva|Marek|Sen|Ada)/.test(job.say) && this.game.world.trail.feel?.wild.radio()
    }

    onDone(job)
    {
        const { story } = this.run
        if(job.record && !story.found.includes(job.record))
            story.found.push(job.record)
        job.name === 'radio' && this.game.world.trail.feel?.wild.radio()
    }

    onStop()
    {
        super.onStop()
        this.loads.set()
        this.setLit(false)
    }

    // A load is not a place to stop at: it is done when it stands in its bay, and missed once the car has gone on alone
    follow(job, ahead)
    {
        if(!job.tow)
            return false
        const load = this.loads.items.find(({ name }) => name === job.tow), gone = this.game.world.trail.metres - (TOWS[job.tow].from + load.at)
        if(load.isOpen)
            this.end(true)
        else if(gone > 130)
            this.end(false)
        return true
    }

    getLook(job, ahead)
    {
        if(!job.tow || ahead > 30)
            return {}
        const { from, to } = TOWS[job.tow], load = this.loads.items.find(({ name }) => name === job.tow)
        return { ahead: to - from - load.at }
    }

    getAim(job)
    {
        return job.tow ? this.loads.items.find(({ name }) => name === job.tow).middle : this.sites[job.name].middle
    }

    // The places where a cable helps: named once when one comes near, and remembered when the winch was under load there
    watch()
    {
        const { run, game: { world: { trail } } } = this, place = getPlaceAt(trail.metres), { story } = run
        if(!place)
            return
        if(run.mode === 'explore' && !this.told.has(place.metres) && isTold(trail.metres, place) && !this.words)
        {
            this.told.add(place.metres)
            trail.warn(`${place.name}: ${place.words}`, 'tip')
        }
        const isLoaded = [ trail.first, trail.second ].some(({ isOn, load }) => isOn && load > 0.25), isRope = trail.kit?.rope?.own.some(({ line }) => line?.tension > 1) ?? false
        if((isLoaded || isRope) && !story.places.includes(place.metres))
            story.places.push(place.metres)
        story.isAssisted ||= isRope
    }

    deliver()
    {
        const { job, run, game } = this
        if(job?.name === 'platform')
            job.state = 'done'
        this.setLit(true)
        if(run.mode === 'race' || run.mode === 'extreme')
            return this.ending = null
        const { book, news } = addDrive(this.getBook(), run.story)
        this.ending = getEnding(run.story)
        this.news = news
        this.found = run.story.found.length
        this.used = run.story.places.length
        try { localStorage.setItem(KEY, JSON.stringify(book)) } catch(error) { game.core?.errors.add('lastbus', error) }
    }

    getBook()
    {
        try { return readBook(JSON.parse(localStorage.getItem(KEY))) } catch(error) { return readBook(null) }
    }

    getStory()
    {
        const { ending, news = [] } = this
        return ending ? { ...ENDINGS[ending], text: `${ENDINGS[ending].text} Records ${this.found}/${Object.keys(RECORDS).length}, winch places ${this.used}/${ALL.length}.`, news: news.map(name => GIFTS[name]), book: this.getBook() } : null
    }

    getLines()
    {
        return this.ending === 'archive' ? [ 'Seventeen hands on the glass. Seventeen names on the sheet', 'Iva: she didn’t drive away. She stayed so they could see', 'Ada, recorded: “That was the last one. Good night.”', 'The lamps along the road are hers' ] : [ 'Seventeen kilometres, and the board is lit', 'Iva: there are hands on the glass. Whose?', 'Three papers would tell. Look for them on the way', 'The night stays. The way is known now' ]
    }

    get last() { return this.sites.platform }

    // Nobody has to see it to its end
    skip()
    {
        this.time = Math.max(this.time, 99)
    }

    live(time, delta)
    {
        const { player: { position }, view, world: { trail } } = this.game, car = this.car ??= new THREE.Vector3()
        for(const site of Object.values(this.sites))
        {
            if(!site.folk || !site.group.visible || site.middle.distanceToSquared(view.place) > 6400)
                continue
            site.group.worldToLocal(car.copy(position))
            for(const folk of site.folk)
                folk.update(time, delta, car, trail.hazards?.rain ?? 0)
        }
    }

    update(delta)
    {
        this.updateStory(delta)
        const { game } = this, { trail } = game.world, time = game.ticker.elapsed
        this.run?.story && trail.run?.state === 'running' && trail.isHere && this.watch()
        this.loads.update(trail.isHere && game.worlds.current === this.land)
        this.live(time, delta)
        const { found = [] } = this.run?.story ?? {}
        this.page.visible = time % 2.4 < 2.2
        this.stamp.visible = !found.includes('ticket')
        this.dial.visible = time % 1.1 < 0.6
        // Sen comes out when the van stands
        this.sen.visible = !this.run || isParked('van', this.run.story?.tows.van ?? 0)
    }
}
