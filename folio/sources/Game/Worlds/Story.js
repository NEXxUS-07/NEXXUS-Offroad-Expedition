import { Player } from '../Player.js'
import { clamp } from '../utilities/maths.js'
import { Jobs } from './Jobs.js'

const SCENE = 15

/**
 * Missions that tell a story: somebody speaks over the radio before each of them ("say"), and at the end the camera goes around the car.
 * "getLines" are the words of that film, "last" the site it ends at
 */
export class Story extends Jobs
{
    getLines() { return [] }

    // Heard over the radio, when nothing else is said
    onNext(job)
    {
        this.words = { text: job.say, wait: 3.4 }
    }

    onStop()
    {
        this.words = null
    }

    /**
     * The end: around the car at the last stop, with what became of it all
     */
    arrive()
    {
        if(this.isFilmed)
            return
        const { player, audio, haptics } = this.game
        this.isFilmed = true
        this.time = 0
        this.line = - 1
        this.lines = this.getLines()
        this.middle = player.position.clone()
        player.state = Player.STATE_LOCKED
        document.documentElement.classList.add('is-cheering', 'is-filming')
        audio.groups.get('fanfare')?.play()
        haptics?.play('win')
    }

    film(delta)
    {
        const { view: { cinematic, camera }, player, world, terrain } = this.game, t = this.time += delta, { middle } = this, k = clamp(t / SCENE, 0, 1), { last } = this
        // Low around the car first, then up and back, until the whole land lies behind it
        const angle = - last.turn + 0.9 + k * 2.4, rise = k * k * (3 - 2 * k), far = (camera.aspect < 1 ? 13 : 10) + rise * 24
        cinematic.progress = 1
        cinematic.position.set(middle.x + Math.cos(angle) * far, 0, middle.z + Math.sin(angle) * far)
        cinematic.position.y = Math.max(terrain.getHeight(cinematic.position.x, cinematic.position.z) + 2.2, middle.y + 2.6 + rise * 13)
        cinematic.target.set(middle.x, middle.y + 1.4 + rise * 1.5, middle.z)
        const line = Math.min(this.lines.length - 1, Math.floor(t / 3.6))
        if(line !== this.line)
        {
            this.line = line
            world.arena.hud.say(this.lines[line], 3.2)
        }
        // Seen to its end, or the drive is left before that
        if(t < SCENE && world.trail.run)
            return
        cinematic.progress = 0
        this.isFilmed = false
        document.documentElement.classList.remove('is-cheering', 'is-filming')
        if(player.state === Player.STATE_LOCKED)
            player.state = Player.STATE_DEFAULT
    }

    updateStory(delta)
    {
        this.updateJobs(delta)
        this.isFilmed && this.film(delta)
        const { words } = this, { trail } = this.game.world
        if(words && trail.run?.state === 'running' && (words.wait -= delta) < 0)
        {
            this.words = null
            words.text && trail.warn(words.text, 'tip')
        }
    }
}
