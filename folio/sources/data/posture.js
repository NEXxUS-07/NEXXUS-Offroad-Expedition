import { Matrix4, Quaternion, Vector3 } from 'three/webgpu'

// Somebody in the seat of a car: where every bone is, from the wheel, the pedals and the lever of that car. Without the page, so that it can
// be tested alone. Space of the car before its 1.3 of the game: forward + x, up + y, right + z, metres, y as in the files

export const SIZE = 1.12 / 1.3          // As large as the same person beside the car, see Repair.js
const DEGREE = Math.PI / 180

// As the person stands, from scripts/mechanic.py: name, the bone it hangs on, where it is
const S = [ - 0.005, 1.425, 0.19 ], HALF = Math.SQRT1_2, SKELETON = [
    [ 'hips', null, 0, 0.955, 0 ], [ 'spine', 'hips', - 0.015, 1.03, 0 ], [ 'chest', 'spine', - 0.02, 1.2, 0 ], [ 'neck', 'chest', - 0.012, 1.465, 0 ], [ 'head', 'neck', - 0.005, 1.545, 0 ],
    ...[ [ 'r', 1 ], [ 'l', - 1 ] ].flatMap(([ side, k ]) =>
    {
        const along = (from, by) => [ from[0], from[1] - by * HALF, (from[2] + by * HALF) * k ], elbow = along(S, 0.295), wrist = along(S, 0.56)
        const line = [ - 0.02, - 0.84, 0.02 ], long = Math.hypot(...line), knee = [ 0, 0.935, 0.095 ].map((value, i) => value + line[i] / long * 0.425)
        const hand = (by, forward, palm) => [ wrist[0] + forward, wrist[1] - by * HALF - palm * HALF, wrist[2] + (by - palm) * HALF * k ]
        knee[2] *= k
        return [ [ 'shoulder', 'chest', 0, 1.43, 0.045 * k ], [ 'shoulderFold', 'shoulder', S[0], S[1], S[2] * k ], [ 'upperArm', 'shoulder', S[0], S[1], S[2] * k ], [ 'elbow', 'upperArm', ...elbow ], [ 'lowerArm', 'upperArm', ...elbow ], [ 'hand', 'lowerArm', ...wrist ],
            [ 'fingers', 'hand', ...hand(0.092, 0, 0.002) ], [ 'fingertips', 'fingers', ...hand(0.13, 0.002, 0.006) ], [ 'thumb', 'hand', ...hand(0.03, 0.034, 0.008) ],
            [ 'hipFold', 'hips', 0, 0.935, 0.095 * k ], [ 'upperLeg', 'hips', 0, 0.935, 0.095 * k ], [ 'knee', 'upperLeg', ...knee ], [ 'lowerLeg', 'upperLeg', ...knee ], [ 'foot', 'lowerLeg', - 0.02, 0.095, 0.115 * k ], [ 'toes', 'foot', 0.112, 0.03, 0.118 * k ],
            [ 'eye', 'head', 0.08, 1.659, 0.031 * k ], [ 'lid', 'head', 0.08, 1.659, 0.031 * k ] ].map(([ name, from, ...at ]) => [ `${name}_${side}`, [ 'chest', 'hips', 'head' ].includes(from) ? from : `${from}_${side}`, ...at ])
    })
]
export const BODY = Object.fromEntries(SKELETON.map(([ name, , ...at ]) => [ name, at ]))
export const SIZES = Object.fromEntries(SKELETON.slice(1).map(([ name, from ]) => [ name, { from } ]))
export const BONES = SKELETON.map(([ name ]) => name)
const ARM = [ 0.295, 0.265 ], LEG = [ 0.425, Math.hypot(0.02, 0.84, 0.02) - 0.425 ], GRIP = [ 0.088, 0.034 ]

/**
 * What each car has, measured in world/vehicle/interior (a test compares them). "seat": how far the cushion is behind the eyes and
 * "low" how much lower than the camera the driver's eyes may be for the roof, "lean" how far the back leans
 */
