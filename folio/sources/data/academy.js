/**
 * The Driving Academy: twenty short lessons in the own car, on real ground of NEXX Peak. Only what the game has, and a step is over as soon as
 * the driver has done it: "is" gets the state of now (see getState() in World/Help.js), of the beginning of the step, and a memory of its own.
 * "control": what it is about, from controls.js, for the light around the button and the key in the words. World/Academy.js drives it, and
 * nothing here knows of stars, coins, records or friends
 */
const FLAT = [ 34, 78 ], CREEK = [ 83.8, 107.8 ], TWIST = [ 118, 140 ], CLIMB = [ 219.6, 243.5 ], STEEP = [ 471, 495 ], DOWN = [ 512, 556 ], MUD = [ 622.8, 666.7 ]
const isStill = (now) => now.speed < 0.3
const isThrough = (now) => now.metres > now.end - 2

export const LESSONS = [
    { id: 'engine', title: 'Engine', isCore: true, place: FLAT, steps: [
        { control: 'engine', text: 'Stop the engine', is: (now, was, keep) => { keep.isOn ||= now.isRunning; return keep.isOn && !now.isRunning } },
        { control: 'engine', text: 'And start it again', is: (now) => now.isRunning } ] },
    { id: 'pedals', title: 'Gas, brake, steering', isCore: true, place: FLAT, steps: [
        { control: 'gas', text: 'Give a little gas', is: (now) => now.speed > 1.5 },
        { control: 'steer', text: 'Steer to the left and to the right while it rolls', is: (now, was, keep) => { Math.abs(now.steer) > 0.15 && now.speed > 0.5 && (keep[Math.sign(now.steer)] = true); return keep[1] && keep[- 1] } },
        { control: 'brake', text: 'Brake until you stand', is: isStill } ] },
    { id: 'gears', title: 'Forward, reverse, neutral', isCore: true, place: FLAT, steps: [
        { control: 'reverse', text: 'Stand still and put it in R', is: (now) => now.gear === 'R' },
        { control: 'gas', text: 'Gas goes back now: roll back a metre', is: (now, was) => now.metres < was.metres - 1 },
        { control: 'neutral', text: 'Stop, then N: gas turns only the engine', is: (now) => now.gear === 'N' && isStill(now) },
        { control: 'automatic', text: 'Back to A', is: (now) => now.gear === 'A' } ] },
    { id: 'automatic', title: 'Six gears', place: [ 34, 80 ], steps: [
        { control: 'gas', text: 'Pull away in A until it changes up by itself', is: (now) => now.gear === 'A' && now.number >= 2 },
        { control: 'brake', text: 'Brake: it changes down again', is: (now) => isStill(now) } ] },
    { id: 'low', title: 'L-, L and L+', isCore: true, place: FLAT, steps: [
        { control: 'low', text: 'Stop and choose L-: the crawler', is: (now) => now.gear === 'L-' },
        { control: 'gas', text: 'Full gas, and it hardly walks: that is the control you want on ledges', is: (now, was) => now.gear === 'L-' && now.metres > was.metres + 3 },
        { control: 'low', text: 'L+ for speed in mud and sand', is: (now) => now.gear === 'L+' },
        { control: 'automatic', text: 'Back to A on easy ground', is: (now) => now.gear === 'A' } ] },
    { id: 'parking', title: 'Parking brake and hill hold', place: CLIMB, steps: [
        { control: 'gas', text: 'Drive onto the slope', is: (now) => now.pitch > 6 },
        { control: 'hold', text: 'Stop there and let go of everything: the car holds itself', is: (now) => now.isHeld && !now.gas && isStill(now) },
        { control: 'parking', text: 'Now set the parking brake', is: (now) => now.isParked || now.isPulled },
        { control: 'gas', text: 'Take it off and drive on', is: (now, was) => !now.isParked && now.metres > was.metres + 2 } ] },
    { id: 'pressure', title: 'Tyre pressure', place: MUD, steps: [
        { control: 'softer', text: 'Mud ahead: let air out, down to 12 psi', is: (now) => now.goal <= 12.5 },
        { control: 'gas', text: 'Through it at an even pace', is: isThrough },
        { control: 'harder', text: 'On hard ground pump them up again', is: (now, was) => now.goal >= 20 } ] },
    { id: 'locks', title: 'Differential locks', place: TWIST, steps: [
        { control: 'lock', text: 'Before the humps: lock the centre and the rear', is: (now) => now.locks >= 2 },
        { control: 'gas', text: 'Slowly over them. The wheel in the air turns with the others', is: isThrough },
        { control: 'lock', text: 'Open the locks again', is: (now) => now.locks === 0 } ] },
    { id: 'ground', title: 'Mud, sand, snow, rock', place: MUD, steps: [
        { control: 'low', text: 'L+ for mud. Sand likes it too, snow and rock want L', is: (now) => now.gear === 'L+' || now.gear === 'L' },
        { control: 'softer', text: 'About 12 psi here. Sand 10 to 12, rock 16', is: (now) => now.goal <= 13.5 },
        { control: 'gas', text: 'Keep it rolling until you are through', is: isThrough } ] },
    { id: 'axles', title: 'Wheels on the ground', place: TWIST, steps: [
        { control: 'low', text: 'Crawl: choose L-', is: (now) => now.gear === 'L-' },
        { control: 'gas', text: 'Go slowly until a wheel lifts, and on to the end', is: isThrough } ] },
    { id: 'climb', title: 'Steep climb', isCore: true, place: STEEP, steps: [
        { control: 'low', text: 'Before the climb: L- or L', is: (now) => now.gear === 'L-' || now.gear === 'L' },
        { control: 'gas', text: 'Straight up, with steady gas', is: isThrough } ] },
    { id: 'descent', title: 'Down with the engine', place: DOWN, steps: [
        { control: 'gas', text: 'Drive to where it goes down', is: (now) => now.metres > 4 },
        { control: 'low', text: 'Stop and choose L-', is: (now) => now.gear === 'L-' },
        { control: 'hold', text: 'A touch of gas, then let go of both pedals: the engine holds you back', is: (now, was, keep) => { keep.metres = now.gas || now.brake ? null : keep.metres ?? now.metres; return keep.metres !== null && now.metres > keep.metres + 4 } } ] },
    { id: 'winch', title: 'Winch', isCore: true, place: FLAT, post: 62, steps: [
        { control: 'gas', text: 'Drive up to the post with the orange ring and stop', is: (now) => now.toPost < 13 && isStill(now) },
        { control: 'winch', text: 'Open the winch and pick the post', is: (now) => now.isHooked },
        { control: 'winch', text: 'Hold to reel in. No foot on the brake', is: (now, was) => now.line < was.line - 2 || now.line < 3 },
        { control: 'winch', text: 'Let go of the line', is: (now) => !now.isHooked } ] },
    { id: 'rollover', title: 'Rolled over', place: FLAT, post: 24, isOver: true, steps: [
        { control: 'winch', text: 'It fell on its side: too fast across a slope does that. Select an anchor on the side of the wheels', is: (now) => now.isHooked },
        { control: 'winch', text: 'Winch in until it stands', is: (now) => now.up > 0.85 },
        { control: 'winch', text: 'Detach the line', is: (now) => !now.isHooked } ] },
    { id: 'damage', title: 'Damage and repair', place: FLAT, damage: 0.4, steps: [
        { control: 'repair', text: 'The bar of the car shows 60 %. Stand still and use the repair kit', is: (now, was) => now.kits < was.kits || now.damage < 0.1 },
        { control: 'gas', text: 'Better. Checkpoints mend the rest. Drive on', is: (now, was) => now.metres > was.metres + 4 } ] },
    { id: 'fuel', title: 'Fuel', place: FLAT, fuel: 0.15, steps: [
        { control: 'refuel', text: 'The tank is low. Pour a spare can', is: (now, was) => now.cans < was.cans },
        { control: 'gas', text: 'Low revs and no wheelspin make it last. Drive on', is: (now, was) => now.metres > was.metres + 4 } ] },
    { id: 'cameras', title: 'Cameras and cockpit', place: FLAT, steps: [
        { control: 'camera', text: 'Change the camera until you look from above onto the tyres', is: (now) => now.view === 'spot' },
        { control: 'look', text: 'Look around', is: (now) => Math.abs(now.look) > 0.15 },
        { control: 'camera', text: 'Now on into the cockpit', is: (now) => now.view === 'interior' } ] },
    { id: 'map', title: 'Map and checkpoints', place: [ 34, 74 ], steps: [
        { control: 'map', text: 'Open the map: orange is your way, N is north', is: (now) => now.isMap },
        { control: 'map', text: 'And close it', is: (now) => !now.isMap },
        { control: 'gas', text: 'Follow the arrow to the finish. Checkpoints on a trail save, mend and fill', is: isThrough } ] },
    { id: 'weather', title: 'Weather and water', place: CREEK, steps: [
        { control: 'lights', text: 'Rain and mist: turn on the fog lights', is: (now) => now.lights === 1 },
        { control: 'gas', text: 'Slowly into the creek, then steady gas to the other bank', is: isThrough } ] },
    { id: 'friends', title: 'Friends and towing', place: FLAT, steps: [
        { control: 'tow', text: 'Open the tow rope. Whoever is near is listed there, and both say yes', is: (now) => now.isTowOpen },
        { control: 'tow', text: 'Close it. On an expedition with friends they are asked here for fuel and a repair, too', is: (now) => !now.isTowOpen } ] }
]
export const CORE = LESSONS.filter(({ isCore }) => isCore)

// From the storage: what is no lesson is none
export const readAcademy = (saved) => ({ done: Array.isArray(saved?.done) ? LESSONS.filter(({ id }) => saved.done.includes(id)).map(({ id }) => id) : [], isSkipped: saved?.isSkipped === true, isOffered: saved?.isOffered === true })

// The one to go on with: first the short course, then all others. Null when nothing is left
export const getNext = (done, after = null) =>
{
    const isOpen = ({ id }) => !done.includes(id) && id !== after
    return CORE.find(isOpen) ?? LESSONS.find(isOpen) ?? null
}

// Whether somebody is asked before the first expedition: only who never drove one, and only once
export const isAsked = ({ done, isSkipped, isOffered }, { hasDriven, isTogether }) => !hasDriven && !isTogether && !isSkipped && !isOffered && !CORE.every(({ id }) => done.includes(id))
