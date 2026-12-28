import { Game } from './Game.js'
import { Card } from './Card.js'
import { School } from './School.js'
import { RELEASE } from '../data/news.js'
import { MAPS, MODES } from '../data/offroad.js'
import { CARS } from '../data/cars.js'
import { SITES, START } from '../data/headquarters.js'

const VISITED = 'ride-welcome', NEWS = 'ride-news'
const FIRST = { map: 'peak', stage: 0, car: 'ridge', mode: 'explore', isNight: false, isPractice: false }
const IDLE = 1.4, FAR = 11          // Seconds without driving before a card comes, metres until it goes

const read = (store, key) => { try { return store.getItem(key) } catch(error) { return null } }

/**
 * What meets the visitor at the headquarters. The first time a short flight and the choice between the school and a first drive, later
 * the drive of the last time, and once for every release what is new. One of them for a visit, never two, and none for who came with a link
 */
export class Welcome
{
    constructor()
    {
        this.game = Game.getInstance()
        const { quality, respawns, ticker } = this.game
        this.card = new Card()
        this.school = new School(this)
        this.isKeeping = !quality.isTest
        // A link that leads somewhere, or the way back from the portfolio page
        this.isQuiet = /skip|join|play|check|spectator/i.test(location.hash) || respawns.isReturning || this.game.resume.isBack
        this.isFirst = !read(localStorage, VISITED) && !read(localStorage, 'ride-place') && !read(localStorage, 'ride-trail-2')
        this.hasDriven = !!read(localStorage, 'ride-trail-2')
        this.hasNews = read(localStorage, NEWS) !== RELEASE
        this.idle = 0
        this.state = 'waiting'
        ticker.events.on('tick', () => { this.update(ticker.delta) }, 14)
        const skip = (event) =>
        {
            const { view: { flight }, reveal } = this.game
            if(!flight.reel || reveal.step < 2)
                return
            flight.endFilm()
            // These only say "go on", and don't open the menu as well
            if([ 'Escape', 'Enter', 'Space' ].includes(event.code))
                event.preventDefault(), event.stopImmediatePropagation()
        }
        for(const type of [ 'pointerdown', 'keydown' ])
            addEventListener(type, skip, true)
    }

    keep(key, value)
    {
        if(!this.isKeeping)
            return
        try { localStorage.setItem(key, value) } catch(error) { this.game.core.errors.add('welcome', error) }
    }

    get isBusy() { return this.card.isOpen || this.school.isOn || !!this.game.view.flight.reel }

    // Seven seconds over the headquarters, before the first ride only
    film()
    {
        if(!this.isFirst || this.isQuiet || !this.game.world.headquarters.isThere)
            return false
        const shot = (seconds, eye, aim) => ({ seconds, eye, aim })
        const { garage, trails, sign } = SITES
        return this.game.view.flight.film([
            shot(1.9, [ START.x + 17, 15, START.z + 17 ], [ sign.x, 1, sign.z ]),
            shot(2.3, [ garage.x + 13, 6, garage.z - 3 ], [ garage.x, 1.4, garage.z ]),
            shot(2.4, [ trails.x - 5, 5.5, trails.z + 12 ], [ trails.x, 1.6, trails.z ])
        ])
    }

    // Where the camera looks at a place of the headquarters from
    getShot(name)
    {
        const { x, z, turn } = SITES[name], away = name === 'sign' ? 15 : 10.5
        return { eye: [ x + Math.sin(turn) * away, name === 'sign' ? 7 : 5, z + Math.cos(turn) * away ], aim: [ x, 1.2, z ] }
    }

    get isFree()
    {
        const { reveal, party, world, worlds, daily, tour, plane, story, inputs, isPanelOpen, domElement, view, studio } = this.game
        return reveal.step === 2 && !view.flight.reel && !isPanelOpen && !party?.isOn && !world.trail.run && worlds.canMove && !worlds.current && !daily.run && !tour.isActive && !plane.isActive && !story?.isActive &&
            !studio?.mode && inputs.filters.has('wandering') && !domElement.querySelector('.invite.is-visible, .turn.is-visible')
    }

    update(delta)
    {
        const { physicalVehicle, player, party } = this.game
        this.school.update(delta)
        if(this.state === 'waiting')
        {
            if(this.isQuiet || party?.isOn || this.game.world.trail.run)
                return void (this.state = 'done')
            if(!this.isFree)
                return void (this.idle = 0)
            this.idle = physicalVehicle.xzSpeed < 1 ? this.idle + delta : 0
            if(this.idle > IDLE)
                this.begin()
        }
        // Who rides off has answered
        else if(this.state === 'shown' && this.card.isOpen)
        {
            const { x, z } = player.position
            if(!this.isFree || Math.hypot(x - this.from.x, z - this.from.z) > FAR)
                this.leave()
        }
    }

    async begin()
    {
        this.state = 'done'
        if((await import('./Party/Seat.js')).getSeat() || !this.isFree)
            return
        const { x, z } = this.game.player.position, saved = this.game.resume.getSaved(), last = this.getLast()
        this.from = { x, z }
        if(this.isFirst)
            this.greet()
        else if(saved)
            this.offer(saved, last)
        else if(this.hasNews)
            (await import('./WhatsNew.js')).WhatsNew.show()
        else if(last)
            this.offer(null, last)
    }

    say(card)
    {
        this.state = 'shown'
        this.card.show(card)
    }

    leave()
    {
        this.state = 'done'
        this.card.hide()
        this.game.view.flight.show(null)
        this.keep(VISITED, 1)
        this.onLeave?.()
        this.onLeave = null
    }

    greet()
    {
        this.say({
            title: 'Welcome to the expedition',
            text: 'Learn to drive in less than a minute, or go straight up NEXX Peak.',
            // Without the model of the headquarters there is no school to see
            acts: [ ...this.game.world.headquarters.isThere ? [ [ 'Driving school', () => { this.leave(); this.school.start() } ] ] : [], [ 'First drive', () => { this.leave(); this.drive(FIRST) } ], [ 'Look around', () => { this.leave() } ] ],
            close: () => { this.leave() }
        })
    }

    // The last drive, if there was one and all of it is still there
    getLast()
    {
        if(!this.hasDriven)
            return null
        const { trail } = this.game.world, { map, stage, car, paint, mode, isNight, isPractice } = trail.records.choice
        return MAPS[map] && CARS[car] && trail.isOpen(map, stage, mode) ? { map, stage, car, paint, mode, isNight, isPractice } : null
    }

    offer(saved, last)
    {
        const drive = saved ?? last, acts = [], add = (words, act) => { acts.push([ words, () => { this.leave(); act() } ]) }
        if(saved)
            add('Continue', () => { this.game.resume.start(saved) })
        if(last)
            add(saved ? 'From the start' : 'Drive again', () => { this.drive(last) })
        add('Change setup', async () => { (await import('./World/OffroadPanel.js')).OffroadPanel.show(drive.map) })
        const names = [ MAPS[drive.map].title, CARS[drive.car].title, MODES[drive.mode]?.title ].filter(Boolean).join(' · ')
        this.say({ title: 'Welcome back', text: saved ? `${names}. Your last checkpoint is at ${(saved.at / 1000).toFixed(1)} km.` : names, acts, close: () => { saved && this.game.resume.forget(); this.leave() } })
    }

    // One drive, however often it was pressed
    drive(choice)
    {
        const { trail } = this.game.world
        return !trail.run && !this.game.isPanelOpen && trail.start({ ...choice })
    }

    get first() { return FIRST }
}
