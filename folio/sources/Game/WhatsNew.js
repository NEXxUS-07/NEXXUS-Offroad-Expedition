import { Game } from './Game.js'
import { NEWS, RELEASE } from '../data/news.js'

/**
 * What is new, one card after the other, while the camera looks at the place of it. Shown once for a release by Welcome.js, and always from
 * the board at the headquarters. Fetched only then
 */
export class WhatsNew
{
    static show(isWanted = false)
    {
        const { welcome } = Game.getInstance()
        if(welcome.school.isOn || welcome.card.isOpen && !isWanted)
            return false
        ;(WhatsNew.instance ??= new WhatsNew()).start()
        return true
    }

    constructor()
    {
        this.game = Game.getInstance()
    }

    start()
    {
        const { x, z } = this.game.player.position
        this.index = 0
        this.game.welcome.from = { x, z }
        this.game.welcome.onLeave = () => { this.game.welcome.keep('ride-news', RELEASE) }
        this.fill()
    }

    fill(isHow = false)
    {
        const { welcome, view, quality } = this.game, item = NEWS[this.index], isLast = this.index === NEWS.length - 1
        // On weak devices the picture is enough, and it stands still
        const isCalm = quality.light > 1 || quality.preset === 'low' || quality.preset === 'ultralow'
        if(!isHow && !isCalm)
            view.flight.show(welcome.getShot(item.site))
        const next = isLast ? [ 'Done', () => { this.end() } ] : [ 'Next', () => { this.index++; this.fill() } ]
        welcome.say({
            title: item.title, text: isHow ? item.how : item.text, image: `/world/headquarters/${item.name}.webp?cb=1`, move: isCalm ? null : item.name, steps: [ this.index, NEWS.length ],
            acts: [ next, [ 'Try now', () => { this.end(); this.try(item.name) } ], ...isHow ? [] : [ [ 'Show me how', () => { this.fill(true) } ] ], ...isLast ? [] : [ [ 'Skip', () => { this.end() } ] ] ],
            close: () => { this.end() }
        })
    }

    end()
    {
        this.game.welcome.leave()
    }

    async try(name)
    {
        const { menu, player, welcome } = this.game
        if(name === 'sharpness')
            menu.open('options')
        else if(name === 'school')
            welcome.school.start()
        else if(name === 'practice')
            (await import('./World/PracticePanel.js')).PracticePanel.show()
        else
            player.respawn('headquarters')
    }
}
