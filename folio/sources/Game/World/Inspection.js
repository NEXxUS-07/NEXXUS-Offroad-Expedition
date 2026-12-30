import { Game } from '../Game.js'
import { Player } from '../Player.js'
import { BAYS, SITES, toWorld } from '../../data/headquarters.js'
import { clamp } from '../utilities/maths.js'
import { Hood } from './Hood.js'

const PARTS = [ 'horn', 'radio', 'station' ]                // What can be used in the cabin
const EYE = 0.3             // Metres the camera keeps from a wall
const TURN = 2.1, NOD = [ - 0.45, 0.4 ]                     // As far as a driver on the seat looks around
const WIDTH = 5                                             // Metres to a friend's car, or the next bay is taken
const FAR = 45                                              // Metres from the garage: from further away the car would have to jump there
const STANDS = 1.1                                          // Metres of the middle of the bike above the ground, on its wheels
const SEATS = { seat: 'interior', under: 'underbody' }

/**
 * The garage of the headquarters: the chosen car stands in front of it and nothing moves it, while one walks around it, sits in it, looks
 * below it, and tries its horn and its radio. The camera is that of Studio.js, the seat and the axles are those of Chase.js.
 * "phase" is the only state: 'closed', 'entering' while the files come, 'parked'. The car is held from the first moment of 'entering'
 */
export class Inspection
{
    constructor()
    {
        this.game = Game.getInstance()
        this.phase = 'closed'
        this.seat = null            // 'interior', 'underbody', or outside
        this.turn = 0
        this.room = 1
        this.element = this.game.domElement.querySelector('.js-inspection')
        this.buttons = Object.fromEntries([ ...this.element.querySelectorAll('[data-inspect]') ].map(button => [ button.dataset.inspect, button ]))
        this.hood = new Hood(this)
        this.setInputs()
        // After the car, its kit and the cabin of this image
        this.game.ticker.events.on('tick', () => { this.isOn && this.update() }, 14)
    }

    get isOn()
    {
        return this.phase === 'parked'
    }

    get isLoading()
    {
        return this.phase === 'entering'
    }

    get kit()
    {
        return this.game.world.trail.kit
    }

    setInputs()
    {
        const { inputs, radio } = this.game, { buttons } = this
        const press = {
            radio: () => { radio?.live.toggle() },
            station: () => { radio?.live.next() },
            seat: () => { this.look('interior') },
            under: () => { this.look('underbody') }
        }
        inputs.addActions([
            { name: 'inspectHorn', categories: [ 'inspect' ], keys: [ 'Keyboard.KeyH', 'Gamepad.l3' ] },
            { name: 'inspectRadio', categories: [ 'inspect' ], keys: [ 'Keyboard.KeyN', 'Gamepad.square' ] },
            { name: 'inspectStation', categories: [ 'inspect' ], keys: [ 'Keyboard.KeyB', 'Gamepad.r1' ] },
            { name: 'inspectSeat', categories: [ 'inspect' ], keys: [ 'Keyboard.KeyC', 'Gamepad.triangle' ] },
            { name: 'inspectUnder', categories: [ 'inspect' ], keys: [ 'Keyboard.KeyU', 'Gamepad.l1' ] }
        ])
        inputs.events.on('inspectHorn', ({ active }) => { this.honk(active) })
        for(const [ action, name ] of [ [ 'inspectRadio', 'radio' ], [ 'inspectStation', 'station' ], [ 'inspectSeat', 'seat' ], [ 'inspectUnder', 'under' ] ])
            inputs.events.on(action, ({ active }) => { active && this.isOn && press[name]() })
        // Back before the car is there. One image later, or the same key would open the menu
        inputs.events.on('studioClose', ({ active }) => { active && this.isLoading && this.game.ticker.wait(1, () => { this.cancel() }) })

        for(const [ name, button ] of Object.entries(buttons))
            // Those of the bonnet belong to Hood.js
            if(press[name])
                button.addEventListener('click', () => { button.blur(); this.isOn && press[name]() })
        buttons.horn.addEventListener('pointerdown', (event) => { buttons.horn.setPointerCapture?.(event.pointerId); this.honk(true) })
        for(const type of [ 'pointerup', 'pointercancel', 'lostpointercapture', 'blur' ])
            buttons.horn.addEventListener(type, () => { this.honk(false) })
        // Enter and space on the button, as long as they are held
        buttons.horn.addEventListener('keydown', (event) => { if([ 'Enter', 'Space' ].includes(event.code)) { event.preventDefault(); event.repeat || this.honk(true) } })
        buttons.horn.addEventListener('keyup', () => { this.honk(false) })
        addEventListener('blur', () => { this.honk(false) })
    }

