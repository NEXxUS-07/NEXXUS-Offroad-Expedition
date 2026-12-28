import restart from 'vite-plugin-restart'
import wasm from 'vite-plugin-wasm'

// Diagnostics tell which file a callback of each image belongs to. Its name is gone in the built files, so it is written behind the order:
// events.on('tick', () => {}, 14) becomes events.on('tick', () => {}, 14, 'Trees')
export const owners = () => ({
    name: 'tick-owners',
    transform(code, id)
    {
        const name = /sources\/Game\/.*?([^/]+)\.js$/.exec(id)?.[1]
        if(!name || !code.includes(".on('tick'"))
            return null
        const places = []
        const walk = (node) =>
        {
            if(!node || typeof node !== 'object')
                return
            if(Array.isArray(node))
                return node.forEach(walk)
            if(node.type === 'CallExpression' && node.callee.property?.name === 'on' && node.arguments[0]?.value === 'tick' && node.arguments.length < 4)
                places.push([ node.arguments.at(- 1).end, `${node.arguments.length < 3 ? ', undefined' : ''}, '${name}'` ])
            for(const key in node)
                key !== 'parent' && walk(node[key])
        }
        walk(this.parse(code))
        for(const [ at, text ] of places.sort((a, b) => b[0] - a[0]))
            code = code.slice(0, at) + text + code.slice(at)
        return { code, map: null }
    }
})

// Static files live in ../world and are served from /world on the site.
export default ({ command }) => ({
    root: 'sources/',
    envDir: '../',
    publicDir: command === 'serve' ? '../../world/' : false,
    base: './',
    server: { host: true, port: 3222 },
    build: { outDir: '../dist', emptyOutDir: true, sourcemap: false },
    plugins: [ owners(), wasm(), restart({ restart: [ '../../world/**' ] }) ]
})