const row = (eye, wheel, tilt, rim, knob, gas, floor, roof, door, wall, back, more = {}) => ({ eye, wheel, axis: [ - Math.cos(tilt * DEGREE), Math.sin(tilt * DEGREE), 0 ], rim, knob, gas, brake: [ gas[0], gas[1], gas[2] - 0.13 ], floor, roof, door, wall, back, ...more })
export const SEATS = {
    ridge: row([ - 0.03, 1.64, - 0.345 ], [ 0.443, 1.302, - 0.345 ], 24, 0.198, [ 0.45, 1.2806, 0 ], [ 0.645, 1.06, - 0.25 ], 0.76, 1.79, 0.69, 0.78, - 0.34),
    runner: row([ 0, 1.65, - 0.37 ], [ 0.473, 1.328, - 0.37 ], 24, 0.187, [ 0.4673, 1.2882, - 0.0055 ], [ 0.675, 1.08, - 0.275 ], 0.78, 1.76, 0.72, 0.775, - 0.82, { low: 0.02 }),
    s70: row([ - 0.05, 1.605, - 0.33 ], [ 0.423, 1.279, - 0.33 ], 22, 0.188, [ 0.4356, 1.2546, 0 ], [ 0.625, 1.06, - 0.235 ], 0.76, 1.77, 0.63, 0.66, - 0.36),
    s79: row([ - 0.06, 1.6, - 0.33 ], [ 0.413, 1.278, - 0.33 ], 22, 0.185, [ 0.4188, 1.2651, 0 ], [ 0.615, 1.06, - 0.235 ], 0.76, 1.77, 0.625, 0.66, - 0.86)
}
// Hips, spine, chest, neck, head: degrees forward from upright
const TRUNK = [ - 24, - 17, - 8, 4, 2 ]
const EYE = [ 0.1, 1.659, 0 ], PEDAL = { x: - 0.215, up: 38, press: 13 }

// Rotation as in scripts/mechanic.py: to the left, forward, to the right
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), part = new Quaternion()
const aim = (out, yaw, lean, tilt) => out.setFromAxisAngle(Y, yaw).multiply(part.setFromAxisAngle(Z, - lean)).multiply(part.setFromAxisAngle(X, tilt))
const v = Array.from({ length: 16 }, () => new Vector3()), q = Array.from({ length: 6 }, () => new Quaternion()), matrix = new Matrix4()

export const getSeat = (name) =>
{
    const base = SEATS[name] ?? SEATS.ridge, seat = { ...base, name, size: SIZE }, at = new Vector3(...EYE), from = [ 'hips', 'spine', 'chest', 'neck', 'head' ]
    // From the eyes down to the hips
    const down = new Vector3()
    from.forEach((bone, i) =>
    {
        const next = i < 4 ? BODY[from[i + 1]] : EYE
        down.add(at.set(...next).sub(v[0].set(...BODY[bone])).applyQuaternion(aim(q[0], 0, TRUNK[i] * DEGREE, 0)))
    })
    seat.hips = [ seat.eye[0] - down.x * SIZE + 0.028, seat.eye[1] - down.y * SIZE - (seat.low ?? 0), seat.eye[2] ]
    // Elbows stay off a door that is close
    seat.elbows = Math.min(0.42, Math.max(0.02, (seat.door + seat.eye[2] - 0.275) * 6))
    // Where the body lies on the cushion and against the back, for whoever builds the seat
    seat.cushion = seat.hips[1] - 0.105 * SIZE
    return seat
}

// How far a hand goes along with the wheel before it slides back, when nobody remembers where it was
export const getHeld = (turned, most) => most * Math.sin(turned / most * 0.8) * 0.92

const frame = (out, along, pole) =>
{
    const y = v[14].copy(pole).addScaledVector(along, - pole.dot(along)).normalize()
    return out.setFromRotationMatrix(matrix.makeBasis(along, y, v[15].crossVectors(along, y)))
}
const REST = {}
for(const [ side, k ] of [ [ 'r', 1 ], [ 'l', - 1 ] ])
    REST[side] = {
        arm: new Quaternion(), leg: new Quaternion(), hand: new Quaternion(), shoulder: new Vector3(...BODY[`upperArm_${side}`]), k,
        along: new Vector3(0, - HALF, HALF * k), down: new Vector3(...BODY[`foot_${side}`]).sub(new Vector3(...BODY[`upperLeg_${side}`])).normalize()
    }
for(const rest of Object.values(REST))
{
    frame(rest.arm, rest.along, new Vector3(- 1, 0, 0)).invert()
    frame(rest.leg, rest.down, X).invert()
    // Fingers, thumb: as they hang
    frame(rest.hand, rest.along, X).invert()
}

