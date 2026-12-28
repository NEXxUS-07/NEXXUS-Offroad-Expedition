import { Game } from '../Game.js'
import { Player } from '../Player.js'
import { CARS } from '../../data/cars.js'
import { BAYS, SITES, toWorld } from '../../data/headquarters.js'
import { clamp } from '../utilities/maths.js'

const ACTIONS = [ 'engine', 'lights', 'honk', 'map' ]       // Keys that work in here, besides C and Escape
const PARTS = [ 'start', 'lights', 'horn', 'wipers', 'radio', 'station' ]       // What can be used in the cabin
const EYE = 0.3             // Metres the camera keeps from a wall
const TURN = 2.1, NOD = [ - 0.45, 0.4 ]                     // As far as a driver on the seat looks around
const WIDTH = 5                                             // Metres to a friend's car, or the next bay is taken

/**
 * The garage of the headquarters: the chosen car stands in front of it and nothing moves it, while one walks around it, sits in it,
 * starts it and tries its lamps and its horn. The camera is that of Studio.js, the seat that of Chase.js, the switches those of CarKit.js
 */
export class Inspection
{
    constructor()
    {
        this.game = Game.getInstance()
        this.isOn = this.isInside = this.isLoading = false
        this.room = 1
        this.element = this.game.domElement.querySelector('.js-inspection')
        this.list = this.element.querySelector('.cars')
        this.buttons = Object.fromEntries([ ...this.element.querySelectorAll('[data-inspect]') ].map(button => [ button.dataset.inspect, button ]))
        this.setInputs()
        // After the car, its kit and the cabin of this image
        this.game.ticker.events.on('tick', () => { this.isOn && this.update() }, 14)
    }

    get kit()
    {
        return this.game.world.trail.kit
    }

    setInputs()
    {
        const { inputs, modals, turnPhone } = this.game
        for(const name of ACTIONS)
            inputs.actions.get(name)?.categories.push('inspect')
        inputs.addActions([ { name: 'inspectSeat', categories: [ 'inspect' ], keys: [ 'Keyboard.KeyC', 'Gamepad.triangle' ] } ])
        inputs.events.on('inspectSeat', ({ active }) => { active && this.isOn && this.sit(!this.isInside) })

        const press = {
            engine: () => { this.kit.turnKey() },
            lights: () => { this.kit.changeLights(this.kit.lights ? 0 : 2) },
            seat: () => { this.sit(!this.isInside) },
            cars: () => { this.toggleList(!this.isListed) },
            map: () => { this.toggleList(false); modals.open('map') },
            screen: () => { turnPhone.fill() }
        }
        for(const [ name, button ] of Object.entries(this.buttons))
        {
            if(name !== 'horn')
            {
                button.addEventListener('click', () => { button.blur(); press[name]() })
                continue
            }
            button.addEventListener('pointerdown', (event) => { button.setPointerCapture?.(event.pointerId); this.kit.honk(true) })
            for(const type of [ 'pointerup', 'pointercancel', 'lostpointercapture' ])
                button.addEventListener(type, () => { this.isOn && this.kit.honk(false) })
        }
        for(const [ name, { title } ] of Object.entries(CARS))
            this.addChoice(name, title, () => { this.change(name) })
        this.addChoice('bike', 'Bike and colours', () => { this.toBike() })
    }

    addChoice(name, title, act)
    {
        const button = document.createElement('button')
        button.textContent = title
        button.dataset.car = name
        button.addEventListener('click', () => { button.blur(); this.toggleList(false); act() })
        this.list.append(button)
    }

    toggleList(isListed)
    {
        this.isListed = isListed
        this.list.hidden = !isListed
        this.buttons.cars.setAttribute('aria-expanded', isListed)
        for(const button of this.list.children)
            button.classList.toggle('is-active', button.dataset.car === this.game.world.trail.records.choice.car)
    }

    get canOpen()
    {
        const { world: { trail }, worlds, party, studio, isPanelOpen, plane, reveal } = this.game
        return reveal.step === 2 && !trail.run && !studio.mode && !isPanelOpen && worlds.canMove && !worlds.current && !party?.race && !party?.watch.isOn && !plane.isActive
    }

    // The files of a car, and whether they came
    async load(car)
    {
        const { loadCars } = await import('./Cars.js')
        this.isLoading = true
        this.element.classList.add('is-loading')
        try { await loadCars(car); return true }
        catch(error) { this.game.core.errors.add('car in the garage', error); return false }
        finally { this.isLoading = false; this.element.classList.remove('is-loading') }
    }

