import { Game } from './Game.js'
import { DRIVING, getScreen, isStanding } from '../data/screens.js'

/**
 * The one place that knows what is open: a window, the garage, the way there, a repair, a result, or the road. Whoever opens or closes
 * something calls "update", so the pedals are gone in the same moment and not with the next image. After it everything has to be let go
 * once: gas that was held all the time never starts the car
 */
export class Screens
{
    constructor()
    {
        this.game = Game.getInstance()
        this.name = 'drive'
        this.isWaiting = false
        this.game.ticker.events.on('tick', () => { this.update() }, 2)
    }

    update()
    {
        const { studio, isPanelOpen, inspection, world } = this.game, { classList, dataset } = document.documentElement
        const name = getScreen({ isInspecting: !!inspection && inspection.phase !== 'closed', studio: studio?.mode, isPanelOpen, isArriving: classList.contains('is-arriving'), isMending: classList.contains('is-mending'), isResult: classList.contains('is-result') })
        if(name === this.name)
            return
        const was = this.name
        this.name = dataset.screen = name
        if(isStanding(name))
            this.letGo()
        else if(isStanding(was) && !world?.trail?.run)
        {
            this.letGo()
            this.isWaiting = true
        }
    }

    get isStanding()
    {
        return isStanding(this.name)
    }

    // For Inputs.js. In the garage the filters say what works
    allows(action)
    {
        return this.name !== 'panel' || !DRIVING.has(action.name)
    }

    // Keys, thumbs, sticks, the wheel and what they started
    letGo()
    {
        const { inputs, stick, controls } = this.game
        inputs.keyboard.ignoreHeld()
        stick?.release()
        stick?.setHeld?.(null, false)
        controls?.mouse && Object.assign(controls.mouse, { gas: false, back: false })
        for(const action of inputs.actions.values())
            if(action.active && DRIVING.has(action.name))
            {
                action.active = false
                action.value = 0
                action.activeKeys.clear()
                inputs.events.trigger(action.name, [ action ])
            }
    }

    /**
     * For Player.js, after it has read all controls. True: nothing of it counts
     */
    holds(player)
    {
        const { world, physicalVehicle: vehicle } = this.game
        if(this.isStanding && !world.trail?.run)
        {
            // Stopped like by a foot, not frozen: a window may open while it still rolls
            player.accelerating = player.steering = player.boosting = player.pressed = 0
            player.braking = vehicle.xzSpeed < 8 ? 1 : 0
            return true
        }
        if(this.isWaiting)
        {
            const { r2, l2 } = this.game.inputs.gamepad.buttons ?? {}
            this.isWaiting = !!(player.accelerating || player.steering || player.boosting || r2?.value > 0.05 || l2?.value > 0.05)
            if(this.isWaiting)
                player.accelerating = player.steering = player.boosting = player.pressed = 0
            return this.isWaiting
        }
        return false
    }
}
