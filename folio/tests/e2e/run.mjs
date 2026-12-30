// npm run test:game                        every ordinary section, two browsers at a time
// npm run test:game -- map memory          only sections with these words, KEEP=1 uses the last test build, JOBS=1 one browser at a time
// npm run test:game -- --shard friends     one list of shards.mjs, as a job of GitHub does
// npm run test:game -- --release           the long ones before a release, "round", "shore" or "twenty" for a part of them
// npm run test:game -- --plan              the shards and how long they take
// npm run test:game -- --list map memory   only the names of what would run
// Whoever asks for nothing that is there gets an error. What a failed section left is in folio/failures, see failures.mjs
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { SECTIONS } from './sections.mjs'
import { describe, saveTraces } from './kit.mjs'
import { forget, getError, getShort, isSaved, save } from './failures.mjs'
import { getSeconds, isCrowded, LANES, pick, SHARDS } from './shards.mjs'

const here = path.dirname(new URL(import.meta.url).pathname), folio = path.join(here, '../..'), words = process.argv.slice(2)
if(words[0] === '--one')
{
    const start = Date.now(), [ , name ] = words, getTime = () => ((Date.now() - start) / 1000).toFixed(0)
    if(!Object.hasOwn(SECTIONS, name ?? ''))
    {
        console.log(`FAIL  No section "${name ?? ''}"`)
        process.exit(1)
    }
    forget(name)
    let isOver = false
    const fail = async (error) =>
    {
        // Only the first one counts, the others follow from it
        if(isOver)
            return
        isOver = true
        const seconds = Number(getTime()), { BUILD = null, SLOW = null, GITHUB_SHA = null, SHARD = null } = process.env, what = await describe().catch(error => ({ unknown: error.message }))
        const file = save(name, { started: new Date(start).toISOString(), failed: new Date(start + seconds * 1000).toISOString(), seconds, shard: SHARD, build: BUILD, slow: SLOW, commit: GITHUB_SHA, error: getError(error), ...what })
        console.log(`FAIL  ${name}  ${seconds} s\n      ${getShort(error)}\n      All of it: ${file}`)
        await saveTraces(name)
        process.exit(1)
    }
    // Outside of what the section waits for, as while a file is handed out: Node.js would end without a word about the page
    process.on('uncaughtException', fail)
    try
    {
        const kit = await SECTIONS[name](), { problems, note } = kit
        if(problems.length)
            throw Object.assign(new Error(`${problems.length} problems\n      ${[ ...new Set(problems) ].join('\n      ')}`), { problems })
        await kit.browser.close()
        // Still being written down
        if(!isOver)
        {
            console.log(`ok    ${name}  ${getTime()} s${note ? `\n      ${note}` : ''}`)
            process.exit(0)
        }
    }
    catch(error) { await fail(error) }
    // The one that failed first ends this
    await new Promise(() => {})
}
if(words[0] === '--plan')
{
    for(const [ name, shard ] of Object.entries(SHARDS))
        console.log(`${name.padEnd(10)} ${String(Object.keys(shard).length).padStart(3)} sections  ${(getSeconds(shard) / 60).toFixed(1).padStart(5)} min`)
    process.exit(0)
}
const isList = words[0] === '--list'
let names
try { names = pick(isList ? words.slice(1) : words, Object.keys(SECTIONS)) }
catch(error)
{
    console.log(`FAIL  ${error.message}`)
    process.exit(1)
}
console.log(`${names.length} sections${isList ? `\n${names.join('\n')}` : ''}`)
if(isList)
    process.exit(0)
if(!process.env.KEEP || !fs.existsSync(path.join(folio, 'dist-test/index.html')))
    execFileSync('npx', [ 'vite', 'build', '--outDir', '../dist-test', '--logLevel', 'error' ], { cwd: folio, stdio: 'inherit', env: { ...process.env, VITE_GAME_PUBLIC: '1' } })
const failed = [], results = {}, started = new Date().toISOString(), SHARD = words[0] === '--shard' ? words[1] : null
// Two or three players are two or three browsers: those come last, one after the other
const crowded = names.filter(isCrowded), others = names.filter(name => !isCrowded(name))
const next = async (names) =>
{
    for(let name; name = names.shift();)
    {
        const start = Date.now(), [ code, signal ] = await new Promise(resolve =>
        {
            const child = spawn(process.execPath, [ path.join(here, 'run.mjs'), '--one', name ], { stdio: [ 'ignore', 'inherit', 'inherit' ], env: { ...process.env, ...SHARD && { SHARD } } })
            child.on('exit', (...how) => { resolve(how) })
        }), seconds = Math.round((Date.now() - start) / 1000)
        results[name] = { isGood: code === 0, seconds }
        if(code === 0)
            continue
        failed.push(name)
        // It ended before it could say anything
        if(!isSaved(name))
            console.log(`FAIL  ${name}  ${seconds} s\n      The test itself ended: ${JSON.stringify({ code, signal })}. ${save(name, { started: new Date(start).toISOString(), seconds, shard: SHARD, error: { message: 'The test itself ended', code, signal } })}`)
    }
}
await Promise.all(Array.from({ length: Number(process.env.JOBS) || LANES }, () => next(others)))
await next(crowded)
// Everything that was asked for, and how long it took: the numbers for shards.mjs
save('all sections', { started, asked: words, shard: SHARD, failed, results })
console.log(failed.length ? `${failed.length} of ${names.length} failed: ${failed.join(', ')}` : `All ${names.length} passed`)
process.exit(failed.length ? 1 : 0)