    async open()
    {
        if(this.isOn || this.isLoading || !this.canOpen)
            return false
        const { trail } = this.game.world, { car } = trail.records.choice
        if(!await this.load(car) || this.isOn || !this.canOpen)
            return false
        const { player, view: { chase }, studio, inputs } = this.game, { kit } = this
        // Before anything else: no pedal, no wheel, no jump
        player.state = Player.STATE_LOCKED
        kit.rope.release()
        trail.release(true)
        this.before = { view: chase.carView, damage: trail.damage, fuel: trail.fuel }
        this.isOn = true
        this.room = 1
        this.bay = this.getBay()
        this.put(car)
        // From outside first
        chase.leaveCar()
        this.isInside = false
        this.toggleList(false)
        studio.open('inspect')
        inputs.filters.add('inspect')
        return true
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
        const { RAPIER, physicalVehicle: vehicle, physics, world: { trail } } = this.game, { body } = vehicle.chassis.physical
        const [ x, z ] = toWorld(SITES.garage, ...this.bay), { paint } = trail.records.choice
        trail.truck.setLook(car, paint)
        trail.truck.set(true)
        body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true)
        const hit = physics.world.castRay(new RAPIER.Ray({ x, y: 4, z }, { x: 0, y: - 1, z: 0 }), 12, true, RAPIER.QueryFilterFlags.ONLY_FIXED | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS)
        this.kit.isOn && this.kit.fit()
        const floor = hit ? 4 - hit.timeOfImpact : 0
        vehicle.moveTo(this.place = { x, y: floor + vehicle.wheels.settings.radius + vehicle.car.getStand(), z, clone() { return { x, y: this.y, z } } }, SITES.garage.turn - Math.PI / 2)
    }

    async change(car)
    {
        const { trail } = this.game.world
        if(!this.isOn || this.isLoading || car === trail.records.choice.car || !await this.load(car) || !this.isOn)
            return
        const { paint } = CARS[car]
        Object.assign(trail.records.choice, { car, paint: paint ?? trail.records.choice.paint })
        trail.save()
        this.kit.honk(false)
        this.put(car)
        // Another key: it is turned again, if the last engine ran
        this.kit.isRunning && this.kit.ignite()
        this.toggleList(false)
    }

    sit(isInside)
    {
        const { view: { chase }, studio } = this.game
        if(this.isInside === isInside)
            return
        this.isInside = isInside
        this.toggleList(false)
        chase.visit('interior')
        studio.ease()
        this.element.parentElement.classList.toggle('is-inside', isInside)
    }

    // What the hand finds in the cabin: no lever, no pedal, no winch
    allows(act)
    {
        return !this.isOn || PARTS.includes(act)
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
        const { physicalVehicle: vehicle, world: { trail }, worlds, inputs, modals, turnPhone, view: { chase }, party } = this.game, { kit, buttons } = this
        const { x, z } = vehicle.chassis.physical.body.translation()
        // A game, a trail or another place took over: it has the car, as it is
        if(trail.run || worlds.current || !trail.truck.isOn || party?.race || Math.hypot(x - this.place.x, z - this.place.z) > 0.5)
            return this.leave(true)
        kit.isParked = true
        trail.damage = this.before.damage
        trail.fuel = this.before.fuel
        // The map gave the keys to the driving again
        if(!modals.current && inputs.filters.has('wandering'))
        {
            inputs.filters.clear()
            inputs.filters.add('studio')
            inputs.filters.add('inspect')
        }
        if(this.isInside)
        {
            chase.look.yaw = clamp(chase.look.yaw, - TURN, TURN)
            chase.look.pitch = clamp(chase.look.pitch, ...NOD)
        }
        const canFill = turnPhone.canFill && !turnPhone.isFull, state = [ kit.isRunning, kit.starting > 0, kit.lights > 0, this.isInside, canFill ].join()
        if(state === this.state)
            return
        this.state = state
        for(const [ name, isOn ] of [ [ 'engine', kit.isRunning ], [ 'lights', kit.lights > 0 ], [ 'seat', this.isInside ] ])
        {
            buttons[name].classList.toggle('is-active', isOn)
            buttons[name].setAttribute('aria-pressed', isOn)
        }
        buttons.screen.hidden = !canFill
    }

    toBike()
    {
        const { trail } = this.game.world, { menu } = this.game
        this.leave()
        trail.choice.toBike()
        menu.open('garage')
    }

    /**
     * Out: everything that was held is let go first, then the car stands on its own wheels again with the parking brake on.
     * "isTaken": somebody else has already put it where it belongs
     */
    leave(isTaken = false)
    {
        if(!this.isOn)
            return
        const { RAPIER, physicalVehicle: vehicle, player, view: { chase }, studio, stick, inputs, world: { trail } } = this.game, { kit } = this, { body } = vehicle.chassis.physical
        this.isOn = false
        this.toggleList(false)
        kit.honk(false)
        this.isInside && chase.visit('interior')
        this.isInside = false
        this.element.parentElement.classList.remove('is-inside')
        chase.look.yaw = chase.look.pitch = 0
        chase.carView = this.before.view
        studio.mode === 'inspect' && studio.close()
        inputs.filters.delete('inspect')
        this.letGo()
        body.setBodyType(RAPIER.RigidBodyType.Dynamic, true)
        this.state = null
        if(isTaken)
            return void (player.state === Player.STATE_LOCKED && !trail.run && (player.state = Player.STATE_DEFAULT))
        body.setLinvel({ x: 0, y: 0, z: 0 }, true)
        body.setAngvel({ x: 0, y: 0, z: 0 }, true)
        if(trail.truck.isOn)
        {
            kit.isParked = true
            trail.box.take(false)
            trail.choice.free()
            trail.choice.ask(false)
        }
        stick.release()
        player.state = Player.STATE_DEFAULT
    }

    letGo()
    {
        const { inputs, stick } = this.game
        inputs.keyboard.ignoreHeld()
        stick.release()
        stick.setHeld(null, false)
        for(const action of inputs.actions.values())
            if(action.active)
            {
                action.active = false
                action.value = 0
                action.activeKeys.clear()
                inputs.events.trigger(action.name, [ action ])
            }
    }
}