const make = () => ({ at: Object.fromEntries(BONES.map(name => [ name, [ 0, 0, 0 ] ])), turn: Object.fromEntries(BONES.map(name => [ name, [ 0, 0, 0, 1 ] ])), grip: { r: [ 0, 0, 0 ], l: [ 0, 0, 0 ] }, miss: {} })

/**
 * "turned" is the angle of the steering wheel, "held" how far each hand went along with it (left, right), "reach" 0 to 1 the right hand on
 * its way to the lever, "chest" where the shoulders are pushed (right, up, back), "look" to the left and down in radians
 */
export const pose = (seat, { turned = 0, held = null, gas = 0, brake = 0, reach = 0, chest = [ 0, 0, 0 ], look = [ 0, 0 ], breath = 0, blink = 0 } = {}, out = make()) =>
{
    const { at, turn, grip, miss } = out, { size } = seat
    const place = (name, from = SIZES[name].from) =>
    {
        const a = BODY[name], b = BODY[from], p = at[name], [ x, y, z ] = at[from]
        v[0].set(a[0] - b[0], a[1] - b[1], a[2] - b[2]).multiplyScalar(size).applyQuaternion(q[5].fromArray(turn[from]))
        p[0] = x + v[0].x
        p[1] = y + v[0].y
        p[2] = z + v[0].z
        return p
    }
    const set = (name, value) => { value.toArray(turn[name]) }

    // The hips stay on the cushion, the back bends above them
    at.hips[0] = seat.hips[0]
    at.hips[1] = seat.hips[1] + chest[1] * 0.45
    at.hips[2] = seat.hips[2]
    const long = 0.47 * size, ahead = - chest[2] / long, side = chest[0] / long
    set('hips', aim(q[0], 0, TRUNK[0] * DEGREE + ahead * 0.08, side * 0.06))
    const back = (name, i, share, lift = 0) => { set(name, aim(q[0], 0, TRUNK[i] * DEGREE + ahead * share + lift, side * share)); place(name) }
    back('spine', 1, 0.75)
    back('chest', 2, 1.15, - breath * 0.012)
    // The neck gives back what the back took, the eyes stay on the road
    place('neck')
    set('neck', aim(q[0], look[0] * 0.35, TRUNK[3] * DEGREE + ahead * 0.55 + look[1] * 0.3, side * 0.4))
    place('head')
    set('head', aim(q[0], look[0] * 0.8, TRUNK[4] * DEGREE + ahead * 0.2 + look[1] * 0.75, side * 0.15))

    const limb = (upper, lower, end, goal, pole, lengths, rest, restPole) =>
    {
        const start = v[1].fromArray(place(upper)), line = v[2].copy(goal).sub(start), away = line.length(), a = lengths[0] * size, b = lengths[1] * size
        const far = Math.min(away, (a + b) * 0.9995), along = (a * a - b * b + far * far) / 2 / far, wide = Math.sqrt(Math.max(0, a * a - along * along))
        line.divideScalar(away)
        const bent = v[3].copy(pole).addScaledVector(line, - pole.dot(line)).normalize(), joint = v[4].copy(start).addScaledVector(line, along).addScaledVector(bent, wide), tip = v[5].copy(start).addScaledVector(line, far)
        set(upper, frame(q[0], v[6].copy(joint).sub(start).normalize(), bent).multiply(rest))
        place(lower)
        set(lower, frame(q[1], v[6].copy(tip).sub(joint).normalize(), bent).multiply(rest))
        place(end)
        return Math.max(0, away - far) + (restPole ?? 0)
    }
    const half = (name, a, b) => { set(name, q[0].fromArray(turn[a]).slerp(q[1].fromArray(turn[b]), 0.5)); place(name) }

    for(const tag of [ 'r', 'l' ])
    {
        const rest = REST[tag], { k } = rest, n = tag === 'r' ? { eye: 'eye_r', lid: 'lid_r', shoulder: 'shoulder_r', fold: 'shoulderFold_r', upperArm: 'upperArm_r', elbow: 'elbow_r', lowerArm: 'lowerArm_r', hand: 'hand_r', fingers: 'fingers_r', tips: 'fingertips_r', thumb: 'thumb_r', hip: 'hipFold_r', upperLeg: 'upperLeg_r', knee: 'knee_r', lowerLeg: 'lowerLeg_r', foot: 'foot_r', toes: 'toes_r' } : { eye: 'eye_l', lid: 'lid_l', shoulder: 'shoulder_l', fold: 'shoulderFold_l', upperArm: 'upperArm_l', elbow: 'elbow_l', lowerArm: 'lowerArm_l', hand: 'hand_l', fingers: 'fingers_l', tips: 'fingertips_l', thumb: 'thumb_l', hip: 'hipFold_l', upperLeg: 'upperLeg_l', knee: 'knee_l', lowerLeg: 'lowerLeg_l', foot: 'foot_l', toes: 'toes_l' }
        // Eyes go first and further than the head
        set(n.eye, q[0].fromArray(turn.head).multiply(aim(q[1], look[0] * 0.35, 0.03 + look[1] * 0.4, 0)))
        place(n.eye)
        set(n.lid, q[0].fromArray(turn.head).multiply(aim(q[1], 0, 0.12 + Math.max(0, look[1]) * 0.5 + blink * 1.1, 0)))
        place(n.lid)

        // Leg: the heel on the floor, the ball on its pedal or on the rest beside it
        const isRight = k > 0, onBrake = isRight ? Math.min(1, brake * 8) : 0, press = isRight ? Math.max(onBrake * brake, (1 - onBrake) * gas) : 0
        const wide = isRight ? seat.gas[2] + (seat.brake[2] - seat.gas[2]) * onBrake : seat.brake[2] - 0.118
        const pitch = (isRight ? PEDAL.up - press * PEDAL.press : 34) * DEGREE, yaw = - k * 5 * DEGREE
        aim(q[2], yaw, - pitch, 0)
        // The heel is where the foot turns
        const heel = v[7].set(seat.gas[0] + PEDAL.x + (isRight ? 0 : - 0.01), seat.floor + 0.006, wide)
        const ankle = v[8].set(0.08, 0.095, 0).multiplyScalar(size).applyQuaternion(q[2]).add(heel)
        miss[n.foot] = limb(n.upperLeg, n.lowerLeg, n.foot, ankle, v[9].set(0.15, 1, isRight ? 0.62 : - 0.32), LEG, rest.leg)
        set(n.foot, aim(q[2], yaw, - pitch, 0))
        place(n.toes)
        set(n.toes, aim(q[2], yaw, - pitch * 0.9, 0))
        half(n.hip, 'hips', n.upperLeg)
        half(n.knee, n.upperLeg, n.lowerLeg)

        // Arm: the collarbone goes a little forward with it
        const share = isRight ? reach : 0
        place(n.shoulder)
        set(n.shoulder, q[0].fromArray(turn.chest).multiply(aim(q[1], k * (0.3 + share * 0.05), 0, k * 0.1)))
        const shoulder = v[10].fromArray(place(n.upperArm, n.shoulder))
        // On the rim: from the right against the clock, as the driver sees it
        const angle = (isRight ? 0.045 : 0.955) * Math.PI + (held ? held[isRight ? 1 : 0] : getHeld(turned, isRight ? 1.15 : 0.95)), cos = Math.cos(angle), sin = Math.sin(angle), [ ax, ay ] = seat.axis
        const goal = v[11].set(sin * ay, - sin * ax, cos).multiplyScalar(seat.rim)
        const thumb = v[12].set(cos * ay, - cos * ax, - sin).multiplyScalar(k)
        goal.x += seat.wheel[0]
        goal.y += seat.wheel[1]
        goal.z += seat.wheel[2]
        const hand = frame(q[3], fingers(v[13], goal, shoulder, thumb), thumb).multiply(rest.hand)
        if(share > 0)
        {
            // From above on the knob, on a way around the wheel
            thumb.set(0.25, 0.15, - 1).normalize()
            const lever = v[9].fromArray(seat.knob)
            fingers(v[13], lever, shoulder, thumb)
            v[13].y = Math.min(v[13].y, - 0.12)
            v[13].addScaledVector(thumb, - v[13].dot(thumb)).normalize()
            hand.slerp(frame(q[4], v[13], thumb).multiply(rest.hand), share)
            goal.lerp(lever, share).x -= Math.sin(share * Math.PI) * 0.05
        }
        // From the middle of the fist back to the wrist: its own fingers and palm
        const wrist = v[9].copy(rest.along).multiplyScalar(GRIP[0]).add(v[13].set(0, - HALF, - HALF * k).multiplyScalar(GRIP[1])).multiplyScalar(size).applyQuaternion(hand).negate().add(goal)
        // Far away the shoulder comes along
        const most = (ARM[0] + ARM[1]) * size, more = Math.min(0.6, Math.max(0, wrist.distanceTo(shoulder) - most * 0.94) / (0.19 * size))
        if(more > 0)
            set(n.shoulder, q[0].fromArray(turn.chest).multiply(aim(q[1], k * (0.3 + share * 0.05 + more), 0, k * 0.1)))
        limb(n.upperArm, n.lowerArm, n.hand, v[8].copy(wrist), v[7].set(- 0.35, - 1, k * seat.elbows), ARM, rest.arm)
        set(n.hand, hand)
        // Half of the twist of the hand is in the lower arm
        q[0].fromArray(turn[n.lowerArm])
        q[1].copy(q[0]).invert().multiply(hand)
        let twist = 2 * Math.atan2(q[1].x * rest.along.x + q[1].y * rest.along.y + q[1].z * rest.along.z, q[1].w)
        twist = Math.atan2(Math.sin(twist), Math.cos(twist))
        set(n.lowerArm, q[0].multiply(q[1].setFromAxisAngle(rest.along, twist * 0.5)))
        place(n.hand)
        half(n.fold, n.shoulder, n.upperArm)
        half(n.elbow, n.upperArm, n.lowerArm)
        // Closed around the rim, open on the way
        const shut = 1 - Math.sin(share * Math.PI) * 0.45
        place(n.fingers)
        set(n.fingers, q[0].copy(hand).multiply(q[1].setFromAxisAngle(X, k * 1.05 * shut)))
        place(n.tips)
        set(n.tips, q[0].multiply(q[1].setFromAxisAngle(X, k * 1.15 * shut)))
        place(n.thumb)
        set(n.thumb, q[0].copy(hand).multiply(q[1].setFromAxisAngle(v[13].set(0.4 * k, HALF, - HALF * k).normalize(), 0.5 * shut)))
        // Where the fist really is
        const real = v[13].copy(rest.along).multiplyScalar(GRIP[0]).add(v[12].set(0, - HALF, - HALF * k).multiplyScalar(GRIP[1])).multiplyScalar(size).applyQuaternion(hand)
        grip[tag][0] = at[n.hand][0] + real.x
        grip[tag][1] = at[n.hand][1] + real.y
        grip[tag][2] = at[n.hand][2] + real.z
        miss[n.hand] = Math.hypot(grip[tag][0] - goal.x, grip[tag][1] - goal.y, grip[tag][2] - goal.z)
    }
    return out
}
// Straight on from the arm, across the thumb
const fingers = (out, goal, shoulder, thumb) => { out.copy(goal).sub(shoulder).normalize(); return out.addScaledVector(thumb, - out.dot(thumb)).normalize() }

