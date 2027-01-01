/**
 * Every control of a car and of the game around it, once: what it does, when it helps, and where it is. The keys are not written here, they
 * come from the real bindings by the name of their "action", see World/Help.js. "at": where it is on the screen, the first that is seen
 * counts. "touch": the gesture where it is no plain tap. "why": what is missing, from the state of getState(), or null when it works now
 */
const inCar = (now) => now.isCar ? null : 'Only in a car'
const onTrail = (now) => inCar(now) ?? (now.isOnTrail ? null : 'Only on an expedition')
const still = (now) => now.speed > 0.6 ? 'Stop first' : null

export const GROUPS = { drive: 'Driving', gears: 'Gears', grip: 'Grip', help: 'Recovery', view: 'Cameras and maps', extra: 'Lights and sound', game: 'Game' }

export const CONTROLS = [
    { id: 'engine', group: 'drive', name: 'Engine', action: 'engine', at: [ '[data-act=start]', '[data-kit=start]' ], does: 'Starts and stops the engine.', use: 'Stop it when you park: a car that stands with it on still burns fuel.', why: inCar },
    { id: 'gas', group: 'drive', name: 'Accelerator', action: 'forward', at: [ '[data-ride=gas]', '[data-ride=pedal]' ], touch: 'Hold the orange pedal', does: 'Gives gas. In R the car goes back.', use: 'Little and steady beats much and sudden on loose ground.', why: (now) => inCar(now) ?? (now.isRunning ? null : 'Start the engine first') },
    { id: 'brake', group: 'drive', name: 'Brake', action: 'brake', also: 'backward', at: [ '[data-ride=brake]' ], touch: 'Hold the brake pedal', does: 'Slows all four wheels.', use: 'Brake before a rough place, not in it.' },
    { id: 'steer', group: 'drive', name: 'Steering', action: 'left', also: 'right', at: [ '.js-ride-slider', '[data-ride=left]' ], touch: 'Slide the wheel at the left', pad: 'Left stick', does: 'Turns the front wheels.', use: 'Turn while the car rolls: tyres that stand scrub and dig.' },
    { id: 'parking', group: 'drive', name: 'Parking brake', action: 'handbrake', at: [ '[data-act=brake]', '[data-kit=brake]' ], does: 'A press on the button sets it until the next press. The key holds it as long as it is down; pressed twice quickly it stays on, twice again lets it go.', use: 'For a stop on a slope, and before the winch pulls something else than you.', why: inCar },
    { id: 'hold', group: 'drive', name: 'Hill hold', action: null, how: 'By itself when the car stands', at: [], does: 'Holds the car on a hill until you give gas.', use: 'You can change from the brake to the gas without rolling back. On very steep ground keep the brake on.', why: onTrail },

    { id: 'automatic', group: 'gears', name: 'A: automatic', gear: 'A', action: null, at: [ '.js-gear-pad:not([hidden])', '[data-dash=gate]' ], touch: 'Tap A at the lever', does: 'Six gears that change by themselves.', use: 'For everything that rolls faster than a walk.', why: inCar },
    { id: 'neutral', group: 'gears', name: 'N: neutral', gear: 'N', action: null, at: [ '.js-gear-pad:not([hidden])', '[data-dash=gate]' ], touch: 'Tap N at the lever', does: 'No gear is in: the engine turns, the wheels do not.', use: 'When somebody tows you.', why: inCar },
    { id: 'reverse', group: 'gears', name: 'R: reverse', gear: 'R', action: 'gearBack', at: [ '.js-gear-pad:not([hidden])', '[data-dash=gate]' ], touch: 'Tap R at the lever, then the gas', does: 'With R in, the gas goes back.', use: 'Stop first. The box refuses reverse while you roll forward.', why: (now) => inCar(now) ?? still(now) },
    { id: 'low', group: 'gears', name: 'L-, L and L+: low range', gear: 'L', action: 'gear', at: [ '.js-gear-pad:not([hidden])', '[data-dash=gate]' ], touch: 'Tap L-, L or L+ at the lever', does: 'Much more force and much less speed. L- crawls, L climbs, L+ carries speed through mud and sand.', use: 'Put it in before the hard place, below walking pace.', why: inCar },

    { id: 'lock', group: 'grip', name: 'Differential locks', action: 'lock', at: [ '[data-act=lock]', '[data-hud=lockButton]' ], does: 'Open, centre, centre and rear, all. Locked wheels turn together, also the one in the air.', use: 'Before a wheel lifts or digs in. Open them again on hard ground: a locked car turns wide.', why: onTrail },
    { id: 'softer', group: 'grip', name: 'Less tyre pressure', action: 'softer', at: [ '[data-hud=slider]' ], touch: 'Slide the pressure to the left', does: 'Lets air out, while you drive.', use: 'Mud and sand about 10 to 12 psi, rock about 16. Soft tyres hold more and cut sooner.', why: onTrail },
    { id: 'harder', group: 'grip', name: 'More tyre pressure', action: 'harder', at: [ '[data-hud=slider]' ], touch: 'Slide the pressure to the right', does: 'Pumps the tyres up, slower than the air goes out.', use: 'For hard and fast ground, and against sharp stones.', why: onTrail },

    { id: 'winch', group: 'help', name: 'Winch', action: 'winch', at: [ '[data-act=winch]' ], does: 'Shows every tree, rock and wall in reach. Pick one, then hold to reel in.', use: 'Hook on before you are dug in, and keep the line straight ahead. It turns a car back onto its wheels too.', why: onTrail },
    { id: 'tow', group: 'help', name: 'Tow rope', action: 'towRope', at: [ '[data-act=tow]', '[data-kit=tow]' ], does: 'Asks a driver close to you for a tow. Both have to say yes.', use: 'With friends, when the winch finds nothing to hold on to.', why: inCar },
    { id: 'repair', group: 'help', name: 'Repair kit', action: null, how: 'Tow rope, then Repair', touch: 'Tap the tow rope, then Repair', at: [ '[data-act=tow]', '[data-kit=tow]' ], does: 'Mends a third of the damage. The kit is used up then.', use: 'Stand still for it. Checkpoints mend too.', why: (now) => onTrail(now) ?? still(now) ?? (now.kits > 0 ? now.damage < 0.1 ? 'Nothing to repair' : null : 'No repair kit left') },
    { id: 'refuel', group: 'help', name: 'Spare fuel and tyres', action: 'refuel', at: [ '[data-hud=fuelButton]', '[data-hud=patchButton]' ], does: 'Pours a spare can when the tank is low. With a flat tyre it changes the wheel.', use: 'You have only a few. High revs and wheelspin drink the most.', why: (now) => onTrail(now) ?? (now.needsFuel || now.flats ? null : 'The tank is not low, and no tyre is flat') },
    { id: 'respawn', group: 'help', name: 'Back to the checkpoint', action: 'respawn', at: [ '.trail .close' ], does: 'Ends this try and puts you back.', use: 'The last way out. First the winch, then a friend.' },

    { id: 'camera', group: 'view', name: 'Cameras', action: 'camera', at: [ '[data-act=view]', '[data-kit=view]', '.js-camera-toggle' ], does: 'Far, close, behind the wheels, from above, beside a tyre, over the bonnet, from the seat.', use: 'From above you place the tyres, from the seat you feel the lean.' },
    { id: 'look', group: 'view', name: 'Look around', action: null, how: 'Drag with the left button', touch: 'Draw over the free picture', pad: 'Right stick', at: [], does: 'Turns the camera while you drive on.', use: 'Look at the other side of a crest before you drop in.' },
    { id: 'drone', group: 'view', name: 'Drone', action: 'drone', at: [ '.js-drone-toggle' ], does: 'Lifts the camera high above you.', use: 'To read the way ahead.' },
    { id: 'plane', group: 'view', name: 'Airplane view', action: 'plane', at: [ '[data-plane]' ], does: 'Flies over the whole world.', use: 'To see how the five maps lie together.', why: (now) => now.isOnTrail ? 'Not during an expedition' : null },
    { id: 'map', group: 'view', name: 'Map', action: 'map', at: [ '.js-minimap-trigger' ], touch: 'Tap the small map', does: 'Opens the map with your way, the camps and your friends.', use: 'The small one shows north, the way and the next checkpoint.' },
    { id: 'tilt', group: 'view', name: 'Tilt display', action: 'tilt', at: [ '[data-hud=tilt]' ], does: 'Folds the display of roll and pitch away, and back.', use: 'Orange means: straighten the car before you go on.', why: onTrail },

    { id: 'lights', group: 'extra', name: 'Lights', action: 'lights', at: [ '[data-act=lights]', '[data-kit=lights]' ], does: 'Yellow fog, white fog, high beam, roof, off.', use: 'Fog lights in rain and mist: the high beam only lights the drops.', why: inCar },
    { id: 'hazard', group: 'extra', name: 'Hazard lights', action: 'hazard', at: [ '[data-act=hazard]', '[data-kit=hazard]' ], does: 'All four corners blink.', use: 'So that friends see you when you are stuck.', why: inCar },
    { id: 'horn', group: 'extra', name: 'Horn', action: 'honk', at: [ '[data-act=horn]', '[data-kit=horn]' ], touch: 'Hold', does: 'Sounds as long as you hold it.', use: 'Before a blind crest, and for animals on the way.' },
    { id: 'window', group: 'extra', name: 'Side window', action: 'carWindow', at: [], does: 'Opens and closes it, from the seat.', use: 'You hear water and stones better.', why: inCar },
    { id: 'radio', group: 'extra', name: 'Radio', action: 'radio', at: [ '[data-act=radio]', '[data-kit=radio]' ], does: 'Turns the live radio of the car on and off.', use: 'Its loudness is in the settings.' },
    { id: 'mute', group: 'extra', name: 'All sounds', action: 'mute', at: [], does: 'Turns every sound off and on.', use: '' },

    { id: 'party', group: 'game', name: 'Friends', action: null, how: 'The button at the edge', at: [ '.js-party-trigger' ], does: 'Makes a room or joins one.', use: 'Up to a small convoy on the same trail.' },
    { id: 'photo', group: 'game', name: 'Photo', action: 'photo', at: [ '[data-studio=photo]' ], does: 'Stops the time and gives you the camera.', use: '', why: (now) => now.isTogether ? 'Not in a room with friends' : null },
    { id: 'garage', group: 'game', name: 'Garage', action: 'garage', at: [ '[data-studio=garage]' ], does: 'Your cars, their colours, the bonnet and the cockpit.', use: '', why: (now) => now.isOnTrail ? 'Not during an expedition' : null },
    { id: 'menu', group: 'game', name: 'Menu and settings', action: null, how: 'Esc', pad: 'Start', at: [ '.js-menu-trigger' ], does: 'Settings, controls and this guide.', use: 'Alone the drive stands still meanwhile.' }
]

