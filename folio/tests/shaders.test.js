import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

// A shader that asks for a name nobody imported fails alone and in silence: the light between the trees of Japan was never drawn
test('every file imports the parts of a shader that it uses', () =>
{
    const names = [ 'vec2', 'vec3', 'vec4', 'float', 'mix', 'smoothstep', 'texture', 'positionWorld', 'uniform', 'uv', 'attribute', 'clamp', 'normalWorld' ], missing = []
    for(const file of fs.readdirSync(new URL('../sources/Game/', import.meta.url), { recursive: true }).filter(name => name.endsWith('.js')))
    {
        const text = fs.readFileSync(new URL(`../sources/Game/${file}`, import.meta.url), 'utf8'), own = new Set([ ...text.matchAll(/import \{([^}]*)\} from '([^']*)'/g) ].flatMap(([ , list ]) => list.split(',').map(name => name.trim().split(' as ').at(- 1))))
        if(!/from 'three\/tsl'/.test(text))
            continue
        const code = text.replace(/import [^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '').replace(/`[\s\S]*?`/g, '')
        for(const name of names)
            if(new RegExp(`(?<![\\w.'$])${name}\\(`).test(code) && !own.has(name) && !new RegExp(`(const|let|function|,|\\{|\\()\\s*${name}\\b(?!\\()|function ${name}\\b`).test(code))
                missing.push(`${file}: ${name}`)
    }
    assert.deepEqual(missing, [])
})