/**
 * The belt as lines of points: from the guide on the pillar over the shoulder and the chest to the buckle, and over the lap from the outer
 * side to the same buckle. It moves with the body
 */
export const getBelt = (seat, { at, turn }) =>
{
    const { size } = seat, on = (bone, x, y, z) =>
    {
        const b = BODY[bone], p = at[bone]
        v[0].set(x - b[0], y - b[1], z - b[2]).multiplyScalar(size).applyQuaternion(q[5].fromArray(turn[bone]))
        return [ p[0] + v[0].x, p[1] + v[0].y, p[2] + v[0].z ]
    }
    const [ hx, hy, hz ] = seat.hips, guide = [ hx - 0.24, hy + 0.5, - seat.door + 0.045 ], buckle = [ hx + 0.0, hy + 0.0, hz + 0.21 ], outer = [ hx - 0.03, hy - 0.03, hz - 0.2 ]
    const shoulder = [ guide, on('chest', - 0.075, 1.492, - 0.135), on('chest', - 0.01, 1.505, - 0.125), on('chest', 0.078, 1.445, - 0.105), on('chest', 0.142, 1.36, - 0.065), on('chest', 0.15, 1.26, - 0.015), on('spine', 0.136, 1.14, 0.055), on('hips', 0.118, 1.03, 0.125), buckle ]
    const lap = [ outer, on('hips', 0.06, 0.985, - 0.178), on('hips', 0.122, 1.0, - 0.1), on('hips', 0.13, 1.0, 0), on('hips', 0.122, 1.0, 0.1), on('hips', 0.06, 0.985, 0.178), buckle ]
    return { shoulder, lap, buckle, guide, outer }
}
