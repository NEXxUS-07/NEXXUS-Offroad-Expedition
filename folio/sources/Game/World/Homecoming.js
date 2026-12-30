import { Game } from '../Game.js'
import { Player } from '../Player.js'

const PATIENCE = 1.2        // Seconds between a result and the next choice, while its window opens
const HOME = 'headquarters'

/**
 * On the island one rides the motorcycle. A car belongs to a drive on a map, or stands in the garage to be looked at. Whenever there is one
 * without either, however that came about, the way leads home: on the bike, at the start of the headquarters, with nothing of the drive left.
 * Rewards and records are saved before, by the drive itself
 */
export class Homecoming
{
    constructor(trail)
    {
        this.game = Game.getInstance()
        this.trail = trail
        this.isGoing = false
        this.waited = 0
    }

    // A car without a drive and without the garage
    get isOwed()
    {
        return !!this.trail.truck.isOn && !this.trail.run && (this.game.inspection?.phase ?? 'closed') !== 'parked'
    }

    // The bike is back, at once and wherever one is: nothing of the car goes on. See CarKit.js for its sounds, lamps, ropes and views
    change()
    {
        const { trail, game } = this, { player, stick, view: { chase }, physicalVehicle: { chassis: { physical: { body } } } } = game
        this.waited = 0
        if(!trail.truck.isOn)
            return
        trail.truck.set(false)
        trail.kit.setOn(false)
        trail.setTyres()
        trail.gear = 'A'
        trail.damage = 0
        body.setLinvel({ x: 0, y: 0, z: 0 }, true)
        body.setAngvel({ x: 0, y: 0, z: 0 }, true)
        stick.release()
        player.accelerating = player.steering = player.braking = player.boosting = 0
        chase.look.yaw = chase.look.pitch = 0
        chase.carView = 'far'
    }

    // Once, however often it is asked for
    go()
    {
        const { player, worlds } = this.game
        if(this.isGoing || worlds?.isMoving)
            return
        this.isGoing = true
        worlds?.isResult && worlds.hideCard()
        player.state = Player.STATE_LOCKED
        player.respawn(HOME, () => { this.isGoing = false })
    }

    // "isElsewhere": a race, a small world or the plane has the player already
    update(isElsewhere)
    {
        if(!this.isOwed)
            return void (this.waited = 0)
        if(isElsewhere)
            return this.change()
        const { worlds, studio, ticker } = this.game
        if(worlds.isResult || worlds.isMoving || studio.mode || this.isGoing || this.trail.isReplaying)
            return void (this.waited = 0)
        this.waited += ticker.delta
        this.waited > PATIENCE && this.go()
    }
}