    honk(isHeld)
    {
        if(!this.isOn || !!isHeld === !!this.isHonking)
            return
        this.isHonking = !!isHeld
        this.buttons.horn.classList.toggle('is-active', this.isHonking)
        this.kit.honk(this.isHonking)
    }

    // Why not, in words for the player, or true
    canOpen()
    {
        const { world: { trail }, worlds, party, studio, isPanelOpen, plane, reveal, physicalVehicle: vehicle, player } = this.game
        if(reveal.step !== 2 || this.phase !== 'closed' || trail.run || studio.mode || isPanelOpen || !worlds.canMove || worlds.current || party?.race || party?.watch.isOn || plane.isActive)
            return false
        if(Math.hypot(player.position.x - SITES.garage.x, player.position.z - SITES.garage.z) > FAR)
            return 'Drive to the garage first'
        if(this.kit.rope.partner)
            return 'Take the tow rope off first'
        if(trail.winch.isOn || trail.other.isOn)
            return 'Take the winch off first'
        return vehicle.xzSpeed > 3 ? 'Stop the car first' : true
    }

    // The files of a car, and whether they came
    async load(car)
    {
        try
        {
            const { loadCars } = await import('./Cars.js')
            await loadCars(car)
            return true
        }
        catch(error) { this.game.core.errors.add('car in the garage', error); return false }
    }

    async open()
    {
        const answer = this.canOpen()
        if(answer !== true)
        {
            answer && this.tell(answer)
            return false
        }
        // Before anything is waited for: no pedal, no wheel, no jump, and nothing rolls
        this.hold()
        const turn = this.turn, { trail } = this.game.world, { car } = trail.records.choice, isLoaded = await this.load(car)
        // Closed again meanwhile, or somebody else has the car
        if(turn !== this.turn)
            return false
        const { worlds, party } = this.game
        if(!isLoaded || trail.run || worlds.current || party?.race)
        {
            this.cancel()
            isLoaded || this.tell('The car could not be loaded. Try again')
            return false
        }
        const { view: { chase }, studio, inputs } = this.game, { kit } = this
        this.giveFilters()
        this.phase = 'parked'
        this.room = 1
        this.bay = this.getBay()
        this.put(car)
        Object.assign(this.before, { damage: trail.damage, fuel: trail.fuel })
        // From outside first
        chase.leaveCar()
        chase.carView = 'far'
        this.game.screens.update()
        studio.open('inspect')
        inputs.filters.add('inspect')
        kit.fit()
        return true
    }

    tell(words)
    {
        this.game.notifications.show(`<div class="top"><div class="title">${words}</div></div>`, '', 2.5, null, 'garage')
    }

    // Who comes in while the bike still falls onto its wheels, as after each start, gets it back on the ground and not in the air
    getLanded(x, y, z)
    {
        const { RAPIER, physics, terrain, physicalVehicle: vehicle } = this.game, { body } = vehicle.chassis.physical, flags = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS | RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC
        if(vehicle.isTruck)
            return y
        const hit = physics.world.castRay(new RAPIER.Ray({ x, y, z }, { x: 0, y: - 1, z: 0 }), 10, true, flags, undefined, undefined, body)
        // How many wheels touch is only known after the next step. On its springs it never goes that fast, and on a slope it stands a little higher
        const above = y - Math.max(terrain.getHeight(x, z), hit ? y - hit.timeOfImpact : - Infinity) - STANDS
        return above > 0.2 || above > 0 && Math.abs(body.linvel().y) > 0.25 ? y - above : y
    }

