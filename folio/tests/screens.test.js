import test from 'node:test'
import assert from 'node:assert/strict'
import { DRIVING, getScreen, isStanding } from '../sources/data/screens.js'

test('one screen at a time, and nobody drives behind a window', () =>
{
    assert.equal(getScreen({}), 'drive')
    assert.equal(getScreen({ studio: 'offroad' }), 'garage')
    assert.equal(getScreen({ studio: 'garage' }), 'garage')
    assert.equal(getScreen({ studio: 'offroad', isPanelOpen: true }), 'panel', 'The maps lie over the garage')
    assert.equal(getScreen({ studio: 'inspect', isInspecting: true, isPanelOpen: false }), 'inspect')
    assert.equal(getScreen({ isResult: true, isArriving: true }), 'result')
    assert.equal(getScreen({ isArriving: true }), 'intro')
    assert.equal(getScreen({ isMending: true }), 'repair')
    assert.deepEqual([ 'inspect', 'garage', 'photo', 'panel', 'result', 'intro', 'repair', 'drive' ].filter(isStanding), [ 'inspect', 'garage', 'photo', 'panel' ])
    assert.ok([ 'forward', 'backward', 'gear', 'winch', 'towRope' ].every(name => DRIVING.has(name)))
    // Escape, the menu and the sound work everywhere
    assert.ok([ 'close', 'pause', 'mute', 'map' ].every(name => !DRIVING.has(name)))
})
