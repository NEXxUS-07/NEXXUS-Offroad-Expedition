import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Quaternion, Vector3 } from 'three/webgpu'
import { BODY, getBelt, getSeat, pose, SEATS, SIZES } from '../sources/data/posture.js'

const CARS = Object.keys(SEATS), DEGREE = Math.PI / 180
const calm = { turned: 0, gas: 0, brake: 0, reach: 0, chest: [ 0, 0, 0 ], look: [ 0, 0 ], breath: 0 }
const world = (made, bone) => made.at[bone], far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
// A point that belongs to a bone, in the space of the car. "rest" is where it is when somebody stands
const move = (made, seat, bone, rest) => new Vector3(...rest).sub(new Vector3(...BODY[bone])).multiplyScalar(seat.size).applyQuaternion(new Quaternion(...made.turn[bone])).add(new Vector3(...made.at[bone]))
const each = (body) => CARS.forEach(name => body(getSeat(name), name))
const situations = [ calm, { ...calm, turned: 3.3 }, { ...calm, turned: - 3.3 }, { ...calm, turned: 1.2, gas: 1 }, { ...calm, brake: 1, chest: [ 0, 0, - 0.09 ] }, { ...calm, gas: 1, chest: [ 0.05, 0.018, 0.014 ] }, { ...calm, chest: [ - 0.05, - 0.03, - 0.09 ], look: [ 1, - 0.4 ] }, { ...calm, reach: 1, gas: 0.4 }, { ...calm, reach: 0.5, turned: - 2 } ]

test('nobody gets longer: every bone keeps its length in every car and every situation', () =>
{
    each((seat, name) => situations.forEach((state, n) =>
    {
        const made = pose(seat, state)
        for(const [ bone, { from } ] of Object.entries(SIZES))
            assert.ok(Math.abs(far(world(made, bone), world(made, from)) - far(BODY[bone], BODY[from]) * seat.size) < 1e-6, `${name} ${n} ${bone}`)
        for(const values of [ ...Object.values(made.at), ...Object.values(made.turn) ])
            assert.ok(values.every(Number.isFinite), `${name} ${n}`)
    }))
})

test('both hands lie on the rim, wherever it is turned to, and the right one on the lever while it shifts', () =>
{
    each((seat, name) =>
    {
        for(let turned = - 3.4; turned <= 3.4; turned += 0.1)
        {
            const made = pose(seat, { ...calm, turned })
            for(const side of [ 'r', 'l' ])
                assert.ok(made.miss[`hand_${side}`] < 0.012, `${name} ${side} ${turned.toFixed(1)}: ${made.miss[`hand_${side}`]}`)
        }
        const made = pose(seat, { ...calm, reach: 1 }), [ x, y, z ] = made.grip.r
        assert.ok(far([ x, y, z ], seat.knob) < 0.012, `${name} lever ${far([ x, y, z ], seat.knob)}`)
        assert.ok(made.miss.hand_l < 0.012)
        // Negative control: a seat that stands too far back is found
        const wrong = getSeat(name)
        wrong.hips = [ wrong.hips[0] - 0.25, wrong.hips[1], wrong.hips[2] ]
        assert.ok(pose(wrong, calm).miss.hand_l > 0.05)
    })
})

test('feet on the floor, the right one on the pedal it presses, the left one beside', () =>
{
    each((seat, name) =>
    {
        for(const state of situations)
        {
            const made = pose(seat, state)
            for(const side of [ 'r', 'l' ])
            {
                assert.ok(made.miss[`foot_${side}`] < 0.002, `${name} ${side} ${made.miss[`foot_${side}`]}`)
                // Heel and ball of the boot
                for(const [ bone, rest ] of [ [ `foot_${side}`, [ - 0.08, 0.004, side === 'r' ? 0.115 : - 0.115 ] ], [ `toes_${side}`, [ 0.19, 0.012, side === 'r' ? 0.112 : - 0.112 ] ] ])
                {
                    const at = move(made, seat, bone, rest)
                    assert.ok(at.y > seat.floor - 0.004, `${name} ${bone} ${at.y - seat.floor}`)
                    assert.ok(at.x < seat.wall, `${name} ${bone} in the wall ${at.x - seat.wall}`)
                }
            }
        }
        const gas = pose(seat, { ...calm, gas: 1 }).at.toes_r, brake = pose(seat, { ...calm, brake: 1 }).at.toes_r, both = pose(seat, { ...calm, gas: 1, brake: 1 }).at.toes_r
        assert.ok(gas[2] - brake[2] > 0.09)
        // Both at once: the brake counts
        assert.ok(far(both, brake) < 1e-6)
    })
})

