// What is known about a section that failed, whole, as JSON in folio/failures. The terminal only gets a few words of it
import fs from 'node:fs'
import path from 'node:path'
import { inspect } from 'node:util'

export const getFolder = () => process.env.FAILURES ?? path.join(path.dirname(new URL(import.meta.url).pathname), '../../failures')
export const getName = (section) => section.replace(/\W+/g, '-')
const getFile = (section) => path.join(getFolder(), `${getName(section)}.json`)

// JSON loses what a check is often about: nothing, no number, endless
const keep = (key, value) => value === undefined ? 'undefined' : typeof value === 'number' && !Number.isFinite(value) ? String(value) : typeof value === 'bigint' ? `${value}n` : typeof value === 'function' ? '[function]' : value instanceof Map ? { map: [ ...value ] } : value instanceof Set ? { set: [ ...value ] } : value instanceof RegExp ? String(value) : value
export const toText = (value) =>
{
    try { return JSON.stringify(value, keep, 2) }
    // In circles
    catch { return JSON.stringify(inspect(value, { depth: null, maxArrayLength: null, maxStringLength: null }), null, 2) }
}

export const getError = (error) =>
{
    if(!(error instanceof Error))
        return { message: String(error) }
    const { name, message, stack, code, operator, cause } = error
    // An assertion has both sides whole, its message only the first lines of them
    return { name, message, stack, code, ...'expected' in error && { operator, expected: error.expected, actual: error.actual }, ...cause && { cause: getError(cause) }, ...error.errors && { errors: error.errors.map(getError) } }
}

// The place in the tests, for the terminal
export const getPlace = (error) => /tests\/e2e\/((?!run\.mjs|kit\.mjs)[\w-]+\.mjs:\d+)/.exec(error?.stack ?? '')?.[1] ?? ''

export const getShort = (error) => `${getPlace(error)}  ${String(error?.message ?? error).split('\n').filter(line => line.trim()).slice(0, 30).join(' | ').slice(0, 2500)}`.trim()

export const save = (section, what) =>
{
    fs.mkdirSync(getFolder(), { recursive: true })
    let text
    // One value in circles must not cost the others
    try { text = JSON.stringify({ section, ...what }, keep, 2) }
    catch { text = `{\n${Object.entries({ section, ...what }).map(([ key, value ]) => `${JSON.stringify(key)}: ${toText(value)}`).join(',\n')}\n}` }
    fs.writeFileSync(getFile(section), text)
    return path.relative(process.cwd(), getFile(section))
}

// That of an earlier run says nothing about this one
export const forget = (section) => { fs.rmSync(getFile(section), { force: true }) }
export const isSaved = (section) => fs.existsSync(getFile(section))
