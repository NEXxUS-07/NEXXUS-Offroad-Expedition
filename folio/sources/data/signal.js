/**
 * The Last Signal, the story of the Japan Expedition: how it can end, what is seen and heard then, and what is kept of it. Only numbers and
 * words. The people and places are in Worlds/Relay.js, the film is in Worlds/Dawn.js.
 * How it ends depends on what was done: the case, the crew in the old railway, and who came along. Nothing is drawn by lot
 */
export const ENDINGS = {
    guardian: { title: 'Guardian of the Mountain', text: 'The case came up whole, the crew came home, and the valley is on the air.' },
    signal: { title: 'The Last Signal', text: 'The valley is on the air again.' },
    broken: { title: 'Broken Promise', text: 'The valley is on the air. The crew in the old railway waited for you.' },
    silent: { title: 'Silent Mountain', text: 'You reached the clouds. The relay has nothing to run on.' },
    together: { title: 'Together We Rise', text: 'Nobody came up alone, and nobody stayed behind.' }
}

export const FILM = { quote: [ 'Some journeys are measured in kilometres.', 'Others are measured in lives saved.' ] }
const WHOLE = 0.6                        // Care of the case from which on it counts as brought up whole
const clamp = (value) => Math.min(1, Math.max(0, value)), finite = (value, other = 0) => Number.isFinite(value) ? value : other

// 1 is untouched, 0 is broken. "hurt": what the car took with the case on board, "drowned": seconds under water, "rolls": times on the roof
export const getCare = ({ hurt = 0, drowned = 0, rolls = 0 } = {}) => clamp(1 - finite(hurt) * 0.6 - finite(drowned) * 0.03 - finite(rolls) * 0.15)

// "crew": 'saved', 'left' (seen, spoken to, and driven away from) or 'unmet'. "friends": others who came to the top
export const getEnding = ({ isDelivered = false, crew = 'unmet', care = 1, friends = 0 } = {}) =>
{
    if(!isDelivered || care <= 0)
        return 'silent'
    if(crew === 'left')
        return 'broken'
    if(crew !== 'saved' || care < WHOLE)
        return 'signal'
    return friends > 0 ? 'together' : 'guardian'
}

/**
 * The closing scene: { at, line, event }. Events are seen: "lamp" the headlights on the tower, "carry" the driver with the case, "static",
 * "lights" of the transmitter, "valley", "helicopters", "clear" the clouds, "sunrise", "back" the camera goes away, "quote"
 */
export const getScene = (ending) =>
{
    if(ending === 'silent')
        return { seconds: 46, steps: [
            { at: 0, event: 'lamp' }, { at: 2, line: 'The tower stands dark.' }, { at: 8, event: 'static', line: 'Haru: without the case it is only a tower.' }, { at: 15, line: 'Haru: they are still waiting down there.' },
            { at: 22, event: 'back', line: 'The road back is open. The case is, too.' }, { at: 33, event: 'quote' }
        ] }
    const isWarm = ending !== 'broken', last = { guardian: 'Haru: the mountain has a guardian again.', together: 'Haru: you came up together. So will they.', signal: 'Emi: the whole valley hears you.', broken: 'Emi: we hear you … did you see the crew?' }[ending]
    return { seconds: 62, steps: [
        { at: 0, event: 'lamp' }, { at: 1.5, line: 'The tower stands dark. The case is heavy.' }, { at: 5, event: 'carry' }, { at: 13, event: 'connect', line: 'Haru: both clamps. Now wait …' }, { at: 17, event: 'static' },
        { at: 20, line: 'A child: “Hello… can anyone hear us?”' }, { at: 25, line: '“I hear you. You’re not alone anymore.”' }, { at: 29, event: 'lights' }, { at: 32, event: 'valley', line: last },
        ...isWarm ? [ { at: 37, event: 'helicopters' } ] : [], { at: 40, event: 'clear' }, { at: 44, event: 'sunrise' }, { at: 46, event: 'back' }, { at: 51, event: 'quote' }
    ] }
}

/**
 * What is kept: { drives, rescues, winches, endings: { name: times }, best: { time, hurt, fuel }, gifts, ids }. "ids" are the last drives that
 * were counted, so that none counts twice
 */
const count = (value) => Math.max(0, Math.floor(finite(value))), least = (value) => Number.isFinite(value) && value >= 0 ? value : null
export const readBook = (saved) =>
{
    const { drives, rescues, winches, endings, best, gifts, ids } = saved && typeof saved === 'object' ? saved : {}, known = [ 'badge', 'decal', 'guardian', 'thanks' ]
    return {
        drives: count(drives), rescues: count(rescues), winches: count(winches),
        endings: Object.fromEntries(Object.keys(ENDINGS).map(name => [ name, count(endings?.[name]) ]).filter(([ , times ]) => times)),
        best: { time: least(best?.time), hurt: least(best?.hurt), fuel: least(best?.fuel) },
        gifts: Array.isArray(gifts) ? known.filter(name => gifts.includes(name)) : [], ids: Array.isArray(ids) ? ids.filter(id => typeof id === 'string').slice(- 12) : []
    }
}

// "isWhole": from the village to the clouds. Gives the new book and what is new in it
export const addDrive = (book, { id, ending, isWhole = false, crew, winches = 0, hurt = 0, fuel = 0, time = 0 }) =>
{
    if(!Object.hasOwn(ENDINGS, ending) || book.ids.includes(id))
        return { book, news: [] }
    const isOnAir = ending !== 'silent', isSaved = crew === 'saved', better = (old, now) => old === null || now < old ? now : old
    const gifts = [ isOnAir && isWhole && 'badge', isOnAir && isWhole && isSaved && 'decal', [ 'guardian', 'together' ].includes(ending) && 'guardian', isSaved && 'thanks' ].filter(name => name && !book.gifts.includes(name))
    return { news: gifts, book: {
        drives: book.drives + 1, rescues: book.rescues + (isSaved ? 1 : 0), winches: book.winches + count(winches), endings: { ...book.endings, [ending]: (book.endings[ending] ?? 0) + 1 },
        best: isWhole && isOnAir ? { time: better(book.best.time, time), hurt: better(book.best.hurt, hurt), fuel: better(book.best.fuel, fuel) } : book.best,
        gifts: [ ...book.gifts, ...gifts ], ids: [ ...book.ids, id ].slice(- 12)
    } }
}

/**
 * The story of one drive, kept with its seat (data/seat.js): "id" counts it once, "isCase" and "isCrew" are who is on board
 */
export const newStory = (isWhole = false, id = Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 6)).join('')) => ({ id, isWhole, isCase: false, isCrew: false, crew: 'unmet', hurt: 0, drowned: 0, rolls: 0 })
export const readStory = (saved) =>
{
    if(!saved || typeof saved.id !== 'string' || !/^[a-z0-9]{4,24}$/.test(saved.id))
        return null
    const number = (value) => Math.min(99, Math.max(0, finite(value)))
    return { id: saved.id, isWhole: saved.isWhole === true, isCase: saved.isCase === true, isCrew: saved.isCrew === true, crew: [ 'saved', 'left' ].includes(saved.crew) ? saved.crew : 'unmet', hurt: number(saved.hurt), drowned: number(saved.drowned), rolls: number(saved.rolls) }
}
