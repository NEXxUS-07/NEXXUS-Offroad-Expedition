/**
 * The eighty core cases: five maps, four cars, day and night, dry and the weather of the map. BUILD=folder node tests/e2e/matrix.mjs out.csv [map,map]
 * Each is driven 130 m by its own pedals and wheel at the 9 km/h that rocks ask for, with damage, fuel and dangers as they are. Then one image of the
 * game itself, without what lies over it: it has to show something, the weather has to be there, and by night it has to be darker than by day
 * Cases in the file with a PASS are not driven again. Painted by the processor: these are no pictures a second of a real device
 */
import fs from 'node:fs'
import { open } from './kit.mjs'

const [ file = 'matrix.csv', only = 'peak,amazon,safari,redrock,japan,deadzone' ] = process.argv.slice(2), CARS = [ 'ridge', 's70', 'runner', 's79' ]
const LOCAL = { peak: { snow: 0.6, rain: 0, dust: 0 }, amazon: { snow: 0, rain: 0.8, dust: 0 }, safari: { snow: 0, rain: 0, dust: 0.5 }, redrock: { snow: 0, rain: 0, dust: 0.7 }, japan: { snow: 0, rain: 0.8, dust: 0 }, deadzone: { snow: 0, rain: 0.8, dust: 0 } }
const AT = { peak: 420, amazon: 200, safari: 600, redrock: 700, japan: 420, deadzone: 700 }
const done = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(line => /,PASS,/.test(line)) : []
fs.writeFileSync(file, [ 'map,vehicle,time,condition,input,camera,result,evidence', ...done ].join('\n') + '\n')
let failed = 0
for(const map of only.split(','))
{
    const bright = {}
    let i = 0
    for(const car of CARS) for(const isNight of [ false, true ]) for(const isLocal of [ false, true ])
    {
        // Cameras and ways to steer take turns, so that each car has them all
        const camera = i++ % 2 ? 'interior' : 'far', name = [ map, car, isNight ? 'night' : 'day', isLocal ? 'local weather' : 'dry' ].join()
        if(done.some(line => line.startsWith(`${name},`)))
            continue
        // A page of its own for each: the clock of the game stands once a check holds it
        const kit = await open({ width: 480, height: 270, isDrawn: true }), { run, page, problems } = kit
        let line = ''
        try
        {
            await kit.trail(map, { car, isNight, seed: 7 + i })
            const told = await run(({ at, local, camera, map }) =>
            {
                const { trail, biomes: { fronts } } = game.world, vehicle = game.physicalVehicle, { chase } = game.view
                test.hold()
                fronts.forced = { rain: 0, snow: 0, dust: 0, mist: 0, wind: 0.3, cloud: 0.3, drift: 0, ...local, name: local ? 'storm' : 'fair' }
                if(map === 'japan' || map === 'deadzone')
                    trail.hazards.storm = local ? 0.8 : 0
                trail.metres = trail.run.keep = at
                trail.index = Math.floor(at / 3)
                trail.put(trail.getPlace(at, 0))
                test.go(1.5)
                for(let n = 0; n < 14 && chase.carView !== camera; n++)
                    chase.toggle()
                const fuel = trail.fuel, begun = trail.metres
                let least = 1, top = 0, isReal = true, seconds = 0
                for(; seconds < 90 && trail.metres - begun < 130; seconds += 0.1)
                {
                    const { position: p, forward: f } = vehicle, aim = trail.getPlace(trail.metres + 5.5), off = Math.atan2(- (aim.z - p.z), aim.x - p.x) - Math.atan2(- f.z, f.x)
                    test.pads = { steer: Math.max(- 1, Math.min(1, Math.atan2(Math.sin(off), Math.cos(off)) * 2.2)), go: vehicle.forwardSpeed > 2.5 ? 0 : 0.8 }
                    test.go(0.1)
                    least = Math.min(least, vehicle.upward.y)
                    top = Math.max(top, vehicle.forwardSpeed)
                    isReal &&= Number.isFinite(p.x + p.y + p.z)
                }
                test.pads = {}
                game.overlay.mesh.visible = false
                const { renderer } = game.rendering, small = new OffscreenCanvas(64, 36).getContext('2d'), list = []
                for(let n = 0; n < 4; n++)
                {
                    renderer._nodes.nodeFrame.update()
                    renderer.info.frame = renderer._nodes.nodeFrame.frameId
                    game.rendering.render()
                }
                small.drawImage(renderer.domElement, 0, 0, 64, 36)
                const { data } = small.getImageData(0, 0, 64, 36)
                for(let n = 0; n < data.length; n += 4)
                    list.push((data[n] + data[n + 1] + data[n + 2]) / 3)
                const mean = list.reduce((a, b) => a + b) / list.length, spread = Math.sqrt(list.reduce((a, b) => a + (b - mean) ** 2, 0) / list.length)
                return { metres: trail.metres - begun, seconds, least, top, isReal, mean, spread, image: renderer.domElement.toDataURL('image/jpeg', 0.7), fuel: fuel - trail.fuel, damage: trail.damage, state: trail.run.state, view: chase.carView, dark: trail.dark, sky: map === 'japan' ? trail.hazards.rain : Math.max(fronts.sky.rain, fronts.sky.snow, fronts.sky.dust) }
            }, { at: AT[map], local: isLocal ? LOCAL[map] : null, camera, map })
            if(!isNight)
                bright[`${car} ${camera}`] = told.mean
            const wrong = [ !told.isReal && 'not a number', told.metres < 125 && 'did not get there', told.least < 0.5 && 'tipped over', told.state !== 'running' && told.state, told.fuel <= 0 && 'no fuel used', told.spread < 6 && 'empty image', isLocal !== told.sky > 0.2 && `weather ${told.sky}`, isNight !== told.dark > 0.9 && 'wrong light', isNight && bright[`${car} ${camera}`] && told.mean > bright[`${car} ${camera}`] * 0.85 && 'night as bright as day', problems.length && problems[0] ].filter(Boolean)
            failed += wrong.length ? 1 : 0
            line = `${name},pads,${told.view},${wrong.length ? 'FAIL' : 'PASS'},"${wrong.join('; ').replaceAll('"', "'")}${wrong.length ? '; ' : ''}${told.metres.toFixed(0)} m, top ${(told.top * 3.6).toFixed(0)} km/h, damage ${told.damage.toFixed(3)}, upright ${told.least.toFixed(2)}, ${told.seconds.toFixed(0)} s, weather ${told.sky.toFixed(1)}, image ${told.mean.toFixed(0)}/${told.spread.toFixed(0)}"`
            fs.writeFileSync(`${file}-${name.replaceAll(/[, ]/g, '-')}.jpg`, Buffer.from(told.image.split(',')[1], 'base64'))
        }
        catch(error) { failed++; line = `${name},pads,${camera},FAIL,"${error.message.slice(0, 200).replaceAll(/["\n]/g, ' ')}"` }
        fs.appendFileSync(file, `${line}\n`)
        console.log(line)
        await kit.browser.close()
    }
}
process.exit(failed ? 1 : 0)
