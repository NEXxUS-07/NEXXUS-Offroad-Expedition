import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanName, getLetters, MOST, readNames } from '../sources/data/carname.js'

test('a name stays as it was written', () =>
{
    for(const name of [ 'Bruno', 'Desert Fox', 'कौशिक', '山の虎', 'محمد', 'Ünal & Söhne', '🦊 Fox 7', '👨‍👩‍👧 crew', 'O\'Neil' ])
        assert.equal(cleanName(name), name.normalize('NFC'))
    assert.equal(cleanName('  two   words '), 'two words')
})

test('never longer than the door', () =>
{
    assert.equal(getLetters(cleanName('W'.repeat(80))).length, MOST)
    assert.equal(cleanName('A' + '\u0301'.repeat(300)), '')
    const family = '👨‍👩‍👧'.repeat(40), name = cleanName(family)
    assert.ok(name.length <= 64 && getLetters(name).every(letter => letter === '👨‍👩‍👧'), 'No half of an emoji')
})

test('nothing hidden, no other direction, no lines', () =>
{
    assert.equal(cleanName('ab\u202ecd\u2066\u200b\n\t\u0000e'), 'abcd e')
    for(const bad of [ null, undefined, 7, {}, [], '', '   ', '\u200d\u200d', '\u202e', '\u0301', '\ud800' ])
        assert.equal(cleanName(bad), '', JSON.stringify(bad))
    // Only text: what looks like a tag stays harmless letters
    assert.equal(cleanName('<b>hi</b>'), '<b>hi</b>')
})

test('from the memory: for each car, and an old one has none', () =>
{
    const cars = [ 'ridge', 's70' ]
    assert.deepEqual(readNames(undefined, cars), {})
    assert.deepEqual(readNames('x', cars), {})
    assert.deepEqual(readNames({ ridge: ' Rex ', s70: 5, other: 'no', __proto__: { s70: 'no' } }, cars), { ridge: 'Rex' }, 'Only known cars')
})
