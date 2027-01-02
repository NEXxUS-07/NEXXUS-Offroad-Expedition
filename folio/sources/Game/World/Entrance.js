import { Game } from '../Game.js'

const MAPS = [ 'peak', 'amazon', 'safari', 'redrock', 'japan', 'deadzone' ]
const AWAY = 2              // Seconds without a drive: whoever comes then really comes in, and does not only start again
const LOUD = 0.42
const LATE = 4              // Seconds. A file that needs longer stays silent this time

/**
 * What is heard once on the way into a map: scripts/expedition.py. Loaded at the first entry, never before
 */
export class Entrance
{
    constructor()
    {
        this.game = Game.getInstance()
        this.items = Object.fromEntries(MAPS.map(name => [ name, this.game.audio.register({ group: `entrance-${name}`, path: `sounds/entrances/${name}.mp3`, preload: false, volume: LOUD, antiSpam: 1, onPlaying: (item) =>
        {
            // Called for every sound all the time. Before it is loaded each "stop" would only wait in a line
            if(!item.playing || !item.howl.playing())
                return
            // Left on the way in: it dies away
            item.volume = this.map === name ? LOUD : Math.max(0, item.volume - this.game.ticker.delta)
            item.volume || item.howl.stop()
        } }) ]))
        this.map = null
        this.away = 0
        this.count = 0
    }

    play(map)
    {
        const item = this.items[map]
        this.away = 0
        if(!item || this.map === map)
            return
        this.map = map
        const { howl } = item, asked = this.game.ticker.elapsed, go = () =>
        {
            if(this.map !== map || document.hidden || this.game.ticker.elapsed - asked > LATE)
                return
            this.count++
            item.volume = LOUD
            item.play()
        }
        if(howl.state() === 'loaded')
            return go()
        howl.once('load', go)
        item.loaded = true
        howl.load()
    }

    update(run)
    {
        this.away = run ? 0 : this.away + this.game.ticker.delta
        if(this.away > AWAY)
            this.map = null
    }
}
