// Which sections run together. Nothing here opens a browser: tests/shards.test.js compares it with sections.mjs and with the workflow
//
// Each ordinary section stands in exactly one shard, by its whole name, with the seconds it took on a computer of GitHub (run 52499670415, two at a
// time). Where that run did not ask for it: the time on four cores here, half as much again. "npm run test:game -- --plan" adds them up.
//
// Another map or car: sections.mjs makes its sections by itself, and the unit test then names those that stand nowhere yet. Put them into the
// shortest shards, or into a new one, which tests.yml has to name too.
export const SHARDS = {
    trails: {
        'settings draft phone': 60, 'garage quick ridge': 130,
        'bridge broken': 170,
        'peak day': 66, 'peak night': 72, 'amazon day': 74, 'amazon night': 75, 'safari day': 74, 'safari night': 77, 'redrock day': 74, 'redrock night': 76,
        'ways peak': 71, 'ways amazon': 76, 'ways safari': 78, 'ways redrock': 74, 'ways split': 35, 'ways voices': 61,
        'points peak': 102, 'points amazon': 72, 'points safari': 63, 'points redrock': 143,
        'extreme rules': 52, 'extreme lost': 87, 'extreme others': 50, 'extreme peak': 46, 'extreme amazon': 47, 'extreme redrock': 56
    },
    nature: {
        'relay case ridge': 75, 'relay case s70': 75, 'relay case runner': 75, 'relay case s79': 75, 'textures japan': 110,
        'garage quick s70': 130,
        'bridge slow': 100, 'japan look': 60,
        'wildlife safari': 196, 'wildlife amazon': 175, 'wildlife redrock': 71, 'realism-animals safari': 69, 'realism-animals amazon': 57, 'realism-animals redrock': 63,
        'crew amazon': 62, 'crew safari': 64, 'crew redrock': 62, 'realism-water laptop amazon': 85, 'realism-water phone safari': 70, 'terrain mud': 80, 'terrain river': 66, 'terrain alive': 85,
        'rockfall peak': 60, 'rockfall redrock': 71, 'landmarks peak': 48, 'landmarks amazon': 58, 'landmarks safari': 64, 'landmarks redrock': 64, 'homesky laptop': 80, 'homesky phone': 60
    },
    looks: {
        'env peak': 55, 'env amazon': 55, 'env safari': 55, 'env redrock': 55, 'env visitors': 40, 'road feel': 60,
        'bridge runner': 100,
        'realism-maps laptop peak': 64, 'realism-maps laptop safari': 78, 'realism-maps phone amazon': 69, 'realism-maps phone redrock': 63,
        'realism-lights laptop redrock': 75, 'realism-lights laptop amazon': 73, 'realism-lights phone peak': 59, 'realism-lights phone safari': 74, 'realism-fallback laptop safari': 78, 'realism-fallback phone amazon': 65,
        'realism-budget laptop amazon': 80, 'realism-budget laptop safari': 82, 'realism-budget phone redrock': 64, 'realism-budget phone peak': 58,
        'realism-settings laptop': 87, 'realism-settings phone': 72, 'realism-underbody laptop': 225, 'realism-underbody phone': 225, 'names laptop': 105, 'names phone': 85
    },
    ground: {
        'grades ridge': 206, 'grades s70': 200, 'grades runner': 206, 'grades s79': 205, 'slopes ridge': 172, 'slopes s70': 179, 'slopes runner': 172, 'slopes s79': 194,
        'traction ridge': 95, 'traction s70': 84, 'traction runner': 90, 'traction s79': 78,
        'soft ridge': 90, 'soft s70': 90, 'soft runner': 90, 'soft s79': 90
    },
    driving: {
        'rollover ridge': 80, 'rollover s70': 80, 'rollover runner': 80, 'rollover s79': 80, 'rollover redrock': 80, 'rollover again': 50, 'assist laptop': 30, 'assist phone': 30,
        'cars 1': 72, 'cars 2': 73, 'cars 3': 71, 'cars 4': 71, 'contacts ridge': 67, 'contacts s70': 73, 'contacts runner': 69, 'contacts s79': 70, 'contacts normals': 42,
        'reverse 1': 128, 'reverse 2': 116, 'reverse 3': 117, 'reverse 4': 110, 'bank ridge': 98, 'bank s70': 103, 'bank runner': 114, 'bank s79': 108,
        'cargo ridge': 98, 'cargo s70': 84, 'cargo runner': 95, 'cargo s79': 105
    },
    recovery: {
        'garage quick s79': 130,
        winch: 53, 'winch rules ridge': 56, 'winch rules s79': 51, 'winch seen ridge': 180, 'winch seen s70': 185, 'winch seen runner': 123, 'winch seen s79': 99,
        'winchline peak 1': 118, 'winchline peak 2': 120, 'winchline amazon 1': 137, 'winchline amazon 2': 136, 'winchline safari 1': 149, 'winchline safari 2': 154, 'winchline redrock 1': 126, 'winchline redrock 2': 123, 'winchline practice': 49
    },
    cabin: {
        'academy phone': 90, 'settings draft laptop': 60, 'bridge s79': 100, 'doors broken': 70,
        'cabin ridge': 189, 'cabin s70': 194, 'cabin runner': 187, 'cabin s79': 185, 'cabin phone': 54, 'cabin sounds laptop': 73, 'cabin sounds phone': 66, 'cabin ways': 130,
        'cabin window ridge': 104, 'cabin window s70': 107, 'cabin window runner': 105, 'cabin window s79': 106, 'sounds entrance': 110, 'steady': 61
    },
    mirrors: {
        'cabin mirrors ridge': 133, 'cabin mirrors s70': 142, 'cabin mirrors runner': 142, 'cabin mirrors s79': 175, 'cabin hands ridge': 117, 'cabin hands s70': 110, 'cabin hands runner': 109, 'cabin hands s79': 108,
        'driver ridge': 90, 'driver s70': 90, 'driver runner': 90, 'driver s79': 90, 'driver phone': 80, 'driver others': 80, 'japan again': 90, 'japan friends': 110,
        'seat hints ridge safari': 90, 'seat hints s70 amazon': 87, 'seat hints runner redrock': 92, 'seat hints s79 peak': 76, 'realism-seat safari': 156, 'realism-seat amazon': 171
    },
    cockpit: {
        'academy 2': 100, 'garage quick runner': 130,
        'cockpit ridge': 127, 'cockpit s70': 126, 'cockpit runner': 128, 'cockpit s79': 127, 'cockpit maps ridge': 134, 'cockpit maps s70': 135, 'cockpit maps runner': 134, 'cockpit maps s79': 130,
        'gears ridge': 45, 'gears runner': 45, 'gears s70': 45, 'gears s79': 45,
        'switches ridge': 67, 'switches s70': 63, 'switches runner': 60, 'switches s79': 59, 'panels own': 58, 'panels moved': 70, 'turning ridge': 66, 'turning s70': 77, 'turning runner': 83, 'turning s79': 74
    },
    screens: {
        'browser menu redrock': 85, 'browser menu japan': 90,
        'screen laptop ridge': 111, 'screen laptop s70': 122, 'screen laptop runner': 132, 'screen laptop s79': 125, 'screen phone ridge': 150, 'screen phone s70': 136, 'screen phone runner': 151, 'screen phone s79': 123,
        'touch peak': 81, 'touch amazon': 76, 'touch redrock': 83, 'touch safari': 84, 'atlas laptop': 130, 'atlas phone': 93, 'parking phone': 185
    },
    garage: {
        'standing tricks ridge runner': 80, 'standing tricks s70 s79': 80, 'standing tricks bike': 45, 'standing entry laptop': 105, 'standing entry phone': 47, 'standing fall': 40, 'standing garage laptop': 126, 'standing garage phone': 84, 'standing brakes peak': 132, 'standing brakes amazon': 128, 'standing brakes safari': 137, 'standing brakes redrock': 123,
        'damage laptop': 90, 'damage phone': 60, 'damage cars laptop': 165, 'damage cars phone': 103, 'mend laptop': 115, 'mend phone': 100, 'lamps laptop': 150, 'lamps phone': 130
    },
    home: {
        'bridge ten': 110, 'bridge friends': 150, 'bridge inside': 40, 'bridge broken back': 90, 'bridge bike': 70,
        'home peak': 70, 'home amazon': 80, 'home safari': 80, 'home redrock': 80, 'home japan': 80, 'home friends': 60, 'home garage': 50, 'home visit': 50, 'home hud laptop': 50, 'home hud phone': 60, 'turned start': 60, 'turned drive': 90, 'turned friends': 80,
        'instruments ridge peak': 60, 'instruments runner amazon': 60, 'instruments s70 safari': 60, 'instruments s79 redrock': 60, 'instruments ridge japan': 60, 'instruments laptop': 50, 'instruments phone': 50,
        'signal guardian laptop': 80, 'signal guardian phone': 80, 'signal others': 80, 'signal seat': 100, 'signal weather': 90, 'signal people': 80
    },
    pages: {
        'browser menu amazon': 90, 'browser menu safari': 90,
        'landing laptop': 91, 'landing phone': 58, documents: 7, 'menu laptop': 111, 'menu phone': 68, 'map laptop': 128, 'map phone': 72, places: 161, 'places by bike': 145, 'places by car': 158,
        'full laptop': 59, 'full phone': 58, 'result laptop': 115, 'result phone': 91, quick: 74, boxes: 126, 'sharpness laptop': 143, 'sharpness phone': 125,
        'parking key redrock': 46, 'parking key amazon': 46, 'parking key safari': 46, 'parking key peak': 46, 'parking key japan': 46
    },
    games: {
        'garage quick phone 1': 170,
        'worlds 1': 58, 'worlds 2': 53, 'games 1': 57, 'games 2': 53, 'all games laptop': 60, 'all games phone': 43, 'fit phone': 110, 'fit large': 120, thumbs: 40, 'rescue menu laptop': 90, 'rescue menu phone': 90, 'game picker laptop': 75, 'game picker phone': 70,
        'welcome first laptop': 57, 'welcome first phone': 54, 'welcome news laptop': 112, 'welcome news phone': 102, 'welcome back laptop': 129, 'welcome back phone': 117, 'practice peak': 62, 'practice redrock': 70, 'mouse gears': 57,
        'realism-hints laptop': 65, 'realism-hints phone': 57, 'events peak': 87, 'events amazon': 96, 'events safari': 111, 'events redrock': 76, 'events phone': 85
    },
    engine: {
        lock: 274, 'faults ride': 156, 'faults saves': 80, 'faults files': 56, 'faults missing': 134, recovery: 64, 'convoy panel': 57, worker: 96, dashboard: 107, memory: 109,
        'plane whole laptop': 80, 'plane whole phone': 80,
        'bonnet laptop ridge s79': 80, 'bonnet phone s70 runner': 80, 'bonnet trouble': 70, 'bonnet cycles': 70, 'bonnet quiet': 60, 'bonnet swing laptop': 70, 'bonnet swing phone': 70,
        'saves empty': 55, 'saves list': 55, 'saves text': 55, 'saves number': 55, 'saves odd': 55,
        'start restore laptop': 52, 'start restore phone': 43, 'start early laptop': 47, 'start early phone': 44
    },
    // One after the other, see CROWDED: this is their time on the wall too
    japan: {
        'last bus laptop': 150, 'last bus phone': 145, 'last bus seat': 130,
        'menus quick laptop': 60, 'menus quick phone': 60, 'menus pad': 60, 'garage quick phone 2': 170,
        'gearbox ridge': 105, 'gearbox s70': 105, 'bridge ridge': 100, 'bridge s70': 100,
        'japan day': 90, 'japan night': 90, 'ways japan': 90, 'points japan': 100, 'wildlife japan': 170, 'realism-animals japan': 75, 'reverse 5': 60,
        'winchline japan 1': 180, 'winchline japan 2': 180, 'events japan': 170, 'landmarks japan': 90, 'crew japan': 90
    },
    cable: {
        'academy 1': 100, 'browser menu home': 60, 'browser menu phone': 80, 'browser menu peak': 85,
        'gearbox runner': 105, 'gearbox s79': 105,
        'last cable ridge 1': 170, 'last cable ridge 2': 170, 'last cable s70 1': 170, 'last cable s70 2': 170, 'last cable runner 1': 170, 'last cable runner 2': 170,
        'last cable s79 1': 170, 'last cable s79 2': 170, 'last tree': 150
    },
    // The sixth land. Its whole road, 17 km with each car, is driven before a release: see RELEASE
    deadzone: {
        'deadzone day': 100, 'deadzone night': 100, 'ways deadzone': 100, 'points deadzone': 110, 'wildlife deadzone': 180, 'realism-animals deadzone': 80, 'reverse 6': 90,
        'winchline deadzone 1': 180, 'winchline deadzone 2': 180, 'events deadzone': 130, 'landmarks deadzone': 90, 'crew deadzone': 90, 'home deadzone': 80,
        'culvert road ridge': 90, 'culvert fork ridge': 90, 'culvert road s70': 90, 'culvert fork s70': 90, 'culvert road runner': 90, 'culvert fork runner': 90, 'culvert road s79': 90, 'culvert fork s79': 90,
        'viaduct ridge': 100, 'viaduct s70': 100, 'viaduct runner': 100, 'viaduct s79': 100
    },
    // The winch on its road, and the trees that lie across it
    route: {
        'deadzone cable ridge 1': 200, 'deadzone cable ridge 2': 200, 'deadzone cable s70 1': 200, 'deadzone cable s70 2': 200, 'deadzone cable runner 1': 200, 'deadzone cable runner 2': 200, 'deadzone cable s79 1': 200, 'deadzone cable s79 2': 200,
        'deadzone tree': 150, 'browser menu deadzone': 70, 'parking key deadzone': 70
    },
    friends: { 'friends races': 60, 'friends races relay': 70, 'code laptop': 60, 'code phone': 60, 'convoy lobby': 90, 'friends first': 79, 'friends reach': 129, 'friends direct': 164, 'events together': 215 },
    network: { 'friends seen': 85, 'friends seen relay': 95, 'friends seen relay deadzone': 100, 'friends 50 ms': 130, 'friends 100 ms': 132, 'friends 250 ms': 137, 'friends 500 ms': 150, 'friends outage': 150, 'friends relay': 167 },
    convoy: { 'events water': 220, 'culvert friends ridge': 330, 'culvert friends s70': 330 },
    tow: { 'canyon friends': 330, 'culvert friends runner': 330, 'culvert friends s79': 330, 'culvert friends slow': 300 }
}

