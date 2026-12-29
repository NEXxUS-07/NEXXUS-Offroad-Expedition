/**
 * What is in front of the player, and so what may be touched. One answer for the keys, the thumbs and everything that is drawn over the picture:
 * see Screens.js and style/screens.styl. The first that is true counts
 */
export const getScreen = ({ isInspecting, studio, isPanelOpen, isArriving, isMending, isResult }) =>
    isInspecting ? 'inspect' : isPanelOpen ? 'panel' : studio === 'garage' || studio === 'offroad' ? 'garage' : studio === 'photo' ? 'photo' : isResult ? 'result' : isArriving ? 'intro' : isMending ? 'repair' : 'drive'

// Nobody drives behind these
export const isStanding = (screen) => [ 'inspect', 'garage', 'photo', 'panel' ].includes(screen)

// All that belongs to the driving, also when a window without a filter of its own is open
export const DRIVING = new Set([ 'forward', 'backward', 'left', 'right', 'boost', 'brake', 'handbrake', 'suspensions', 'suspensionsFront', 'suspensionsBack', 'suspensionsLeft', 'suspensionsRight', 'suspensionsFrontLeft', 'suspensionsFrontRight', 'suspensionsBackLeft', 'suspensionsBackRight', 'gear', 'gearBack', 'gearOn', 'winch', 'towRope', 'lock', 'lights', 'engine', 'refuel', 'softer', 'harder', 'tilt', 'trick', 'bomb', 'respawn', 'camera', 'drone', 'garage', 'photo', 'plane', 'honk', 'radio' ])