const KEYS = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Semicolon: ';', Slash: '/', Comma: ',', Period: '.', BracketLeft: '[', BracketRight: ']', Space: 'Space', Escape: 'Esc', ControlLeft: 'Ctrl', ShiftLeft: 'Shift', Enter: 'Enter' }
const PADS = { cross: 'A / cross', circle: 'B / circle', square: 'X / square', triangle: 'Y / triangle', l2: 'LT / L2', r2: 'RT / R2', l1: 'LB / L1', r1: 'RB / R1', l3: 'Left stick pressed', r3: 'Right stick pressed', up: 'Cross up', down: 'Cross down', left: 'Cross left', right: 'Cross right', select: 'View / select', start: 'Menu / start' }

// Out of a real binding what is written on that key: 'Keyboard.KeyW' is W
export const nameKey = (key) =>
{
    const [ device, code ] = key.split('.')
    if(device === 'Gamepad')
        return PADS[code] ?? code
    return KEYS[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ').toUpperCase()
}

/**
 * What to press for it on "mode": 'keys', 'touch' or 'pad'. "bindings": a Map of actions as in Inputs.js, "gears": the own keys of the lever.
 * Null when there is nothing on that device
 */
export const getPress = ({ action, also, how, touch, pad, gear }, mode, bindings, gears = {}) =>
{
    if(mode === 'touch')
        return touch ?? 'Tap'
    if(mode === 'pad' && pad)
        return pad
    const device = mode === 'pad' ? 'Gamepad.' : 'Keyboard.', keys = [ ...new Set([ action, also ].flatMap(name => (name && bindings.get(name)?.keys || []).filter(key => key.startsWith(device)).map(nameKey))) ]
    if(mode === 'keys' && gears[gear])
        keys.unshift(gears[gear])
    return keys.length ? keys.slice(0, 4).join(' or ') : mode === 'keys' ? how ?? null : null
}

// Words that somebody may look for
export const search = (text) =>
{
    const words = text.toLowerCase().split(/\s+/).filter(Boolean)
    return CONTROLS.filter(({ name, does, use, group }) => words.every(word => `${name} ${does} ${use} ${GROUPS[group]}`.toLowerCase().includes(word)))
}