    // From the first moment on: the body has no way to move, whatever pushes or was held
    hold()
    {
        const { RAPIER, player, inputs, world: { trail }, view: { chase }, physicalVehicle: { chassis: { physical: { body } } } } = this.game
        this.turn++
        const { x, y, z } = body.translation(), { forward } = this.game.physicalVehicle
        this.before = { view: chase.carView, ride: chase.choice.ride, player: player.state, place: { x, y: this.getLanded(x, y, z), z, rotation: Math.atan2(- forward.z, forward.x) } }
        this.phase = 'entering'
        this.game.screens.update()
        player.state = Player.STATE_LOCKED
        body.setLinvel({ x: 0, y: 0, z: 0 }, true)
        body.setAngvel({ x: 0, y: 0, z: 0 }, true)
        body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true)
        this.filters = [ ...inputs.filters ]
        inputs.filters.clear()
        inputs.filters.add('studio')
        trail.box?.take?.(false)
    }

    giveFilters()
    {
        const { filters } = this.game.inputs
        filters.clear()
        for(const filter of this.filters)
            filters.add(filter)
    }

    // Back before it began: everything as it was, where it was
    cancel()
    {
        if(this.phase !== 'entering')
            return
        const { RAPIER, player, world: { trail }, physicalVehicle: { chassis: { physical: { body } } } } = this.game
        this.turn++
        this.phase = 'closed'
        this.giveFilters()
        body.setBodyType(RAPIER.RigidBodyType.Dynamic, true)
        if(player.state === Player.STATE_LOCKED && !trail.run)
            player.state = this.before.player
        this.game.screens.update()
    }

    // In front of the garage, or beside it where the car of a friend stands
    getBay()
    {
        const riders = [ ...this.game.party?.riders?.values?.() ?? [] ].map(({ position }) => position).filter(Boolean)
        return BAYS.find(([ a, b ]) =>
        {
            const [ x, z ] = toWorld(SITES.garage, a, b)
            return riders.every(position => Math.hypot(position.x - x, position.z - z) > WIDTH)
        }) ?? BAYS[0]
    }

    // The car on its wheels, where they carry it. From here on the physics may push as it likes: this body has no way to move
    put(car)
    {
        const { RAPIER, physicalVehicle: vehicle, physics, player, world: { trail } } = this.game, { body } = vehicle.chassis.physical, { kit } = this
        const [ x, z ] = toWorld(SITES.garage, ...this.bay), { paint } = trail.records.choice
        trail.truck.setLook(car, paint)
        trail.truck.set(true)
        body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true)
        const hit = physics.world.castRay(new RAPIER.Ray({ x, y: 4, z }, { x: 0, y: - 1, z: 0 }), 12, true, RAPIER.QueryFilterFlags.ONLY_FIXED | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS)
        // Its engine rests: a running one shakes the body
        kit.isOn || kit.setOn(true)
        kit.starting = 0
        kit.stall()
        kit.lights = 0
        kit.isChosen = true
        trail.gear = 'N'
        player.steering = 0
        const floor = hit ? 4 - hit.timeOfImpact : 0
        vehicle.moveTo(this.place = { x, y: floor + vehicle.wheels.settings.radius + vehicle.car.getStand(), z, clone() { return { x, y: this.y, z } } }, SITES.garage.turn - Math.PI / 2)
    }

    // In, below, or out again with the same button. The car stands as it stood
    look(seat)
    {
        const { view: { chase }, studio } = this.game
        if(this.hood.isOn)
            return
        this.hood.isShut || this.hood.cancel()
        this.seat = this.seat === seat ? null : seat
        chase.look.yaw = chase.look.pitch = 0
        chase.carView = this.seat ?? 'far'
        if(this.seat)
            chase.hasLeft = chase.choice.ride = true
        this.game.audio.groups.get('click')?.play()
        studio.ease()
        this.element.parentElement.classList.toggle('is-inside', !!this.seat)
        this.element.parentElement.classList.toggle('is-below', this.seat === 'underbody')
    }

    // What the hand finds in the cabin: no lever, no pedal, no key, no winch
    allows(act)
    {
        return this.phase === 'closed' || PARTS.includes(act)
    }

    // Free way for the camera: the walls, the roof and the posts, but never the car itself
    getRoom(target, offset, radius)
    {
        const { RAPIER, physics, physicalVehicle, ticker } = this.game, { QueryFilterFlags: flags } = RAPIER
        // A small ball, not a line: that one slips past the edge of a slanted roof
        this.eye ??= new RAPIER.Ball(EYE)
        const way = { x: offset.x / radius, y: offset.y / radius, z: offset.z / radius }
        const hit = physics.world.castShape({ x: target.x, y: target.y, z: target.z }, { x: 0, y: 0, z: 0, w: 1 }, way, this.eye, 0, radius, false, flags.EXCLUDE_DYNAMIC | flags.EXCLUDE_SENSORS, undefined, undefined, physicalVehicle.chassis.physical.body)
        const room = hit ? clamp((hit.time_of_impact - 0.05) / radius, 2 / radius, 1) : 1
        // In at once, never through a wall, and out softly
        return this.room = room < this.room ? room : this.room + (room - this.room) * Math.min(1, ticker.delta * 3)
    }

    update()
    {
        const { physicalVehicle: vehicle, player, world: { trail }, worlds, view: { chase }, party, radio } = this.game, { kit, buttons } = this
        const { x, z } = vehicle.chassis.physical.body.translation()
        // A game, a trail or another place took over: it has the car, as it is
        if(trail.run || worlds.current || !trail.truck.isOn || party?.race || Math.hypot(x - this.place.x, z - this.place.z) > 0.5)
            return this.leave(true)
        player.state = Player.STATE_LOCKED
        this.hood.update(this.game.ticker.delta)
        kit.isParked = true
        trail.damage = this.before.damage
        trail.fuel = this.before.fuel
        if(this.seat === 'interior')
        {
            chase.look.yaw = clamp(chase.look.yaw, - TURN, TURN)
            chase.look.pitch = clamp(chase.look.pitch, ...NOD)
        }
        const isPlaying = !!radio?.live.isOn, state = [ isPlaying, this.seat ].join()
        if(state === this.state)
            return
        this.state = state
        for(const [ name, isOn ] of [ [ 'radio', isPlaying ], ...Object.entries(SEATS).map(([ name, seat ]) => [ name, this.seat === seat ]) ])
        {
            buttons[name].classList.toggle('is-active', isOn)
            buttons[name].setAttribute('aria-pressed', isOn)
        }
    }

    /**
     * Out: everything that was held is let go first, then the car stands on its own wheels again with the parking brake on.
     * "isTaken": somebody else has already put it where it belongs
     */
    leave(isTaken = false)
    {
        if(this.phase === 'entering')
            return this.cancel()
        if(!this.isOn)
            return
        const { RAPIER, physicalVehicle: vehicle, player, view: { chase }, studio, stick, inputs, world: { trail } } = this.game, { kit } = this, { body } = vehicle.chassis.physical
        this.honk(false)
        this.turn++
        // Down at once: the bonnet of a car that drives is always closed
        this.hood.leave()
        this.phase = 'closed'
        this.seat = null
        this.element.parentElement.classList.remove('is-inside', 'is-below')
        chase.look.yaw = chase.look.pitch = 0
        chase.carView = this.before.view === 'interior' || this.before.view === 'underbody' ? 'far' : this.before.view
        chase.choice.ride = this.before.ride
        studio.mode === 'inspect' && studio.close()
        inputs.filters.delete('inspect')
        this.game.screens.update()
        body.setBodyType(RAPIER.RigidBodyType.Dynamic, true)
        this.state = null
        kit.isChosen = false
        if(isTaken)
            return void (player.state === Player.STATE_LOCKED && !trail.run && (player.state = Player.STATE_DEFAULT))
        body.setLinvel({ x: 0, y: 0, z: 0 }, true)
        body.setAngvel({ x: 0, y: 0, z: 0 }, true)
        if(trail.truck.isOn)
        {
            // It was only looked at: back on the bike, where one came from
            const { x, y, z, rotation } = this.before.place
            kit.stall()
            trail.box.take(false)
            trail.home.change()
            vehicle.moveTo({ x, y, z, clone() { return { x, y, z } } }, rotation)
        }
        stick.release()
        player.state = Player.STATE_DEFAULT
    }
}
