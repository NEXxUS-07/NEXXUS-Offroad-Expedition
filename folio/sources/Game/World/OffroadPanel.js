import { Game } from '../Game.js'
import { CARS, MAPS, MODES, getWhole } from '../../data/offroad.js'
import { SITES } from '../../data/headquarters.js'
import { COURSES, getRules, isExtreme } from '../../data/extreme.js'
import { getTime } from './Trail.js'
import { loadLightCar, loadStudioCar, PAINTS } from './Cars.js'
import { getName, SCAN } from '../Party/names.js'
import { getBoard } from '../../data/board.js'
import { cleanName, getLetters, MOST } from '../../data/carname.js'
import atlas from '../../data/atlas.json'
import heights from '../../data/heights.json'
import { getRise } from '../../data/rise.js'
import { getSpecs, setFold } from './CarSheet.js'
import { Convoy } from './Convoy.js'
import { personal } from '../Personal.js'

const STAR = (count) => `<em aria-label="${count} of 3 stars">${'★'.repeat(count)}${'☆'.repeat(3 - count)}</em>`
const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 4l-8 8 8 8"/></svg>'
const RIDES = Object.keys(CARS)
const icon = (path) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`

// Lands with a picture and no silent film of them

/**
 * Where an off-road drive begins. One page tells all about the chosen map: how far, how high, what ground, which car, which stages are open. From
 * there it starts, or goes to the garage and back, or to a room with friends. Who waits in the same room with this panel open comes along as
 * soon as one of them says go
 */
export class OffroadPanel
{
    // "isTogether": first to the room, as from the panel of all games
    static show(map = null, isTogether = null)
    {
        const panel = OffroadPanel.instance ??= new OffroadPanel()
        panel.show(map)
        isTogether && panel.gather()
    }

    // The garage of the headquarters, or its key in a car: first which car, then around it. No questions about a trail
    static showGarage()
    {
        const panel = OffroadPanel.instance ??= new OffroadPanel(), { game, trail } = panel
        if(game.isPanelOpen || game.studio.mode || trail.run || !game.worlds.canMove || game.worlds.current || game.party?.race)
            return
        Object.assign(panel, { isWaiting: false, choice: { ...trail.records.choice }, isTogether: !!game.party?.isOn, hasCar: false, call: null, step: 'visit' })
        panel.watch()
        panel.openGarage()
    }

    // Asked by a friend: only the car is left to choose, the trail is theirs
    static join(...call)
    {
        const panel = OffroadPanel.instance ??= new OffroadPanel()
        panel.choice = { ...panel.trail.records.choice }
        panel.isTogether = true
        panel.follow(...call)
    }

    // Invited by somebody in the room: the trail is known, so it goes straight to the car, and along as soon as they start
    static wait(map)
    {
        const panel = OffroadPanel.instance ??= new OffroadPanel()
        // The choice first: who never opened the panel before has none yet, and closing it asks for the car
        panel.choice = { ...panel.trail.records.choice }
        panel.hide()
        panel.isTogether = panel.isWaiting = true
        panel.hasCar = false
        panel.call = null
        panel.seen = 0
        panel.setMap(map)
        panel.watch()
        panel.step = 'lobby'
        panel.game.turnPhone.play()
        panel.openGarage()
    }

    constructor()
    {
        this.game = Game.getInstance()
        const element = this.element = document.createElement('div')
        element.className = 'wall-panel offroad-panel nexxus-menu-43'
        element.innerHTML = /* html */`
            <div class="sheet" role="dialog" aria-label="Off-road">
                <button class="close" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
                <div class="scene" aria-hidden="true"><img alt=""><video muted playsinline loop preload="none"></video></div>
                <div class="lobby">
                    <header><button class="all" data-brief aria-label="Back to the trail">${ARROW}</button><div><h2>Convoy</h2><p class="plan" role="status"></p></div></header>
                    <div class="folk">
                        <div class="tabs" role="tablist" aria-label="Who"><button role="tab" data-tab="friends">Friends</button><button role="tab" data-tab="invitations">Invitations</button><button role="tab" data-tab="nearby">Nearby</button></div>
                        <div class="lists"><ul class="people"></ul><ul class="others"></ul><p class="empty"><span></span><button data-retry>Try again</button></p></div>
                    </div>
                    <div class="meet">
                        <form class="enter"><label>Your name<input name="name" maxlength="14" autocomplete="nickname" autocapitalize="words" required></label><button class="go" type="submit" value="create">Create a room</button><label>Room number<input name="room" inputmode="numeric" pattern="[1-9][0-9]{4}" maxlength="5" placeholder="12345"></label><button class="join" type="submit" value="join">Join</button><button class="scan" type="button" data-scan>${icon(SCAN)}<span>Scan a friend's code</span></button></form>
                        <div class="room"><canvas class="qr" role="img" aria-label="Code of this room, for the camera of a friend"></canvas><div class="code"><small>Room</small><strong></strong></div><button data-share>Share the link</button><button data-other>Leave</button></div>
                        <p class="error" role="alert"></p>
                    </div>
                    <div class="ends"><div class="where" role="group" aria-label="Where to">${Object.entries(MAPS).map(([ name, { title } ]) => `<button data-map="${name}">${title}</button>`).join('')}</div><button data-garage>Choose the car</button><button class="go" data-brief>Choose the trail</button></div>
                </div>
                <section class="atlas" aria-label="Map of the trail">
                    <button class="fold" aria-expanded="true">${icon('<path d="M3 6l6-2.500 6 2.500 6-2.500v14.500L15 20.500 9 18l-6 2.500zM9 3.500V18M15 6v14.500"/>')}<span>Map</span></button>
                    <div class="page"><div class="paper"><img alt="" decoding="async"><svg viewBox="0 0 1000 1000" aria-hidden="true"></svg></div><p><strong></strong><span></span></p></div>
                </section>
                <div class="choice">
                    <header><button class="all" data-all aria-label="All maps">${ARROW}</button><div><h2></h2><p class="under"></p></div></header>
                    <ul class="facts"></ul>
                    <div class="modes" role="group" aria-label="How to drive">${Object.entries(MODES).map(([ name, { title, text } ]) => `<button data-mode="${name}" title="${text}"><strong>${title}</strong></button>`).join('')}</div>
                    <div class="scroll">
                        <div class="stages"></div>
                        <p class="route"></p>
                        <p class="note" role="status"></p>
                    </div>
                    <div class="row"><button class="night" data-night aria-pressed="false" aria-label="Night">${icon('<path d="M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z"/>')}<span>Night</span></button><button class="night" data-practice aria-pressed="false" aria-label="Practice">${icon('<path d="M4 12a8 8 0 1 0 2.500-5.800M4 4v4.500h4.500"/>')}<span>Practice</span></button><button class="night" data-drills aria-label="Obstacles">${icon('<path d="M3 18h18M6 18l4-9 3 5 2-3 3 7"/>')}<span>Obstacles</span></button></div>
                    <div class="starts"><button class="go" data-start><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 3.800v16.400L20 12z"/></svg><span></span></button><button data-garage>${icon('<path d="M3 20V9l9-5 9 5v11M7 20v-8h10v8M7 16h10"/>')}<span>Garage<small></small></span></button><button data-invite-all>${icon('<circle cx="9" cy="8.500" r="3.500"/><path d="M2.500 20c0-4 2.500-6.500 6.500-6.500S15.500 16 15.500 20M18.500 8v6M15.500 11h6"/>')}<span>Invite</span></button></div>
                    <figure class="rise"><figcaption></figcaption><svg viewBox="0 0 400 60" preserveAspectRatio="none" role="img"></svg></figure>
                </div>
            </div>`
        this.game.domElement.append(element)
        this.ui = { maps: [ ...element.querySelectorAll('[data-map]') ], title: element.querySelector('.choice h2'), under: element.querySelector('.under'), facts: element.querySelector('.facts'), car: element.querySelector('.choice [data-garage] small'), startText: element.querySelector('[data-start] span'), rise: element.querySelector('.rise'), modes: [ ...element.querySelectorAll('[data-mode]') ], stages: element.querySelector('.stages'), note: element.querySelector('.note'), route: element.querySelector('.route'), night: element.querySelector('[data-night]'), practice: element.querySelector('[data-practice]'), form: element.querySelector('.enter'), number: element.querySelector('.code strong'), people: element.querySelector('.people'), error: element.querySelector('.error'), share: element.querySelector('[data-share]'), start: element.querySelector('[data-start]'), atlas: element.querySelector('.atlas'), qr: element.querySelector('.qr'), plan: element.querySelector('.plan') }
        this.ui.form.addEventListener('submit', (event) => { event.preventDefault(); this.enter(event.submitter?.value === 'create' || !this.ui.form.elements.room.value ? null : this.ui.form.elements.room.value) })
        // Enter presses the first button of a form, and that one makes a room of one's own
        this.ui.form.elements.room.addEventListener('keydown', (event) =>
        {
            if(event.key !== 'Enter' || event.isComposing || !event.target.value)
                return
            event.preventDefault()
            this.ui.form.reportValidity() && this.enter(event.target.value)
        })
        this.convoy = new Convoy(element.querySelector('.lobby'))
        this.convoy.onLeave = () => { this.hide() }
        this.convoy.onJoin = (room) => this.enter(room)
        this.convoy.onError = (words) => { this.ui.error.textContent = words }

        const fold = element.querySelector('.fold')
        // On a phone the picture of the trail is seen first
        if(innerHeight < 520)
            this.ui.atlas.classList.add('is-folded'), fold.setAttribute('aria-expanded', false)
        fold.addEventListener('click', () =>
        {
            const isOpen = !this.ui.atlas.classList.toggle('is-folded')
            fold.setAttribute('aria-expanded', isOpen)
        })
        for(const type of [ 'pointerdown', 'touchstart', 'wheel' ])
            element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
        for(const type of [ 'keydown', 'keyup' ])
            element.addEventListener(type, (event) => { event.stopPropagation(); if(event.code === 'Escape' && type === 'keydown') this.hide() })
        element.addEventListener('click', (event) =>
        {
            if(event.target === element || event.target.closest('.close'))
                return this.hide()
            const { map, stage, invite, along, mode, tab, ...rest } = event.target.closest('button')?.dataset ?? {}
            if('all' in rest)
            {
                this.hide()
                return import('../GamesPanel.js').then(({ GamesPanel }) => { GamesPanel.show() })
            }
            if('inviteAll' in rest)
                return this.gather()
            if('brief' in rest)
                return this.back('map')
            if(tab)
                return this.convoy.set(tab)
            if('retry' in rest)
                return this.convoy.retry()
            if(invite)
                return this.invite(invite)
            if(along)
                return OffroadPanel.wait(this.game.party.riders.get(along)?.plan?.map ?? this.choice.map)
            if('other' in rest)
                return this.leaveRoom()
            if('scan' in rest)
                return this.scan()
            if('share' in rest)
                return this.share()
            if('start' in rest)
                return this.go()
            if('night' in rest)
                this.choice.isNight = !this.choice.isNight
            else if('drills' in rest)
            {
                const { map } = this.choice
                this.hide()
                return import('./PracticePanel.js').then(({ PracticePanel }) => { PracticePanel.show(map) })
            }
            else if('practice' in rest)
                this.choice.isPractice = !this.choice.isPractice
            else if('garage' in rest)
                return this.openGarage()
            else if(map)
            {
                if(this.isWaiting)
                    return
                this.setMap(map)
                this.trail.prepare(this.choice.map, this.choice.car)
            }
            else if(stage)
                this.choice.stage = Number(stage)
            else if(mode)
            {
                this.choice.mode = mode
                if(!this.trail.isOpen(this.choice.map, this.choice.stage, mode))
                    this.choice.stage = this.getNext(this.choice.map)
            }
            else
                return
            this.game.audio.groups.get('click')?.play()
            this.fill()
        })
    }

    get trail()
    {
        return this.game.world.trail
    }

    // The first one without a star
    getNext(map)
    {
        const next = this.trail.records[map].stars.slice(0, getWhole(map)).findIndex(stars => !stars)
        return next < 0 ? getWhole(map) : next
    }

    setMap(map)
    {
        if(MAPS[map] && map !== this.choice.map)
            Object.assign(this.choice, { map, stage: this.getNext(map), mode: this.choice.mode === 'extreme' && !isExtreme(map) ? 'race' : this.choice.mode })
    }

    show(map)
    {
        this.isWaiting = false
        this.choice = { ...this.trail.records.choice }
        const { party } = this.game
        this.isTogether = !!party?.isOn
        // The one that is named on the page. Another one is chosen in the garage
        this.hasCar = true
        this.call = null
        this.watch()
        this.setMap(map)
        if(!this.trail.isOpen(this.choice.map, this.choice.stage, this.choice.mode))
            this.choice.stage = this.getNext(this.choice.map)
        this.step = 'map'
        this.element.classList.add('is-open')
        this.game.isPanelOpen = this.game.worlds.isCovered = true
        this.fill()
        this.trail.prepare(this.choice.map, this.choice.car)
        // The room and its car are there before the garage opens
        const { showroom } = this.game.studio
        showroom.wantedCar = [ this.ride, this.choice.paint, this.getSign(this.ride) ]
        showroom.isReady ? loadStudioCar(this.ride).catch(() => {}) : showroom.preload().catch(() => {}).then(() => { this.element.classList.contains('is-open') && this.trail.prepare(this.choice.map, this.choice.car) })
    }

    // Behind the page: the picture of the trail, and a silent film of it where that costs nothing the drive needs
    setScene(map)
    {
        const scene = this.element.querySelector('.scene'), [ image, video ] = scene.children
        if(this.scene === map)
            return video.paused && scene.classList.contains('is-moving') && video.play().catch(() => {})
        this.scene = map
        scene.classList.remove('is-moving')
        image.src = `/world/ui/map/intro-${map}.webp`
        const { quality } = this.game, isCalm = personal.isCalm || quality.light > 1 || quality.preset === 'low' || quality.preset === 'ultralow' || navigator.connection?.saveData
        video.removeAttribute('src')
        if(isCalm)
            return video.load()
        video.src = `/world/ui/map/intro-${map}.mp4?cb=1`
        video.onplaying = () => { scene.classList.add('is-moving') }
        video.play().catch(() => {})
    }

    // A room for friends, with the map that is chosen here
    async gather()
    {
        this.game.audio.groups.get('click')?.play()
        this.isTogether = true
        this.game.turnPhone.play()
        this.step = 'lobby'
        const { Party } = await import('../Party/Party.js')
        Party.get()
        this.game.friends.look()
        this.watch()
        const { party } = this.game
        this.ui.form.elements.name.value = party.name || getName()
        this.fill()
        // Known already: straight into a room, so that friends can be asked at once
        if(party.name && !party.isOn)
            await this.enter()
    }

    // To write another number, or to scan
    leaveRoom()
    {
        this.game.party.leave()
        this.ui.form.elements.room.value = ''
        this.fill()
    }

    // The others press go: along at once with the chosen car, or to the garage first
    watch()
    {
        const { party, friends } = this.game
        if(!party || this.isWatching)
            return
        this.isWatching = true
        party.onTrail = (join, end, refuse) =>
        {
            const isOpen = this.element.classList.contains('is-open'), inGarage = this.game.studio.mode === 'offroad' && !isOpen
            if(!this.isTogether || !inGarage && !isOpen)
                return false
            if(!this.hasCar || inGarage)
                this.follow(join, end, refuse)
            else
            {
                this.keep()
                join()
                this.hide()
            }
            return true
        }
        const refresh = () =>
        {
            this.tellPlan()
            this.catchUp()
            if(this.step === 'lobby' && this.element.classList.contains('is-open'))
                this.fillLobby()
        }
        party.onPlan = refresh
        party.isAlong = () => this.isOpen && this.isTogether
        friends.events.on('change', refresh)
        setInterval(refresh, 1000)
    }

    get isOpen()
    {
        return this.element.classList.contains('is-open') || this.game.studio.mode === 'offroad'
    }

    // Who is in the room knows at once where this goes, long before anybody starts
    tellPlan()
    {
        const { party } = this.game
        if(!party?.isOn)
            return this.told = null
        const { map, stage } = this.choice, isOn = this.isOpen && this.isTogether && !this.trail.run
        const plan = isOn ? { e: 'trail-plan', m: map, s: stage, h: this.isWaiting ? 0 : 1, k: this.hasCar ? 1 : 0 } : { e: 'trail-plan' }
        const key = JSON.stringify([ plan, isOn && [ ...party.link.peers.values() ].filter(({ isOpen }) => isOpen).map(({ id }) => id) ])
        if(key === this.told || !isOn && !this.told)
            return
        this.told = isOn ? key : null
        party.link.peers.size && party.link.say(plan)
    }

    // The one who picks the trail, for those who wait
    getHost()
    {
        return [ ...this.game.party.riders.values() ].find(({ plan }) => plan?.isHost)
    }

    // The others changed their mind, or drive already
    catchUp()
    {
        const { party } = this.game
        if(!this.isWaiting || !this.isOpen || this.trail.run || !party?.isOn)
            return
        const { plan } = this.getHost() ?? {}
        if(plan && (plan.map !== this.choice.map || plan.stage !== this.choice.stage))
        {
            this.choice.map = plan.map
            this.choice.stage = plan.stage
            // First the garage they stand in, then the land behind it
            const { map } = plan
            this.game.studio.showroom.preload().catch(() => {}).then(() => { this.choice.map === map && !this.trail.run && this.trail.prepare(map, this.choice.car) })
        }
        const rider = this.hasCar && !this.call && [ ...party.riders.values() ].find(({ status }) => status?.drive?.map === this.choice.map)
        this.seen = rider ? (this.seen ?? 0) + 1 : 0
        if(this.seen < 4)
            return
        this.keep()
        party.enterDrive(rider.id)
        this.hide()
    }

    // The garage with a clock. "end" is when the others leave
    follow(join, end, refuse)
    {
        clearInterval(this.clock)
        const call = this.call = { join, end, refuse }
        this.game.studio.mode === 'offroad' && !this.element.classList.contains('is-open') || this.openGarage()
        // The garage is closed to somebody in the middle of another game
        if(this.game.studio.mode !== 'offroad')
            return this.leave(true)
        const tick = () =>
        {
            if(this.call !== call)
                return clearInterval(this.clock)
            // The garage was closed: that is a no
            if(!this.isOpen)
                return this.leave(false)
            const left = Math.ceil((end - performance.now()) / 1000)
            this.garage.querySelector('.go').textContent = `Drive  ${Math.max(0, left)}`
            left <= 0 && this.leave(true)
        }
        this.clock = setInterval(tick, 250)
        tick()
    }

    // Out of the garage: to the friends, or not
    leave(isIn)
    {
        const { call, game: { studio } } = this
        this.call = null
        clearInterval(this.clock)
        if(!isIn)
        {
            this.hide()
            return call.refuse()
        }
        this.keep()
        call.join()
        this.hide()
    }

    // Into a room by its number, or into a new one
    async enter(room = null)
    {
        const { party } = this.game, { name } = this.ui.form.elements
        party.ui.name.value = name.value
        this.isEntering = true
        this.element.classList.add('is-busy')
        this.fillLobby()
        await party.join(room ? { room } : { isPrivate: true })
        this.isEntering = false
        this.element.classList.remove('is-busy')
        this.ui.error.textContent = party.isOn ? '' : party.ui.error.textContent
        this.fill()
    }

    // The camera reads the code on the phone of a friend
    async scan()
    {
        const { scanRoom } = await import('../Party/Scan.js'), room = await scanRoom()
        if(!room)
            return
        this.ui.form.elements.room.value = room
        this.ui.form.elements.name.value ||= getName()
        await this.enter(room)
    }

    async invite(id)
    {
        const { friends, party } = this.game
        // A friend needs a room to come to
        if(!party.isOn)
            await this.enter()
        if(!party.isOn)
            return
        ;(this.invited ??= new Map()).set(id, performance.now())
        this.fillLobby()
        try { await friends.call(id, `trail-${this.choice.map}`) }
        catch(error)
        {
            this.invited.delete(id)
            this.ui.error.textContent = error.message
        }
        this.fillLobby()
    }

    async share()
    {
        await this.game.party.share()
        this.ui.share.textContent = 'Link copied'
        setTimeout(() => { this.ui.share.textContent = 'Share the link' }, 1600)
    }

    // Who is in the room, and which friends could come
    fillLobby()
    {
        const { party, friends } = this.game, { ui } = this
        this.element.classList.toggle('is-in-room', party.isOn)
        this.convoy.fill()
        const room = party.isOn ? party.link.me.room : null
        if(room && this.drawn !== room)
        {
            this.drawn = room
            ui.number.textContent = room
            party.drawCode(room, ui.qr)
        }
        this.element.querySelector('.lobby [data-garage]').textContent = this.hasCar ? 'Change the car' : 'Choose the car'
        const host = this.isWaiting ? this.getHost() : null, { map, stage } = this.choice
        const where = `${MAPS[map].title} · ${MAPS[map].stages[stage]?.name ?? 'Whole trail'}`
        ui.plan.textContent = this.convoy.isOffline ? party.isOn ? 'Connection lost. Reconnecting…' : 'You are offline' : this.isEntering ? 'Connecting…' : !party.isOn ? 'Create a room, or join the one of a friend.' : !this.isWaiting ? 'Friends see at once where you go, and come straight here.' : host ? `${where}. ${this.hasCar ? `Waiting for ${host.name} to start` : `${host.name} picks the trail`}` : 'Waiting for your friend…'
        const row = (name, text, id = null, along = null) =>
        {
            const item = document.createElement('li'), strong = document.createElement('strong'), span = document.createElement('span')
            strong.textContent = name
            span.textContent = text
            item.append(strong, span)
            if(along)
            {
                const button = document.createElement('button')
                button.dataset.along = along
                button.textContent = 'Go along'
                item.append(button)
            }
            if(id)
            {
                const button = document.createElement('button'), isAsked = performance.now() - (this.invited?.get(id) ?? - Infinity) < 20000
                button.dataset.invite = id
                button.textContent = isAsked ? 'Asked' : 'Invite'
                button.disabled = isAsked
                item.append(button)
            }
            return item
        }
        const { link } = party, peers = [ ...link.peers.values() ], here = new Set(peers.map(({ id }) => id))
        const getState = ({ id, isOpen }) =>
        {
            const { plan } = party.riders.get(id) ?? {}
            return !isOpen && !link.isSlow(id) ? 'Connecting' : plan?.isHost && !this.isWaiting ? `Picks ${MAPS[plan.map].title}` : plan?.isReady ? 'Ready' : plan ? 'Choosing the car' : 'In the room'
        }
        const list = [ ...!party.isOn ? [] : [ [ 'You', this.hasCar ? 'Ready' : 'Choose your car' ], ...peers.map((peer) => [ peer.name, getState(peer), null, !this.isWaiting && party.riders.get(peer.id)?.plan?.isHost ? peer.id : null ]), ...party.getMissing().map(([ name ]) => [ name, 'Disconnected, can come back' ]) ], ...friends.list.filter(({ player }) => !here.has(player)).map(({ n, isOnline, id }) => [ n, isOnline ? 'Online' : 'Away', id ]) ]
        const key = JSON.stringify([ list, [ ...this.invited ?? [] ].map(([ id, time ]) => [ id, performance.now() - time < 20000 ]) ])
        if(key !== this.lobbyKey)
        {
            this.lobbyKey = key
            ui.people.replaceChildren(...list.map(item => row(...item)))
        }
    }

    // "isGarage" goes on to the garage, which stays as it is behind the maps
    hide(isGarage = false)
    {
        const wasOpen = this.element.classList.contains('is-open')
        this.element.querySelector('.scene video').pause()
        this.element.classList.remove('is-open')
        if(wasOpen)
            this.game.isPanelOpen = this.game.worlds.isCovered = false
        this.openSign(false)
        !isGarage && this.game.studio.mode === 'offroad' && this.game.studio.close()
        !isGarage && this.game.party && this.isWatching && setTimeout(() => { this.tellPlan() }, 0)
        document.activeElement?.blur()
    }

    fill()
    {
        const { ui, choice, trail } = this
        // Points are for one driver
        if(this.isTogether && choice.mode === 'skill')
            choice.mode = 'race'
        if(choice.mode === 'extreme')
            isExtreme(choice.map) ? choice.stage = getWhole(choice.map) : choice.mode = 'race'
        const { map, stage, mode } = choice, isHardest = mode === 'extreme', isRace = mode === 'race'
        this.element.classList.contains('is-open') && this.setScene(map)
        this.element.classList.toggle('is-waiting', !!this.isWaiting)
        this.isWatching && this.tellPlan()
        this.element.dataset.step = this.step
        if(this.step === 'lobby')
            this.fillLobby()
        const friends = this.isTogether && this.game.party?.isOn ? this.game.party.link.peers.size : 0
        ui.startText.textContent = friends ? `Start with ${friends} ${friends === 1 ? 'friend' : 'friends'}` : 'Start expedition'
        ui.night.setAttribute('aria-pressed', !!choice.isNight)
        const { stages } = MAPS[map], { stars, times, skill } = trail.records[map], old = trail.records.before[map].times
        for(const button of ui.modes)
        {
            button.setAttribute('aria-pressed', button.dataset.mode === mode)
            button.disabled = this.isTogether && button.dataset.mode === 'skill'
            button.hidden = button.dataset.mode === 'extreme' && !isExtreme(map)
        }
        for(const button of ui.maps)
            button.setAttribute('aria-pressed', button.dataset.map === map)
        this.drawAtlas(map, stage)
        this.fillFacts()
        ui.practice.hidden = !isHardest
        ui.practice.setAttribute('aria-pressed', !!choice.isPractice)
        this.element.classList.toggle('is-extreme', isHardest)
        const list = [ ...stages, { name: 'Whole trail', from: 0, to: stages.at(- 1).to } ]
        ui.stages.innerHTML = list.map(({ name, from, to }, i) => `<button data-stage="${i}" aria-pressed="${i === stage}" ${trail.isOpen(map, i, mode) ? '' : 'disabled'}><b>${i === stages.length ? '★' : i + 1}</b><span>${name}<small>${i === stages.length ? '' : `${Math.round((to - from) / 10) * 10} m`}${isRace && times[i] ? `${i === stages.length ? '' : ' · '}${getTime(times[i])}` : isRace && old[i] ? `${i === stages.length ? '' : ' · '}4.0: ${getTime(old[i])}` : i === stages.length ? `${(to / 1000).toFixed(2)} km` : ''}</small></span>${!trail.isOpen(map, i, mode) ? '<em>Locked</em>' : isRace ? STAR(stars[i]) : mode === 'skill' ? `<em>${skill[i] ? `${skill[i]}%` : 'New'}</em>` : '<em>Start</em>'}</button>`).filter((_, i) => !isHardest || i === stages.length).join('')
        const part = list[stage], minutes = Math.max(1, Math.round((part.to - part.from) / MAPS[map].pace / 60 * 1.35)), grounds = MAPS[map].grounds[stage] ?? [ ...new Set(MAPS[map].grounds.flat()) ].slice(0, 4)
        ui.route.textContent = isHardest ? `${COURSES[map].name}: ${COURSES[map].words} · ${trail.extreme.getRecord(map)}` : `${grounds.join(' · ')} · about ${minutes} min`
        ui.note.textContent = this.isLate ? 'Finish the other race first.' : isHardest ? getRules(map, choice.isPractice) : mode === 'explore' ? 'From here to the end of the trail. Recover to the last checkpoint as often as you like.' : mode === 'skill' ? 'Each hard part: no damage, no wheelspin, one go. After 2 tows from the last checkpoint.' : `${stage === stages.length ? '3 tows' : '1 tow'}, then again from the last checkpoint. Third star below ${getTime(trail.getPar(map, stage)).replace(/\.\d$/, '')}.`
        this.isLate = false
    }

    // What is known about it, from the same numbers the drive uses
    fillFacts()
    {
        const { ui, choice: { map, stage, car } } = this, { title, text, stages, grounds } = MAPS[map], { count, most } = getBoard(this.trail.records, MAPS).find(({ name }) => name === map)
        ui.title.textContent = title
        ui.under.textContent = text
        const fact = (path, words) => `<li>${icon(path)}<span>${words}</span></li>`
        ui.facts.innerHTML = fact('<circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M7 18h6a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h6"/>', `${(stages.at(- 1).to / 1000).toFixed(1)} km`) + fact('<path d="M12 3.500l9 4.500-9 4.500L3 8zM3.500 12l8.500 4.300 8.500-4.300M3.500 16l8.500 4.300 8.500-4.300"/>', `${stages.length} stages`)
            + fact('<path d="M3 8c3-3 5 3 9 0s6 3 9 0M3 13c3-3 5 3 9 0s6 3 9 0M3 18c3-3 5 3 9 0s6 3 9 0"/>', [ ...new Set(grounds.flat()) ].slice(0, 3).join(' · ')) + fact('<path d="M12 3.500l2.600 5.400 5.900.800-4.300 4.100 1 5.900L12 16.900l-5.200 2.800 1-5.900L3.500 9.700l5.900-.8z"/>', `${count} of ${most} stars`)
        ui.car.textContent = CARS[car].title
        const { path, low, high, from, to } = getRise(heights[map], heights.step, stages, stage)
        ui.rise.querySelector('figcaption').innerHTML = `<span>${high} m</span><span>${low} m</span>`
        const drawing = ui.rise.querySelector('svg')
        drawing.setAttribute('aria-label', `The way goes from ${low} to ${high} metres`)
        drawing.innerHTML = `<rect x="${from}" y="0" width="${to - from}" height="60"/><path class="land" d="${path} V60 H0 Z"/><path class="line" d="${path}"/>`
    }

    // The drawn map of the land with the real way on it, the chosen part in orange. scripts/atlas.py says where it runs
    drawAtlas(map, stage)
    {
        const { atlas: root } = this.ui, { stages, checks } = atlas[map], { title, text } = MAPS[map], lines = stages.map(list => `M${list.join(' ')}`), isPart = stage < stages.length
        const paper = root.querySelector('.paper'), image = paper.querySelector('img'), src = MAPS[map].image
        if(image.getAttribute('src') !== src)
            image.src = src
        const spot = ([ x, y ], name, kind) => `<g class="${kind}" transform="translate(${x} ${y})"><circle r="21"/><text y="9">${name}</text></g>`
        const gates = [], ends = stages.map(list => list.slice(0, 2)), last = stages.at(- 1).slice(- 2)
        for(let i = 0; i < checks.length; i += 2)
            gates.push(`<circle class="gate" cx="${checks[i]}" cy="${checks[i + 1]}" r="7"/>`)
        paper.querySelector('svg').innerHTML = `${lines.map(line => `<path class="edge" d="${line}"/>`).join('')}${lines.map((line, i) => `<path class="${!isPart || i === stage ? 'way is-on' : 'way'}" d="${line}"/>`).join('')}${gates.join('')}${ends.map((end, i) => spot(end, i + 1, !isPart || i === stage ? 'is-on' : '')).join('')}${spot(last, '★', isPart ? 'end' : 'end is-on')}`
        // Closer to the chosen part, never over the edge of the paper
        let zoom = 1, x = 0, y = 0
        if(isPart)
        {
            const list = stages[stage], xs = list.filter((_, i) => i % 2 === 0), ys = list.filter((_, i) => i % 2), low = [ Math.min(...xs), Math.min(...ys) ], high = [ Math.max(...xs), Math.max(...ys) ]
            zoom = Math.min(1.9, 840 / Math.max(high[0] - low[0], high[1] - low[1], 1))
            zoom = zoom < 1.2 ? 1 : zoom        // Not worth losing the ends of the trail
            const move = (k) => Math.min(0, Math.max(100 * (1 - zoom), 50 - (low[k] + high[k]) / 20 * zoom))
            x = move(0)
            y = move(1)
        }
        paper.style.transform = `translate(${x.toFixed(2)}%, ${y.toFixed(2)}%) scale(${zoom.toFixed(3)})`
        paper.style.setProperty('--zoom', zoom.toFixed(3))
        root.querySelector('p strong').textContent = title
        root.querySelector('p span').textContent = `${text} · ${checks.length / 2} checkpoints`
    }

    // The car, on the stand of the garage
    openGarage()
    {
        const { studio } = this.game
        this.hide(true)
        this.before = { car: this.choice.car, paint: this.choice.paint, hasCar: this.hasCar, step: this.step }
        if(!this.garage)
        {
            const element = this.garage = document.createElement('div')
            element.className = 'ride-garage nexxus-menu-43'
            element.innerHTML = /* html */`
                <button class="back">${ARROW}<span>Back</span></button>
                <aside class="sheet" aria-label="The car"><div class="ride"><button class="step" data-step="-1" aria-label="Before">${ARROW}</button><div><strong role="status"></strong><span class="dots" aria-hidden="true">${RIDES.map(() => '<i></i>').join('')}</span></div><button class="step" data-step="1" aria-label="Next">${ARROW}</button></div>
                    <button class="fold">${icon('<path d="M4 6h16M4 12h16M4 18h10"/>')}<span>Details</span></button>
                    <div class="more"><p role="status"></p><ul class="specs"></ul></div></aside>
                <div class="rail">
                <div class="paints" role="group" aria-label="Colour">${PAINTS.map((colour, i) => `<button data-paint="${i}" style="--paint:${colour}" aria-label="Colour ${i + 1}"></button>`).join('')}</div>
                <button class="sign" data-sign aria-expanded="false">Door name</button>
                <button class="around" data-around>Inspect</button>
                <button class="go"></button></div>`
            setFold(element.querySelector('.sheet'))
            studio.element.append(element)
            this.setSign()
            element.addEventListener('click', (event) =>
            {
                const button = event.target.closest('button'), { choice } = this
                if(!button)
                    return
                const { step, paint, around, sign } = button.dataset
                if(sign !== undefined)
                    return this.openSign(this.sign.hidden)
                this.openSign(false)
                if(around !== undefined)
                    return this.lookAround()
                if(step)
                    return this.change(Number(step))
                if(paint)
                    (this.paints ??= {})[choice.car] = choice.paint = Number(paint)
                else
                {
                    if(this.call)
                        return this.leave(button.classList.contains('go'))
                    const isChosen = button.classList.contains('go'), { step: from } = this.before
                    if(from === 'visit' && !isChosen)
                    {
                        this.keep()
                        return this.hide()
                    }
                    // Back is back: with the car that was named before
                    isChosen ? this.hasCar = true : Object.assign(choice, { car: this.before.car, paint: this.before.paint })
                    isChosen && this.trail.prepare(choice.map, choice.car)
                    return this.back(from === 'lobby' ? 'lobby' : 'map')
                }
                this.game.audio.groups.get('click')?.play()
                this.fillGarage()
            })
        }
        studio.onSwipe = (step) => { this.change(step) }
        this.garage.querySelector('.go').textContent = this.isWaiting ? 'Ready' : this.step === 'visit' ? 'Expeditions' : 'Take this car'
        // Chosen before the room opens, so that only this one is loaded
        studio.showroom.wantedCar = [ this.ride, this.choice.paint, this.getSign(this.ride) ]
        studio.mode !== 'offroad' && studio.open('offroad')
        // The other three while this one is looked at: a swipe shows them at once
        Promise.all(RIDES.map(loadLightCar)).catch((error) => { console.warn('Garage:', error.message) })
        // Not possible now, in a race for example
        if(studio.mode !== 'offroad' && this.step === 'visit')
            return
        if(studio.mode !== 'offroad')
            return this.call || this.back(this.isWaiting ? 'lobby' : 'map')
        this.fillGarage()
    }

    // A name for both front doors of this car: seen while it is written, kept with "Save"
    setSign()
    {
        const { element } = this.game.studio, form = this.sign = document.createElement('form')
        form.className = 'ride-sign'
        form.hidden = true
        form.autocomplete = 'off'
        form.innerHTML = /* html */`<input type="text" maxlength="120" enterkeyhint="done" spellcheck="false" aria-label="Name on the doors" placeholder="Name on the doors"><span aria-hidden="true"></span><button type="submit">Save</button><button type="button" class="wipe">Remove</button>`
        element.append(form)
        const [ input ] = form.children
        for(const type of [ 'keydown', 'keyup', 'pointerdown', 'mousedown', 'touchstart', 'wheel' ])
            form.addEventListener(type, (event) => { event.stopPropagation(); event.code === 'Escape' && type === 'keydown' && this.openSign(false) }, { passive: true })
        // Nothing is cut while letters are still put together, as in Hindi or Japanese
        input.addEventListener('input', () => { this.fillGarage() })
        form.addEventListener('submit', (event) => { event.preventDefault(); this.keepSign(input.value) })
        form.querySelector('.wipe').addEventListener('click', () => { this.keepSign('') })
    }

    openSign(isOpen)
    {
        const { sign, garage, ride } = this
        if(!sign || sign.hidden === !isOpen)
            return
        sign.hidden = !isOpen
        garage.querySelector('.sign').setAttribute('aria-expanded', isOpen)
        const [ input ] = sign.children, { names } = this.trail.records.choice
        input.value = names[ride] ?? ''
        sign.querySelector('.wipe').hidden = !names[ride]
        isOpen ? input.focus({ preventScroll: true }) : input.blur()
        this.fillGarage()
    }

    keepSign(value)
    {
        const { names } = this.trail.records.choice, name = cleanName(value)
        name ? names[this.ride] = name : delete names[this.ride]
        this.trail.save()
        // Also on the car that is outside
        this.trail.truck.name === this.ride && this.trail.truck.setSign()
        this.game.audio.groups.get('click')?.play()
        this.openSign(false)
    }

    // What is written now, or what was kept
    getSign(ride)
    {
        return this.sign && !this.sign.hidden && ride === this.ride ? cleanName(this.sign.children[0].value) : this.trail.records.choice.names[ride] ?? ''
    }

    change(step)
    {
        this.openSign(false)
        const { choice } = this
        const ride = RIDES[(RIDES.indexOf(this.ride) + step + RIDES.length) % RIDES.length]
        // Each one keeps the colour it was given
        choice.car = ride
        choice.paint = this.paints?.[ride] ?? CARS[ride].paint
        this.game.audio.groups.get('click')?.play()
        this.fillGarage(step)
    }

    // Around the real car, in it and below it, in front of the garage
    lookAround()
    {
        this.keep()
        this.trail.save()
        this.hide()
        this.game.inspection.open()
    }

    get canLookAround()
    {
        const { garage: { x, z } } = SITES, { position } = this.game.player
        return !this.call && !this.isWaiting && !this.trail.run && !this.game.worlds.current && Math.hypot(position.x - x, position.z - z) < 45
    }

    get ride()
    {
        return this.choice.car
    }

    fillGarage(step = 0)
    {
        const { garage, ride, choice } = this, car = CARS[ride]
        garage.querySelector('strong').textContent = car.title
        garage.querySelector('.around').hidden = !this.canLookAround
        this.game.inspection?.foresee(this.canLookAround && this.game.studio.mode === 'offroad' ? ride : null)
        garage.querySelector('p[role]').textContent = car.feature
        garage.querySelector('.specs').innerHTML = getSpecs(ride)
        for(const button of garage.querySelectorAll('[data-paint]'))
            button.setAttribute('aria-pressed', Number(button.dataset.paint) === choice.paint)
        garage.querySelectorAll('.dots i').forEach((dot, i) => { dot.classList.toggle('is-on', RIDES[i] === ride) })
        const { showroom } = this.game.studio, shown = [ ride, choice.paint, this.getSign(ride) ]
        garage.querySelector('.sign').textContent = this.trail.records.choice.names[ride] ? 'Edit name' : 'Door name'
        this.sign.querySelector('span').textContent = `${getLetters(this.getSign(ride)).length}/${MOST}`
        step ? showroom.change(step, ...shown) : showroom.showCar(...shown)
    }

    // From the garage to the page or to the room, with the same choice
    back(step = 'map')
    {
        this.step = step
        this.element.classList.add('is-open')
        this.fill()
        this.game.isPanelOpen = this.game.worlds.isCovered = true
    }

    keep()
    {
        const { car, paint, isNight } = this.choice
        Object.assign(this.trail.records.choice, { car, paint, isNight: !!isNight })
    }

    go()
    {
        const { party } = this.game
        // Two fingers, or twice at once: one start
        if(this.step !== 'map' || !this.element.classList.contains('is-open'))
            return
        // The checkpoint of another drive goes with the first one of this: only for who says so twice
        const now = performance.now()
        if(!this.isTogether && this.game.resume.getSaved() && now - (this.sure ?? - Infinity) > 5000)
        {
            this.sure = now
            this.ui.startText.textContent = 'Press again'
            return void (this.ui.note.textContent = 'Your saved checkpoint is replaced by this drive. Press again to start.')
        }
        this.sure = null
        // Somebody new is asked for the Academy first. Friends don't wait for that
        if(this.trail.academy.ask(this.choice, party && this.isTogether))
            return this.hide()
        this.game.turnPhone.play()
        this.keep()
        // First the picture of the trail, then the panel goes: nothing is seen in between
        const isOn = party && this.isTogether ? party.startTrail(this.choice) : this.trail.start(this.choice)
        this.hide()
        if(!isOn)
        {
            this.isLate = true
            this.back()
        }
    }
}
