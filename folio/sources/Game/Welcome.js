import { Game } from './Game.js'
import { Card } from './Card.js'
import { Poster } from './Poster.js'
import { School } from './School.js'
import { RELEASE } from '../data/news.js'
import { MAPS, MODES } from '../data/offroad.js'
import { CARS } from '../data/cars.js'
import { SITES } from '../data/headquarters.js'

const VISITED = 'ride-welcome', NEWS = 'ride-news'
const FIRST = { map: 'peak', stage: 0, car: 'ridge', mode: 'explore', isNight: false, isPractice: false }
const FAR = 11, OFF = 1.5           // Metres until a card goes, and until the menu does

const read = (store, key) => { try { return store.getItem(key) } catch(error) { return null } }

/**
 * What meets the visitor: the main menu over the poster with the truck. For the first visit it offers the Driving Academy,
 * later the drive of the last time. Nothing of it stops the ride: who gives gas or closes it is at the headquarters, and a
 * checkpoint is never thrown away by that. Who came with a link, an invitation or a seat in a room doesn't see it
 */
export class Welcome
{
    constructor()
    {
        this.game = Game.getInstance()
        const { quality, respawns, ticker, inputs } = this.game
        this.card = new Card()
        this.poster = new Poster()
        this.school = new School(this)
        this.isKeeping = !quality.isTest
        // A link that leads somewhere, or the way back from the portfolio page
        this.isQuiet = /skip|join|play|check|spectator/i.test(location.hash) || respawns.isReturning || this.game.resume.isBack
        this.isFirst = !read(localStorage, VISITED) && !read(localStorage, 'ride-place') && !read(localStorage, 'ride-trail-2')
        this.hasNews = !this.isFirst && read(localStorage, NEWS) !== RELEASE
        this.state = 'waiting'
        this.isComing = false       // The menu comes again when what was opened from it is closed
        ticker.events.on('tick', () => { this.update() }, 14)
        // Who gives gas is at the headquarters
        inputs.events.on('forward', ({ active }) => { active && this.card.isMenu && this.card.isFree && this.leave() })
    }

    keep(key, value)
    {
        if(!this.isKeeping)
            return
        try { localStorage.setItem(key, value) } catch(error) { this.game.core.errors.add('welcome', error) }
    }

    get isBusy() { return this.card.isOpen || this.school.isOn }

    // Whether the main menu comes after loading: then the poster stays
    get willMeet() { return !this.isQuiet && this.state === 'waiting' && !this.game.party?.isOn && !this.game.world.trail?.run }

    // Where the camera looks at a place of the headquarters from
    getShot(name)
    {
        const { x, z, turn } = SITES[name], away = name === 'sign' ? 15 : 10.5
        return { eye: [ x + Math.sin(turn) * away, name === 'sign' ? 7 : 5, z + Math.cos(turn) * away ], aim: [ x, 1.2, z ] }
    }

    get isFree()
    {
        const { reveal, party, world, worlds, daily, tour, plane, story, inputs, isPanelOpen, domElement, studio, inspection } = this.game
        return reveal.step === 2 && !isPanelOpen && !party?.isOn && !world.trail.run && worlds.canMove && !worlds.current && !daily.run && !tour.isActive && !plane.isActive && !story?.isActive && !inspection?.isOn &&
            !studio?.mode && inputs.filters.has('wandering') && !domElement.querySelector('.invite.is-visible, .turn.is-visible')
    }

    update()
    {
        const { player, party, world, worlds, tour, plane, map } = this.game
        this.school.update(this.game.ticker.delta)
        if(this.state === 'waiting')
        {
            if(this.isQuiet || party?.isOn || world.trail.run)
                this.state = 'done', this.poster.hide()
            else if(this.isFree)
                this.begin()
        }
        // Who rides off has answered
        else if(this.state === 'shown' && this.card.isOpen)
        {
            const { x, z } = player.position
            if(!this.isFree || Math.hypot(x - this.from.x, z - this.from.z) > (this.card.isMenu ? OFF : FAR))
                this.leave()
        }
        else if(this.isComing)
        {
            if(world.trail.run || worlds.current || party?.isOn || party?.race || tour.isActive || plane.isActive || this.school.isOn)
                this.isComing = false
            else if(this.isFree && !this.card.isOpen && !map?.isOpen)
                this.home()
        }
    }

    // Something else has begun: the menu goes, and with it what covers the game
    yield()
    {
        const { world, worlds, party } = this.game
        this.state === 'shown' && this.card.isMenu && (world.trail?.run || worlds.current || party?.isOn) && this.leave()
    }

    // A place in a room that was lost comes first, see Party.js
    async begin()
    {
        this.state = 'done'
        if((await import('./Party/Seat.js')).getSeat() || !this.isFree)
            return void this.poster.hide()
        this.isFirst ? this.greet() : this.home()
    }

