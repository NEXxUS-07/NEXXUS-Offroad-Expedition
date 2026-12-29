export const MOST = 14                  // Letters as they are seen: a flag or an accent counts with its letter
const LONG = 64                         // Of the whole text as it is stored and sent
const PER_LETTER = 11                   // Units of one of them: a family with skin tones has this many, towers of accents have more

// Line ends, tabs and what is not seen or turns the direction of the letters around. Joiners inside of an emoji stay
const HIDDEN = /[\p{Cc}\p{Cs}\p{Co}\p{Zl}\p{Zp}\u00ad\u061c\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff\ufff9-\ufffc]/gu

export const getLetters = (text) => typeof Intl !== 'undefined' && Intl.Segmenter ? [ ...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text) ].map(({ segment }) => segment) : [ ...text ]

/**
 * The name on the doors, from the keyboard, the memory or another player: always plain text, of a length that fits. Nothing readable is ''
 */
export const cleanName = (value) =>
{
    if(typeof value !== 'string')
        return ''
    const text = value.slice(0, 400).normalize('NFC').replace(/\s+/g, ' ').replace(HIDDEN, '').trim(), letters = []
    let long = 0
    for(const letter of getLetters(text))
    {
        if(letter.length > PER_LETTER)
            continue
        if(letters.length === MOST || long + letter.length > LONG)
            break
        letters.push(letter)
        long += letter.length
    }
    const name = letters.join('').trim()
    // Only joiners and accents, on nothing
    return /[\p{L}\p{N}\p{P}\p{S}]/u.test(name) ? name : ''
}

// One for each car. Old memories have none
export const readNames = (saved, cars) => Object.fromEntries(cars.flatMap((car) => { const name = cleanName(saved?.[car]); return name ? [ [ car, name ] ] : [] }))