// Before a release, by hand, and never by accident: every car on every map, by day and by night, on a laptop and on a phone. All lines of the bank. Twenty changes.
// The 17 km of the Dead Zone with every car, in seven parts
export const RELEASE = [ 'round', 'shore', 'twenty', 'circle', 'dead' ]
export const isRelease = (name) => RELEASE.includes(name.split(' ')[0])

// Two or three players are two or three browsers: those come last, one after the other
export const isCrowded = (name) => (SHARDS.friends[name] ?? SHARDS.network[name] ?? SHARDS.convoy[name] ?? SHARDS.tow[name]) !== undefined

// The clock on the wall for a shard, in seconds: each lane takes the next one as run.mjs does
export const LANES = 2
export const getSeconds = (shard) =>
{
    const list = Object.entries(shard), sum = (list) => list.reduce((total, [ , seconds ]) => total + seconds, 0), others = list.filter(([ name ]) => !isCrowded(name)), lanes = Array(LANES).fill(0)
    for(const [ , seconds ] of others)
        lanes[lanes.indexOf(Math.min(...lanes))] += seconds
    return Math.max(...lanes) + sum(list.filter(([ name ]) => isCrowded(name)))
}

/**
 * The sections somebody asked for. Whatever finds nothing is an error, and never "All passed".
 *   (nothing)              every ordinary section
 *   --shard friends        one list of the above
 *   --release              the long ones before a release. Also by their own first word: round, shore, twenty, "round ridge"
 *   map memory             ordinary sections with one of these words in their names
 */
