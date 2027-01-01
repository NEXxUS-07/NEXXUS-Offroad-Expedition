import { Game } from './Game.js'
import { NEWS, RELEASE } from '../data/news.js'

/**
 * What is new, one card after the other, while the camera looks at the place of it. From the menu, which has a mark until it was seen, and from
 * the board at the headquarters. Fetched only then
 */
export class WhatsNew
{
    static show(isWanted = false, isBack = false)
    {
        const { welcome } = Game.getInstance()
        if(welcome.school.isOn || welcome.card.isOpen && !isWanted)
            return false
        ;(WhatsNew.instance ??= new WhatsNew()).start(isBack)
        return true
    }

    constructor()
    {
        this.game = Game.getInstance()
    }

    start(isBack)
    {
        this.isBack = isBack
        const { welcome } = this.game
        this.index = 0
        welcome.onLeave = () => { welcome.hasNews = false; welcome.keep('ride-news', RELEASE) }
        this.fill()
    }

    fill(isHow = false)
    {
        const { welcome, view, quality } = this.game, item = NEWS[this.index], isLast = this.index === NEWS.length - 1
        // On weak devices the picture is enough, and it stands still
        const isCalm = quality.light > 1 || quality.preset === 'low' || quality.preset === 'ultralow'
        if(!isHow && !isCalm)
            view.flight.show(welcome.getShot(item.site))
        const next = isLast ? [ 'Done', () => { this.finish() } ] : [ 'Next', () => { this.index++; this.fill() } ]
        welcome.say({
            title: item.title, text: isHow ? item.how : item.text, image: `/world/ui/news/${item.name}.webp`, move: isCalm ? null : item.move, steps: [ this.index, NEWS.length ],
            acts: [ next, [ 'Try now', () => { this.end(); this.try(item.name) } ], ...isHow ? [] : [ [ 'Show me how', () => { this.fill(true) } ] ], ...isLast ? [] : [ [ 'Skip', () => { this.finish() } ] ] ],
            close: () => { this.finish() }
        })
    }

    // Read. Who came from the menu is there again
    finish()
    {
        this.end()
        this.isBack && this.game.welcome.home()
    }

    end()
    {
        this.game.welcome.leave()
    }

    async try(name)
    {
        const { menu, modals, world: { headquarters } } = this.game
        name === 'settings' ? menu.open('options') : name === 'map' ? modals.open('map') : headquarters.act(name === 'garage' ? 'garage' : 'games')
    }
}
