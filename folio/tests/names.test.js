import test from 'node:test'
import assert from 'node:assert/strict'
import { CARS, VEHICLES } from '../sources/data/cars.js'
import { GRAPHICS } from '../sources/data/graphics.js'
import { readFileSync } from 'node:fs'

// Node wants another way of writing an import of JSON than the build does
const read = (name) => readFileSync(new URL(`../sources/data/${name}`, import.meta.url), 'utf8')
const offroad = read('offroad.js').replace(/^import (\w+) from '\.\/(\w+\.json)'$/gm, (_, name, file) => `const ${name} = ${read(file)}`)
    .replace(/from '(\.\/[^']+)'/g, (_, file) => `from '${new URL(`../sources/data/${file}`, import.meta.url)}'`)
const { MAPS, MODES } = await import(`data:text/javascript;base64,${Buffer.from(offroad).toString('base64')}`)

// A save that said "__proto__" for the car let no trail start any more
test('A name out of a save, a link or a message is one of the list, or none', () =>
{
    for(const list of [ CARS, VEHICLES, MAPS, MODES, GRAPHICS ])
        for(const name of [ '__proto__', 'constructor', 'toString', 'hasOwnProperty', '' ])
            assert.ok(!list[name] && !(name in list), name)
})
