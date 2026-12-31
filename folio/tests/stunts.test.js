import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'

// The game and the player bring the whole world with them, the tricks need two numbers of it
const Player = { STATE_DEFAULT: 1 }
register('data:text/javascript,' + encodeURIComponent(`export const load = async (url, context, next) => /Game\\/(Game|Player)\\.js$/.test(url)
    ? { format: 'module', shortCircuit: true, source: 'export const Game = {}, Player = { STATE_DEFAULT: 1 }' } : next(url, context)`))
const { Stunts } = await import('../sources/Game/Stunts.js')

// The tricks of the motorcycles, with a game around them that has only what they ask for. "speed" is what the body goes upwards
const getStunts = ({ isTruck, inAir = false }) =>
{
    const body = { up: 0, set: 0, spin: 0, isEnabled: () => true, linvel: () => ({ x: 3, y: body.up, z: 0 }), setLinvel: ({ y }) => { body.up = y; body.set++ }, angvel: () => ({ x: 0, y: 0, z: 0 }), setAngvel: () => { body.spin++ } }
    const vehicle = { isTruck, upsideDown: { active: false }, position: { x: 0, y: inAir ? 9 : 1.05, z: 0 }, upward: { x: 0, y: 1, z: 0 }, wheels: { inContactCount: inAir ? 0 : 4 }, chassis: { physical: { body } } }
    const stunts = Object.create(Stunts.prototype)
    Object.assign(stunts, {
        active: null, flight: null, queued: false, ramps: [], angular: { copy: () => stunts.angular, multiplyScalar: () => stunts.angular, x: 0, y: 0, z: 0 }, events: { trigger() {} },
        element: { classList: { add() {}, remove() {}, toggle() {} } }, name: {}, points: {},
        game: {
            reveal: { step: 2 }, terrain: { getHeight: () => 0 }, physics: { world: { gravity: { y: - 9.81 } } }, physicalVehicle: vehicle, world: { biomes: { groups: [] } }, ticker: { delta: 1 / 60, deltaScaled: 1 / 60 , deltaPhysics: 1 / 60 }, worlds: { current: {} }, view: { chase: {}, roll: { kick() {} } },
            player: { state: Player.STATE_DEFAULT, steering: 0, accelerating: 0, position: { x: 0, z: 0 }, sounds: { suspensions: { play() {} } } }
        }
    })
    return { stunts, vehicle, body }
}

test('Q and the stick of a gamepad never throw a car up', () =>
{
    for(const inAir of [ false, true ])
    {
        const { stunts, body } = getStunts({ isTruck: true, inAir })
        stunts.start()
        assert.deepEqual([ body.set, body.up, stunts.active, stunts.queued ], [ 0, 0, null, false ], inAir ? 'in the air' : 'on the ground')
        stunts.update()
        assert.equal(body.spin, 0, 'nothing turns it')
    }
    const { stunts, body } = getStunts({ isTruck: true, inAir: true })
    stunts.flight = { time: 1, tricks: [] }
    assert.equal(stunts.startFromJump(), false)
    assert.equal(body.set, 0)
})

test('a motorcycle still jumps into its tricks', () =>
{
    const { stunts, body } = getStunts({ isTruck: false })
    stunts.start()
    assert.equal(stunts.active.title, 'Backflip')
    assert.equal(body.set, 1)
    assert.ok(body.up > 7, `${body.up} m/s upwards`)
})

test('a trick that waits does not follow into a car, nor back out of it', () =>
{
    const { stunts, vehicle, body } = getStunts({ isTruck: false })
    stunts.start()
    stunts.active.k = 0.6
    stunts.start()
    assert.equal(stunts.queued, true)
    vehicle.isTruck = true
    vehicle.wheels.inContactCount = 0
    stunts.update()
    assert.deepEqual([ stunts.active, stunts.flight?.tricks.length ?? 0, stunts.queued ], [ null, 0, false ])
    vehicle.isTruck = false
    const { set } = body
    for(let i = 0; i < 120; i++)
        stunts.update()
    assert.deepEqual([ stunts.active, body.set ], [ null, set ])
})
