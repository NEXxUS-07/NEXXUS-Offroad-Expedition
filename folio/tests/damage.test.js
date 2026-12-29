import assert from 'node:assert/strict'
import test from 'node:test'
import { DamageNews, getRise, LASTS } from '../sources/data/damage.js'

test('the rise is what was measured, small ones too', () =>
{
    assert.equal(getRise(0.12, 0.13), '+1%')
    assert.equal(getRise(0.12, 0.145), '+2.5%')
    assert.equal(getRise(0.12, 0.124), '+0.4%')
    assert.equal(getRise(0.5, 0.50001), '+0.1%')
    assert.equal(getRise(0.98, 1), '+2%')
})

test('blows after each other are one, counted once', () =>
{
    const news = new DamageNews()
    assert.equal(news.hit(1, 0.12, 0.14), true)
    news.hit(1.1, 0.14, 0.15)
    news.hit(1.8, 0.15, 0.19)
    assert.equal(news.shown.value, '+7%')
    // Over a second after the last of them, not before
    assert.equal(news.update(1.8 + LASTS - 0.01), false)
    assert.equal(news.update(1.8 + LASTS + 0.01), true)
    assert.equal(news.shown, null)
    assert.ok(LASTS < 1)
    news.hit(3, 0.19, 0.2)
    assert.equal(news.shown.value, '+1%')
})

test('no rise, no sign: a graze, a repair, a car as it was kept', () =>
{
    const news = new DamageNews()
    assert.equal(news.hit(1, 0.3, 0.3), false)
    assert.equal(news.hit(1, 0.3, 0), false)
    assert.equal(news.hit(1, NaN, 0.2), false)
    assert.equal(news.shown, null)
})
