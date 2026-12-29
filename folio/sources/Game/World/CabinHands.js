import * as THREE from 'three/webgpu'
import { uniform } from 'three/tsl'
import { getArm, getGrip, getOpen, getReachShare } from '../../data/cabin.js'

const REST = [ Math.PI * 0.955, Math.PI * 0.045 ]      // Where they hold the wheel: a little over a quarter to three
const FAST = 10                                 // Radians a second around the rim
const TURNS = [ 0.95, 1.15 ]                    // How far a hand goes along with the wheel before it takes it anew: never both at once
const OPEN = [ 0.4, 0.5, 0.34 ]                 // Radians of each joint of a finger that lets go, from the knuckle on
const THUMB = [ 0.34, 0.26 ]
const SHOULDER = [ 0.2, - 0.2, 0.73 ]           // To the right of the middle of the seat, from where the eyes are in the plan of the cabin

/**
 * The hands of the driver: both on the wheel, and the right one at the lever for the moment of each change that really went through. They
 * are one more thing to draw, on bones of their own and in the light of the cabin. scripts/hand.py makes the left one, the right one is its
 * mirror. Fingers open while the rim runs through them and on the way to the lever, the elbow follows from the shoulder and the wrist
 */
export class CabinHands
{
    constructor(cabin)
    {
        this.cabin = cabin
        this.grips = [ 0, 0 ]
        this.held = [ 0, 0 ]
        this.open = [ 0, 0 ]
        this.isFresh = true
        this.gear = null
        this.time = Infinity
        this.isAway = false
        const vector = () => new THREE.Vector3()
        this.vectors = { x: vector(), y: vector(), z: vector(), at: vector(), other: vector(), wrist: vector() }
        this.matrix = new THREE.Matrix4()
        this.turn = new THREE.Quaternion()
        this.shoulder = [ 0, 0, 0 ]
        // Where they lie, for the shade around them
        this.contacts = [ uniform(vector().set(0, 9, 0)), uniform(vector().set(0, 9, 0)) ]
        this.arm = {}
        // On the lever: from above, the fingers forwards and around it, the arm straight behind
        const pitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), - 0.3)
        this.onLever = pitch.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), - 0.5))
    }

    /**
     * One mesh with both hands and arms for a cabin. "rim": how wide and how thick its wheel is, "knob": half of how thick its lever is.
     * "spot": a corner of the steering wheel in the picture of the light, for how bright it is there
     */
    build(item, glove, spot, material)
    {
        // The loader gives a number to a name that is there twice
        const plain = ({ name }) => name.replace(/_1$/, ''), parts = [], frame = glove.scene.getObjectByName('rig'), pose = JSON.parse(frame.userData.pose), { rim: [ wide, thick ] } = item.shell
        glove.scene.traverse((one) => { one.isSkinnedMesh && parts.push(one) })
        const fore = new THREE.Vector3(...pose.fore), top = new THREE.Vector3(...pose.top), origin = new THREE.Vector3(...pose.wrist), count = parts.reduce((sum, { geometry }) => sum + geometry.attributes.position.count, 0), many = parts.reduce((sum, { geometry }) => sum + geometry.index.count, 0)
        const position = new Float32Array(count * 6), normal = new Float32Array(count * 6), place = new Float32Array(count * 4), picture = new Float32Array(count * 4), bone = new Uint8Array(count * 8), weight = new Float32Array(count * 8), index = new Uint16Array(many * 2), bones = [], inverses = []
        const point = new THREE.Vector3(), way = new THREE.Vector3(), basis = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(top, fore), top, fore), names = pose.names.length
        // The fingers go out to a rim that is thicker than the one they were made for
        const fit = (p) =>
        {
            const y = p.y + p.x * p.x / 2 / wide, far = Math.hypot(y, p.z) || 1, share = 1 - THREE.MathUtils.smoothstep(far, 0.045, 0.085), more = (thick - pose.tube) * share / far
            p.y += y * more
            p.z += p.z * more
            return p
        }
        const sides = []
        let at = 0, first = 0
        for(let side = 0; side < 2; side++)
        {
            const sign = side ? - 1 : 1, base = bones.length, set = (name, joint, parent = null) =>
            {
                const one = new THREE.Bone()
                one.name = name
                parent ? parent.add(one) : item.group.add(one)
                bones.push(one)
                return one
            }
            const word = side ? 'right' : 'left', hand = set(`hand_${word}`), arm = set(`arm_${word}`), upper = set(`upper_${word}`), fingers = []
            const turned = new THREE.Matrix4().makeBasis(way.set(fore.x * sign, fore.y, fore.z).clone().cross(point.set(top.x * sign, top.y, top.z)).negate(), new THREE.Vector3(top.x * sign, top.y, top.z), new THREE.Vector3(fore.x * sign, fore.y, fore.z)).setPosition(origin.x * sign, origin.y, origin.z)
            inverses.push(new THREE.Matrix4(), turned.clone().invert(), turned.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, pose.elbow)).invert())
            for(const joints of pose.joints)
            {
                let parent = hand, last = new THREE.Vector3()
                fingers.push(joints.map((joint) =>
                {
                    const here = fit(new THREE.Vector3(...joint))
                    here.x *= sign
                    parent = set(`finger_${word}`, here, parent)
                    parent.position.copy(here).sub(last)
                    last = here
                    inverses.push(new THREE.Matrix4().makeTranslation(- here.x, - here.y, - here.z))
                    return parent
                }))
            }
            for(const part of parts)
            {
                const { geometry, skeleton } = part, isArm = plain(part) === 'arm'
                const { position: p, normal: n, uv, skinIndex, skinWeight } = geometry.attributes, order = skeleton.bones.map(bone => pose.names.indexOf(plain(bone)))
                for(let k = 0; k < p.count; k++)
                {
                    point.fromBufferAttribute(p, k)
                    way.fromBufferAttribute(n, k)
                    // The sleeve was made along its own axis
                    isArm ? (point.applyMatrix4(basis).add(origin), way.transformDirection(basis)) : fit(point)
                    position.set([ point.x * sign, point.y, point.z ], (at + k) * 3)
                    normal.set([ way.x * sign, way.y, way.z ], (at + k) * 3)
                    place.set(spot, (at + k) * 2)
                    picture.set([ uv.getX(k), uv.getY(k) ], (at + k) * 2)
                    let sum = 0
                    for(let j = 0; j < 4; j++)
                        sum += skinWeight.getComponent(k, j)
                    for(let j = 0; j < 4; j++)
                    {
                        const share = skinWeight.getComponent(k, j)
                        bone[(at + k) * 4 + j] = share ? base + order[skinIndex.getComponent(k, j)] : 0
                        weight[(at + k) * 4 + j] = share / sum
                    }
                }
                const { array } = geometry.index
                for(let k = 0; k < array.length; k += 3)
                    index.set(side ? [ array[k] + at, array[k + 2] + at, array[k + 1] + at ] : [ array[k] + at, array[k + 1] + at, array[k + 2] + at ], first + k)
                at += p.count
                first += array.length
            }
            sides.push({ hand, arm, upper, fingers })
            for(const [ kind, one ] of Object.entries({ hand, arm, upper }))
                item.parts[`${kind}_${word}`] = { bone: one }
        }
        const geometry = new THREE.BufferGeometry()
        geometry.setIndex(new THREE.BufferAttribute(index, 1))
        for(const [ name, array, size ] of [ [ 'position', position, 3 ], [ 'normal', normal, 3 ], [ 'uv', place, 2 ], [ 'uv1', picture, 2 ], [ 'skinIndex', bone, 4 ], [ 'skinWeight', weight, 4 ] ])
            geometry.setAttribute(name, new THREE.BufferAttribute(array, size))
        const mesh = new THREE.SkinnedMesh(geometry, material)
        mesh.name = 'gloves'
        mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4())
        mesh.frustumCulled = false
        item.group.add(mesh)
        item.gloves = { mesh, sides, wrist: pose.wrist, top, long: pose.elbow, names }
        return mesh
    }

    reset()
    {
        this.isFresh = true
        this.grips = [ 0, 0 ]
        this.open = [ 0, 0 ]
        this.time = Infinity
        this.gear = this.cabin.trail.gear
    }

    // "turned": how far the wheel is turned
    update(delta, turned)
    {
        const { cabin, vectors, matrix, turn } = this, { parts, shell, knob, gloves, thick = 0.02 } = cabin.item, { x, y, z, at, other, wrist } = vectors
        if(!gloves)
            return
        const gear = cabin.trail.gear
        if(this.gear !== null && gear !== this.gear)
            // Again while it is there: it stays
            this.time = this.time < 0.6 ? Math.min(this.time, 0.16) : 0
        this.gear = gear
        this.time += delta
        const reach = getReachShare(this.time), wheel = parts.steering_wheel, lever = parts.gear_selector
        for(let i = 0; i < 2; i++)
        {
            const { hand, arm, upper, fingers } = gloves.sides[i], share = i && knob ? reach : 0, before = this.grips[i]
            // A wheel that flies round slides through the hand: nobody is faster than this
            const held = turned - getGrip(before, turned, TURNS[i], delta)
            this.held[i] = this.isFresh ? held : this.held[i] + Math.max(- FAST * delta, Math.min(FAST * delta, held - this.held[i]))
            this.grips[i] = turned - this.held[i]
            const angle = REST[i] + this.held[i]
            // Along the rim, away from its middle, towards the driver
            y.set(Math.cos(angle), Math.sin(angle), 0)
            z.set(0, 0, 1)
            at.copy(y).multiplyScalar(shell.rim[0]).applyQuaternion(wheel.rest).add(wheel.home)
            hand.quaternion.setFromRotationMatrix(matrix.makeBasis(x.crossVectors(y, z), y, z)).premultiply(wheel.rest)
            if(share > 0)
            {
                other.copy(knob).applyQuaternion(lever.bone.quaternion).add(lever.home)
                // The palm lies on it, however thick it is
                const more = thick - shell.rim[1]
                other.y += 0.006 + more * 0.7
                other.z += more * 0.35
                hand.quaternion.slerp(turn.copy(this.onLever), share)
                at.lerp(other, share)
                // Not through the wheel, but around it
                at.z += Math.sin(share * Math.PI) * 0.07
            }
            hand.position.copy(at)
            this.contacts[i].value.copy(at)

            // The fingers let go one after the other, and close around what is there
            const slip = this.isFresh || !(delta > 0) ? 0 : Math.abs(this.grips[i] - before) / delta
            this.open[i] = getOpen(this.open[i], slip, share, delta)
            const around = share * Math.max(0, thick - shell.rim[1]) * 26
            for(let f = 0; f < 5; f++)
            {
                const bends = f === 4 ? THUMB : OPEN, wide = Math.max(0, Math.min(1, this.open[i] * 1.24 - (f === 4 ? 0 : 3 - f) * 0.08)), list = fingers[f]
                for(let k = 0; k < list.length; k++)
                    list[k].rotation.x = bends[k] * Math.max(wide, around)
            }

            // The arm: from the wrist to an elbow that hangs down from the shoulder
            wrist.set(gloves.wrist[0] * (i ? - 1 : 1), gloves.wrist[1], gloves.wrist[2]).applyQuaternion(hand.quaternion).add(at)
            this.shoulder[0] = i ? SHOULDER[0] : - SHOULDER[0]
            this.shoulder[1] = SHOULDER[1]
            this.shoulder[2] = SHOULDER[2]
            const { elbow, shoulder } = getArm(wrist, this.shoulder, gloves.long, i ? 1 : - 1, this.arm)
            other.copy(gloves.top)
            other.x *= i ? - 1 : 1
            other.applyQuaternion(hand.quaternion)
            this.point(arm, wrist, elbow, other)
            this.point(upper, elbow, shoulder, vectors.y.set(0, 1, 0).applyQuaternion(arm.quaternion))
        }
        this.isAway = reach > 0.5
        this.isFresh = false
    }

    // A bone at a place that looks to another along its z, its back as near to "up" as it can be
    point(bone, from, to, up)
    {
        const { x, y, z } = this.vectors
        z.copy(to).sub(from).normalize()
        y.copy(up)
        y.addScaledVector(z, - y.dot(z))
        if(y.lengthSq() < 1e-4)
            y.set(0, 1, 0).addScaledVector(z, - z.y)
        y.normalize()
        bone.position.copy(from)
        bone.quaternion.setFromRotationMatrix(this.matrix.makeBasis(x.crossVectors(y, z), y, z))
    }
}