export const pick = (args, all, shards = SHARDS) =>
{
    const fail = (text) => { throw new Error(text) }, ordinary = all.filter(name => !isRelease(name)), [ first ] = args
    if(!args.length)
        return ordinary
    if(args.some(word => !word.trim()))
        fail('An empty word finds everything: say nothing at all for that')
    if(first === '--shard')
    {
        const [ , name, ...more ] = args
        if(!name || more.length)
            fail(`One shard: ${Object.keys(shards).join(', ')}`)
        if(!Object.hasOwn(shards, name))
            fail(`No shard "${name}". There are: ${Object.keys(shards).join(', ')}`)
        const names = Object.keys(shards[name]), unknown = names.filter(one => !all.includes(one))
        unknown.length && fail(`Shard "${name}" asks for what is not in sections.mjs: ${unknown.join(', ')}`)
        names.length || fail(`Shard "${name}" is empty`)
        return names
    }
    if(first === '--release')
    {
        args.length > 1 && fail('--release takes no words. One part of it: "round", "shore", "twenty", "circle" or "dead"')
        return all.filter(isRelease)
    }
    const option = args.find(word => word.startsWith('-'))
    option && fail(`No option "${option}". There are: --shard, --release, --plan`)
    const isAsked = (name, word) => isRelease(name) ? name === word || name.startsWith(`${word} `) : name.includes(word)
    const lost = args.filter(word => !all.some(name => isAsked(name, word)))
    lost.length && fail(`No section with ${lost.map(word => `"${word}"`).join(', ')}`)
    return all.filter(name => args.some(word => isAsked(name, word)))
}
