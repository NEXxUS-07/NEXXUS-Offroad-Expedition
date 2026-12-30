import test from 'node:test'
import assert from 'node:assert/strict'
import { ENDINGS, FILM, addDrive, getCare, getEnding, getScene, readBook } from '../sources/data/signal.js'

const drive = { isDelivered: true, crew: 'saved', care: 0.9, friends: 0 }

test('Five endings, each by what was decided and done', () =>
{
    assert.equal(Object.keys(ENDINGS).length, 5)
    assert.equal(getEnding(drive), 'guardian')
    assert.equal(getEnding({ ...drive, care: 0.4 }), 'signal', 'The case took too many hits')
    assert.equal(getEnding({ ...drive, crew: 'unmet' }), 'signal')
    assert.equal(getEnding({ ...drive, crew: 'left' }), 'broken', 'They were seen and left behind')
    assert.equal(getEnding({ ...drive, crew: 'left', friends: 2 }), 'broken', 'Friends do not make that good')
    assert.equal(getEnding({ ...drive, isDelivered: false }), 'silent')
    assert.equal(getEnding({ ...drive, care: 0 }), 'silent', 'A case that is broken brings nobody on the air')
    assert.equal(getEnding({ ...drive, friends: 1 }), 'together')
    assert.equal(getEnding({ ...drive, friends: 1, care: 0.4 }), 'signal')
    // Every one can be reached, and what is missing is no crash
    assert.equal(getEnding({}), 'silent')
})

test('The care of the case: only what hits it while it is on board', () =>
{
    assert.equal(getCare({ hurt: 0, drowned: 0, rolls: 0 }), 1)
    assert.ok(getCare({ hurt: 0.3 }) >= 0.6, 'A few bumps are no lost case')
    assert.ok(getCare({ hurt: 1 }) < 0.6)
    assert.equal(getCare({ hurt: 5, drowned: 99, rolls: 9 }), 0)
    assert.equal(getCare({ hurt: NaN }), 1)
})

test('The closing scene: 45 to 75 seconds, in order, the voice only when somebody can hear it', () =>
{
    for(const name of Object.keys(ENDINGS))
    {
        const { seconds, steps } = getScene(name)
        assert.ok(seconds >= 45 && seconds <= 75, `${name}: ${seconds}`)
        assert.ok(steps.every(({ at }, i) => at < seconds - 2 && (!i || at >= steps[i - 1].at)))
        const lines = steps.filter(({ line }) => line)
        assert.ok(lines.every(({ at, line }, i) => (lines[i + 1]?.at ?? seconds) - at >= Math.max(2, line.length / 17)), `${name}: time to read every line`)
        const isHeard = lines.some(({ line }) => line.includes('can anyone hear us?'))
        assert.equal(isHeard, name !== 'silent')
        assert.equal(steps.some(({ event }) => event === 'lights'), name !== 'silent')
        assert.equal(steps.some(({ event }) => event === 'helicopters'), [ 'guardian', 'together', 'signal' ].includes(name))
    }
    assert.ok(FILM.quote[0].includes('kilometres') && FILM.quote[1].includes('lives saved'))
})

test('The book: rewards once, records only better, old and broken saves', () =>
{
    let { book, news } = addDrive(readBook(null), { id: 'a', ending: 'guardian', isWhole: true, crew: 'saved', winches: 5, hurt: 0.2, fuel: 60, time: 2000 })
    assert.deepEqual(news.sort(), [ 'badge', 'decal', 'guardian', 'thanks' ])
    assert.deepEqual([ book.rescues, book.drives, book.best.hurt, book.best.fuel, book.best.time ], [ 1, 1, 0.2, 60, 2000 ])
    // The same drive again: a reload, a reconnect, a checkpoint
    const again = addDrive(readBook(JSON.parse(JSON.stringify(book))), { id: 'a', ending: 'guardian', isWhole: true, crew: 'saved', winches: 5, hurt: 0, fuel: 1, time: 1 })
    assert.deepEqual([ again.news, again.book ], [ [], book ])
    const other = addDrive(book, { id: 'b', ending: 'signal', isWhole: true, crew: 'unmet', winches: 9, hurt: 0.4, fuel: 50, time: 2500 })
    assert.deepEqual([ other.news, other.book.rescues, other.book.drives, other.book.winches, other.book.best.hurt, other.book.best.fuel ], [ [], 1, 2, 14, 0.2, 50 ])
    assert.deepEqual(Object.keys(other.book.endings).sort(), [ 'guardian', 'signal' ])
    // Part of the way is no record
    assert.equal(addDrive(readBook(null), { id: 'c', ending: 'signal', isWhole: false, time: 10 }).book.best.time, null)
    // Silent mountain: no badge for a case that stayed below
    assert.deepEqual(addDrive(readBook(null), { id: 'd', ending: 'silent', isWhole: true, time: 10 }).news, [])
    for(const wrong of [ undefined, 5, 'x', [], { endings: 7, best: null, ids: 'no', rescues: 'NaN' } ])
        assert.deepEqual(readBook(wrong), readBook(null))
})
