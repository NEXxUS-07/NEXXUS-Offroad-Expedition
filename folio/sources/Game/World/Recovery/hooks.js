import { CARS } from '../../../data/offroad.js'

// As in Cars.js, without what it needs of the browser: the tests use this too
const SIZE = 1.3, RADIUS = 0.46

/**
 * Where a rope can be hooked on: the ends of the frame in front and behind, and the sills to turn a car over.
 * Places on the body of the physics: x to the front, y up, z to the right
 */
export const HOOKS = [
    { name: 'front left', x: 1, z: - 1 }, { name: 'front', x: 1, z: 0 }, { name: 'front right', x: 1, z: 1 },
    { name: 'rear left', x: - 1, z: - 1 }, { name: 'rear', x: - 1, z: 0 }, { name: 'rear right', x: - 1, z: 1 },
    { name: 'left sill', x: 0, z: - 1, isSide: true }, { name: 'right sill', x: 0, z: 1, isSide: true }
]
export const FRONT = 1, REAR = 4
const SILL = - 0.5, SIDE = 0.62         // Below the doors, and how far out the loops on the bumpers are

/**
 * Where the bumpers of each model end, measured on it: metres of the model from its middle and from the ground. The rollers of a winch
 * stand OUT in front of them, the loops for a rope on them. "wide" is the sill
 */
export const SOCKETS = {
    ridge: { front: [ 2.24, 0.8 ], rear: [ 2.225, 0.68 ], wide: 0.86 },
    s70: { front: [ 2.09, 0.73 ], rear: [ 2.42, 0.745 ], wide: 0.77 },
    runner: { front: [ 2.12, 0.72 ], rear: [ 2.32, 0.7 ], wide: 0.87 },
    s79: { front: [ 2.025, 0.8 ], rear: [ 2.455, 0.9 ], wide: 0.76 }
}
export const OUT = 0.1

// The place in the model, and on the body of the physics: the model stands on its wheels, see getStand() in CarPhysics.js
export const getSocket = (car, isRear) =>
{
    const { front, rear } = SOCKETS[car] ?? SOCKETS.ridge, [ x, y ] = isRear ? rear : front
    return [ (x + OUT) * (isRear ? - 1 : 1), y ]
}
const getHeight = (car, y) => (y - RADIUS) * SIZE - 0.9 - (CARS[car]?.rise ?? 0.14) * 0.6

// Where the line of a winch comes out, and where a rope is hooked on
export const getFairlead = (car, isRear, out) =>
{
    const [ x, y ] = getSocket(car, isRear)
    return out.set(x * SIZE, getHeight(car, y), 0)
}
export const getHook = (car, index, out) =>
{
    const { x, z, isSide } = HOOKS[index], { front, rear, wide } = SOCKETS[car] ?? SOCKETS.ridge
    if(isSide)
        return out.set(0, SILL, z * wide * SIZE)
    if(z === 0)
        return getFairlead(car, x < 0, out)
    const [ far, y ] = x < 0 ? rear : front
    return out.set(far * x * SIZE, getHeight(car, y), Math.sign(z) * SIDE * wide * SIZE)
}
