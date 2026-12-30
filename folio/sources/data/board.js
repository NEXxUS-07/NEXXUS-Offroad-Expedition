// What the board of the headquarters says: stars of how many, and the best time of the whole trail. That one has the number after the last stage
export const getBoard = (records, maps) => Object.entries(maps).map(([ name, { title, stages } ]) =>
{
    const { stars = [], times = [] } = records[name] ?? {}, whole = stages.length
    return { name, title, count: stars.reduce((sum, value) => sum + value, 0), most: (whole + 1) * 3, best: times[whole] || 0 }
})
