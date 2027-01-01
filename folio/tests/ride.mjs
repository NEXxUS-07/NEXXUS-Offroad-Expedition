import { Gearbox } from '../sources/Game/World/Gearbox.js'
import { KMH } from '../sources/Game/World/Drivetrain.js'
import { CARS, VEHICLES } from '../sources/data/cars.js'
import { UNIT } from '../sources/data/clock.js'

const AIR = 0.00145 * UNIT * UNIT               // As in Physics/CarPhysics.js
// A car in one direction: the real box, engine and shafts, four tyres as one, a hill. In metres and seconds; "speed" at the beginning in the unit of the dial, see data/clock.js
export const ride = (name = 'ridge', gear = 'A', { slope = 0, grip = 0.9, resist = 0.025, speed = 0, rate = 60, hold = false } = {}) =>
{
    const { mass } = CARS[name], vehicle = { forwardSpeed: speed, handbrake: false, wheels: { inContactCount: 4 } }, player = { braking: 0 }
    const trail = { gear, assists: { hold }, feel: { wild: { gear() {} } }, game: { physicalVehicle: vehicle, player } }
    const box = new Gearbox(trail), settings = { ...VEHICLES.truck, ...CARS[name] }, { train } = box, sin = Math.sin(slope * Math.PI / 180), cos = Math.cos(slope * Math.PI / 180)
    const car = { v: speed / UNIT, wheel: speed / UNIT, shaft: speed / UNIT, x: 0, box, trail, train, vehicle, slip: 0, isStuck: false }
    train.turbine = 0
    car.go = (seconds, { foot = 0, brake = 0 } = {}, each = null) =>
    {
        for(let i = 0; i < seconds * rate; i++)
        {
            player.braking = brake
            vehicle.forwardSpeed = car.v * UNIT
            box.raw = foot
            const delta = 1 / rate, steps = Math.ceil(delta * 540), h = delta / steps
            box.update(delta, { gas: trail.gear === 'N' ? 0 : trail.gear === 'R' ? - foot : foot, wheel: car.wheel * UNIT, load: resist + sin * (trail.gear === 'R' ? - 1 : 1), settings, slope: sin, support: 1, isFree: true, mass, share: 0 })
            for(let n = 0; n < steps; n++)
            {
                const inner = mass * 0.2, weight = mass * 9.81, { inertia } = train, force = train.step(h, inertia ? car.shaft : 0)
                if(inertia)
                {
                    car.shaft += force * weight * h / inertia
                    const pass = (car.shaft - car.wheel) / (1 / inertia + 1 / inner) * (1 - Math.exp(- h * 320))
                    car.shaft -= pass / inertia
                    car.wheel += pass / inner
                }
                else
                    car.shaft = car.wheel
                car.v -= sin * 9.81 * h
                car.v /= 1 + AIR * 2.5 / mass * Math.abs(car.v) * h
                const stop = Math.min((brake + resist) * weight * h, Math.abs(car.wheel + car.v * mass / inner) * inner)
                car.wheel -= Math.sign(car.wheel + car.v * 5) * stop / inner
                const push = Math.max(- 1, Math.min(1, (car.wheel - car.v) / (1 / mass + 1 / inner) / (grip * cos * weight * h))) * grip * cos * weight * h
                car.v += push / mass
                car.wheel -= push / inner
                car.x += car.v * h
            }
            box.settle(delta, Math.abs(car.v))
            if(each?.(car) === false)
                return car
        }
        return car
    }
    Object.defineProperty(car, 'kmh', { get: () => car.v * KMH })
    Object.defineProperty(car, 'spin', { get: () => car.wheel * KMH })
    return car
}
