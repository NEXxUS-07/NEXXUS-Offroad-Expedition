import { lerp } from './utilities/maths.js'
import { Vector3 } from 'three/webgpu'
import { cameraPosition, color, float, mix, positionWorld, rangeFogFactor, screenCoordinate, vec2, vec3, viewportUV } from 'three/tsl'
import { uniform } from './utilities/uniform.js'
import { Game } from './Game.js'

export class Fog
{
    constructor()
    {
        this.game = Game.getInstance()
        
        this.colorA = uniform(color('#ff0000'))
        this.colorB = uniform(color('#0000ff'))
        this.radialCenter = uniform(vec2(0, 0))
        this.radialStart = uniform(0)
        this.radialEnd = uniform(1)

        const colorMix = vec2(viewportUV.xy).sub(this.radialCenter).length().smoothstep(this.radialStart, this.radialEnd)
        const plain = mix(this.colorA, this.colorB, colorMix)
        this.game.scene.backgroundNode = plain
        // What stands as high as the eye or above it is darker than the mist on the floor of the valley: hills at night, only in the Dead Zone
        this.hills = uniform(0)
        this.plain = plain
        this.color = plain.mul(positionWorld.y.sub(cameraPosition.y).div(positionWorld.sub(cameraPosition).length().max(1)).smoothstep(- 0.26, - 0.03).mul(this.hills).oneMinus())

        this.near = uniform(this.game.view.optimalArea.nearDistance)
        this.far = uniform(this.game.view.optimalArea.farDistance)
        // In the mist, the lamps of the car bring back what is near in front of them, and nothing far away: see World/Pockets.js
        this.clear = uniform(0)
        this.lampAt = uniform(new Vector3())
        this.lampWay = uniform(new Vector3(1, 0, 0))
        const from = positionWorld.sub(this.lampAt), away = from.length().max(0.01)
        const lit = from.dot(this.lampWay).div(away).smoothstep(0.45, 0.92).mul(away.smoothstep(27, 5)).mul(this.clear)
        this.strength = rangeFogFactor(this.near, this.far).mul(lit.oneMinus())
        // this.strength = float(1)

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 10)

        // Debug
        if(this.game.debug.active)
        {
            const debugPanel = this.game.debug.panel.addFolder({
                title: '☁️ Fog',
                expanded: false,
            })
            debugPanel.addBinding(this.radialCenter, 'value', { value: 'offset', min: 0, max: 1 })
        }
    }

    update()
    {
        // Apply day cycles values
        const amplitude = this.game.view.optimalArea.farDistance - this.game.view.optimalArea.nearDistance
        this.colorA.value.copy(this.game.dayCycles.properties.fogColorA.value)
        this.colorB.value.copy(this.game.dayCycles.properties.fogColorB.value)
        this.near.value = this.game.view.optimalArea.nearDistance + this.game.dayCycles.properties.fogNearRatio.value * amplitude
        this.far.value = this.game.view.optimalArea.nearDistance + this.game.dayCycles.properties.fogFarRatio.value * amplitude

        // Behind the bike, hide where the ground ends
        const { chase, optimalArea } = this.game.view
        if(chase.amount > 0)
        {
            this.near.value = lerp(this.near.value, optimalArea.radius * lerp(0.75, 0.95, chase.drone), chase.amount)
            this.far.value = lerp(this.far.value, optimalArea.radius * lerp(1.75, 1.6, chase.drone), chase.amount)
        }
        // The draw distance that was chosen. The weather and the mist of a place come on top, as for everybody
        const { distance } = this.game.quality.parts
        if(distance)
            this.far.value = this.near.value + (this.far.value - this.near.value) * distance
        this.game.plane?.applyFog(this)
        this.game.climate?.applyFog(this)
        this.game.worlds?.applyFog(this)
        this.game.world?.trail?.hazards?.applyFog(this)
        this.game.world?.trail?.pockets?.applyFog(this)
    }
}