    say(card)
    {
        const { x, z } = this.game.player.position
        this.from = { x, z }
        this.state = 'shown'
        this.card.show(card)
    }

    leave()
    {
        this.state = 'done'
        this.isComing = false
        this.card.hide()
        this.poster.hide()
        this.game.view.flight.show(null)
        this.isFirst = false
        this.keep(VISITED, 1)
        this.onLeave?.()
        this.onLeave = null
    }

    // For the button of the menu: false where it has to be the other one
    open()
    {
        if(this.card.isMenu)
            return this.leave(), true
        if(!this.isFree || this.isBusy)
            return false
        this.home()
        return true
    }

    // The same frame for both: the truck, the way to everything above it, and what comes next at the left
    menu(card)
    {
        const { car, paint } = this.game.world.trail.records.choice
        this.poster.setTruck(CARS[car] ? car : FIRST.car, paint)
        this.poster.show()
        this.say({ ...card, isMenu: true, close: () => { this.leave() } })
    }

    // Away from here, and back when that is closed
    go(act, isBack = true)
    {
        return async () =>
        {
            this.leave()
            // A page that is still fetched is not one that was closed
            try { await act() } catch(error) { this.game.core.errors.add('menu', error) }
            this.isComing = isBack && !this.card.isOpen
        }
    }

    greet()
    {
        const { headquarters } = this.game.world
        this.menu({
            kind: 'first', title: 'Welcome', text: 'Six short lessons in your own truck. You can stop at any time.',
            // Without the model of the headquarters there is no course to see
            acts: [ headquarters.isThere ? [ 'Start Driving Academy', this.go(() => { this.game.world.trail.academy.start() }, false), { icon: 'play' } ] : [ 'First drive', this.go(() => { this.drive(FIRST) }, false), { icon: 'play' } ], [ 'Skip training', () => { this.game.world.trail.academy.skip(); this.leave(); this.home() }, { ask: 'Sure? Press again' } ], [ 'Explore HQ', () => { this.leave() } ] ]
        })
    }

    // The last drive, if there was one and all of it is still there
    getLast()
    {
        if(!read(localStorage, 'ride-trail-2'))
            return null
        const { trail } = this.game.world, { map, stage, car, paint, mode, isNight, isPractice } = trail.records.choice
        return MAPS[map] && CARS[car] && trail.isOpen(map, stage, mode) ? { map, stage, car, paint, mode, isNight, isPractice } : null
    }

    home()
    {
        const { resume, menu } = this.game, saved = resume.getSaved(), last = this.getLast(), drive = saved ?? last, act = (name) => this.go(() => this.game.world.headquarters.act(name))
        const names = drive && [ CARS[drive.car].title, saved ? `checkpoint at ${(saved.at / 1000).toFixed(1)} km` : MODES[drive.mode]?.title ].filter(Boolean).join(' · ')
        const acts = saved ? [ [ 'Continue', this.go(() => { resume.start(saved) }, false), { icon: 'play' } ] ] : [ [ last ? 'Drive again' : 'First drive', this.go(() => { this.drive(last ?? FIRST) }, false), { icon: 'play' } ] ]
        // The next drive writes over the checkpoint: only for who says so twice
        if(saved && last)
            acts.push([ 'Start over', this.go(() => { this.drive(last) }, false), { ask: 'Checkpoint goes. Again?' } ])
        this.menu({
            kind: saved ? 'saved' : last ? 'last' : 'new', title: drive ? MAPS[drive.map].title : 'Headquarters', text: names || `${MAPS[FIRST.map].title} · ${CARS[FIRST.car].title}`, acts,
            nav: [ [ 'Games', act('expeditions'), 'games' ], [ 'Garage', act('garage'), 'garage' ], [ 'Multiplayer', act('convoy'), 'friends' ], [ 'Academy', this.go(() => this.game.world.trail.academy.choose()), 'academy' ], [ 'Settings', this.go(() => { menu.open('options') }), 'settings' ] ],
            foot: [ [ 'Explore HQ', () => { this.leave() } ], [ 'What’s new', this.go(async () => { (await import('./WhatsNew.js')).WhatsNew.show(true, true) }), { isNew: this.hasNews } ], [ 'Portfolio', this.go(() => { menu.open('home') }) ], [ '60-second tour', this.go(() => { this.game.tour.start() }) ] ]
        })
    }

    // One drive, however often it was pressed
    drive(choice)
    {
        const { trail } = this.game.world
        return !trail.run && !this.game.isPanelOpen && (trail.academy.ask(choice) || trail.start({ ...choice }))
    }

    get first() { return FIRST }
}
