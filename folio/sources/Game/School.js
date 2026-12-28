import { Game } from './Game.js'
import { Inputs } from './Inputs/Inputs.js'
import { Player } from './Player.js'

const PATIENCE = 40        // Seconds in which a step helps more

/**
 * The driving school at the headquarters: gas, steering, brake, and one zone, on the ground where they are needed. What is asked is seen in
 * the ride itself, and the bike or the car stays free all the time. Behind the last step is the garage, with the first drive chosen
 */
export class School
{
    constructor(welcome)
    {
        this.game = Game.getInstance()
        this.welcome = welcome
        this.isOn = false
    }

    get steps()
    {
        const { player, physicalVehicle, inputs, stick } = this.game, isTouch = inputs.mode === Inputs.MODE_TOUCH, isPad = inputs.mode === Inputs.MODE_GAMEPAD
        const say = (keys, touch, pad) => isTouch ? touch : isPad ? pad : keys
        const steer = Math.abs(player.steering) > 0.15 ? Math.sign(player.steering) : 0
        return [
            { title: 'Gas', text: say('Hold W or the arrow up, and roll through the orange gate.', this.game.controls.isSlider ? 'Hold the ride side of the screen, and roll through the orange gate.' : 'Hold the gas, and roll through the orange gate.', 'Hold R2, and roll through the orange gate.'),
                seconds: 0.7, isDoing: () => physicalVehicle.xzSpeed > 1.5 && player.accelerating > 0 },
            { title: 'Steer', text: say('A and D, or the arrows. Left and right around the cones.', 'Slide or press to the left and to the right, around the cones.', 'The left stick, left and right around the cones.'),
                seconds: 0.6, isDoing: () => { this.sides[steer] = true; return steer && physicalVehicle.xzSpeed > 0.8 && this.sides[- 1] && this.sides[1] } },
            { title: 'Brake', text: say('Hold B or Ctrl, or S to roll back. Stand still in the white box.', 'Pull back or hold Back, until you stand in the white box.', 'Hold the square button, until you stand in the white box.'),
                seconds: 0.35, isDoing: () => { this.isFast ||= physicalVehicle.xzSpeed > 2.5; return this.isFast && physicalVehicle.xzSpeed < 0.5 } },
            { title: 'Zones', text: say('White dashes open things. Stop at a picture of the trails board and press Enter.', 'White dashes open things. Stop at a picture of the trails board and tap its label.', 'White dashes open things. Stop at a picture of the trails board and press the cross.'), site: 'trails', seconds: Infinity, isDoing: () => false }
        ]
    }

    start()
    {
        const { player, worlds, world, view } = this.game
        if(this.isOn || world.trail.run || worlds.current || !worlds.canMove || player.state !== Player.STATE_DEFAULT)
            return false
        view.flight.show(null)
        this.isOn = this.isWaiting = true
        player.respawn('school', () => { this.go(0) })
        return true
    }

    go(index)
    {
        if(!this.isOn)
            return
        this.isWaiting = false
        this.index = index
        this.done = this.time = 0
        this.sides = {}
        this.isFast = false
        this.show()
    }

    show()
    {
        const { steps } = this, { title, text } = steps[this.index], isLast = this.index === steps.length - 1
        this.mode = this.game.inputs.mode
        this.welcome.card.show({
            title, text, steps: [ this.index, steps.length ],
            acts: isLast ? [ [ 'First drive', () => { this.end(); this.welcome.drive(this.welcome.first) } ], [ 'Done', () => { this.end() } ] ] : [ [ 'Skip', () => { this.end() } ] ],
            close: () => { this.end() }
        })
    }

    update(delta)
    {
        if(!this.isOn || this.isWaiting)
            return
        const { inputs, isPanelOpen, world, worlds, tour, plane } = this.game
        if(isPanelOpen || world.trail.run || worlds.current || tour.isActive || plane.isActive)
            return this.end()
        // The words follow what is in the hand. The menu lies above it for a while
        if(this.mode !== inputs.mode)
            this.show()
        const step = this.steps[this.index]
        this.time += delta
        if(step.isDoing())
            this.done += delta
        if(this.done < step.seconds && !(this.time > PATIENCE && Number.isFinite(step.seconds)))
            return
        this.done >= step.seconds && this.game.audio.groups.get('coin')?.play()
        this.go(this.index + 1)
    }

    end()
    {
        this.isOn = false
        this.welcome.card.hide()
        // On a phone it stands for the three hints as well
        this.index > 1 && this.game.guide.isActive && this.game.guide.end()
    }
}