test('there is room: helmet and roof, knees and wheel, elbows and door, legs and seat', () =>
{
    each((seat, name) => situations.forEach((state, n) =>
    {
        const made = pose(seat, state), top = move(made, seat, 'head', [ - 0.02, 1.796, 0 ])
        assert.ok(top.y < seat.roof - 0.004, `${name} ${n} roof ${seat.roof - top.y}`)
        for(const [ side, sign ] of [ [ 'r', 1 ], [ 'l', - 1 ] ])
        {
            const elbow = made.at[`lowerArm_${side}`], knee = made.at[`lowerLeg_${side}`]
            // The driver sits on the left: the door is on the far side of the left elbow and of the left knee
            assert.ok(elbow[2] - 0.05 * seat.size > - seat.door, `${name} ${n} elbow ${side} ${elbow[2] + seat.door}`)
            assert.ok(knee[2] - 0.065 * seat.size > - seat.door + 0.0, `${name} ${n} knee ${side} ${knee[2] + seat.door}`)
            // The rim is a circle, the knee a ball
            const [ cx, cy, cz ] = seat.wheel, axis = seat.axis, to = [ knee[0] - cx, knee[1] - cy, knee[2] - cz ], out = to[0] * axis[0] + to[1] * axis[1] + to[2] * axis[2]
            const flat = Math.hypot(to[0] - axis[0] * out, to[1] - axis[1] * out, to[2] - axis[2] * out), gap = Math.hypot(flat - seat.rim, out) - 0.075 * seat.size
            assert.ok(gap > 0.004 || flat > seat.rim, `${name} ${n} knee ${side} and wheel ${gap}`)
            assert.ok(knee[1] > made.at.hips[1] - 0.05 && sign)
        }
    }))
})

test('eyes where the camera of the driver is, and they keep looking level when the body moves', () =>
{
    each((seat, name) =>
    {
        const eye = move(pose(seat, calm), seat, 'head', [ 0.1, 1.659, 0 ])
        assert.ok(eye.distanceTo(new Vector3(...seat.eye)) < 0.06, `${name} ${eye.distanceTo(new Vector3(...seat.eye))}`)
        const ahead = (state) => new Vector3(1, 0, 0).applyQuaternion(new Quaternion(...pose(seat, state).turn.head))
        assert.ok(ahead(calm).distanceTo(ahead({ ...calm, chest: [ 0, 0, - 0.09 ] })) < 0.12)
        assert.ok(ahead({ ...calm, look: [ 0.8, 0 ] }).z < - 0.5)
    })
})

test('nothing jumps: a little more of anything moves the body a little', () =>
{
    each((seat, name) =>
    {
        const turn = (turned) => pose(seat, { ...calm, turned }), step = 0.02
        let last = turn(- 3.4)
        for(let turned = - 3.4 + step; turned < 3.4; turned += step)
        {
            const made = turn(turned)
            for(const bone of [ 'lowerArm_r', 'lowerArm_l', 'hand_r', 'hand_l' ])
                assert.ok(far(made.at[bone], last.at[bone]) < 0.03, `${name} ${bone} ${turned.toFixed(2)} ${far(made.at[bone], last.at[bone])}`)
            last = made
        }
    })
})

test('the belt: over the shoulder, across the chest, low over the lap, never in the neck or in the body', () =>
{
    each((seat, name) => situations.forEach((state, n) =>
    {
        const made = pose(seat, state), { shoulder, lap, buckle } = getBelt(seat, made)
        const neck = made.at.neck
        for(const [ x, y, z ] of shoulder)
            assert.ok(Math.hypot(x - neck[0], z - neck[2]) > 0.075 * seat.size || y < neck[1] - 0.06, `${name} ${n} neck`)
        // From the pillar beside the driver to the buckle at the inner side
        assert.ok(shoulder[0][2] < seat.hips[2] - 0.15 && far(shoulder.at(- 1), buckle) < 0.03 && far(lap.at(- 1), buckle) < 0.03)
        for(const [ x, y, z ] of lap.slice(2, - 2))
            assert.ok(y > made.at.hips[1] - 0.02 && Number.isFinite(x + z))
        // It lies on the chest, not behind it
        const middle = shoulder[Math.floor(shoulder.length / 2)], chest = made.at.chest
        assert.ok(middle[0] > chest[0] + 0.07, `${name} ${n} chest`)
    }))
})

test('the seats are those of the files', () =>
{
    const read = (name) => { const file = readFileSync(new URL(`../../world/vehicle/interior/${name}.glb`, import.meta.url)), long = file.readUInt32LE(12); return JSON.parse(file.subarray(20, 20 + long).toString()) }
    each((seat, name) =>
    {
        const { nodes } = read(name), root = nodes.find(node => node.name === 'interior_root'), q = new Quaternion(...root.rotation), from = new Vector3(...root.translation)
        const at = (node) => new Vector3(...nodes.find(({ name }) => name === node).translation).applyQuaternion(q).add(from)
        assert.ok(at('steering_wheel').distanceTo(new Vector3(...seat.wheel)) < 0.002, name)
        assert.ok(at('driver_eye').distanceTo(new Vector3(...seat.eye)) < 0.002, name)
        assert.ok(at('accelerator_pedal').distanceTo(new Vector3(...seat.gas)) < 0.002 && at('brake_pedal').distanceTo(new Vector3(...seat.brake)) < 0.002, name)
        const { rim, wide } = root.extras.shell
        assert.ok(Math.abs(rim[0] - seat.rim) < 0.001 && Math.abs(wide - seat.door) < 0.002 && DEGREE)
        const { at: top } = root.extras.controls.find(({ act }) => act === 'gear'), knob = new Vector3(...top).applyQuaternion(q).add(from)
        assert.ok(knob.distanceTo(new Vector3(...seat.knob)) < 0.02, `${name} knob ${knob.toArray()} ${seat.knob}`)
    })
})
