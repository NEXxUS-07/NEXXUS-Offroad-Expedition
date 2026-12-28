import { Vector3 } from 'three/webgpu'

const x = new Vector3(), y = new Vector3(), z = new Vector3()

// Along x from one point to the other, y as far up as it can be
export const aim = (out, from, to) =>
{
    x.subVectors(to, from).normalize()
    z.set(- x.z, 0, x.x)
    z.lengthSq() < 1e-6 ? z.set(0, 0, 1) : z.normalize()
    y.crossVectors(z, x)
    return out.makeBasis(x, y, z).setPosition(from)
}

const length = ([ a, b ]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

// How much longer than at rest. Not more than a tenth: what is broken by a wild pose doesn't have to look like chewing gum
export const getStretch = (from, to, spot, key) =>
{
    const rest = length(spot[key] ?? spot[key.slice(0, - 1)])
    return Math.min(1.12, Math.max(0.88, from.distanceTo(to) / rest))
}

// The arm of the steering box goes as far to the side as the arm of the wheel
export const swing = (turn, knuckle, pitman) => Math.asin(Math.min(0.9, Math.max(- 0.9, Math.sin(turn) * knuckle / pitman)))
