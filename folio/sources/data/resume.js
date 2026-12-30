/**
 * A drive that is taken up again comes from the storage of the browser: every part of it is looked at. An empty tank is an empty tank, and
 * what is missing is no reason to fill it. Null for what is no drive any more
 */
export const readDrive = (drive, { maps, cars, modes }) =>
{
    if(typeof drive?.map !== 'string' || typeof drive.car !== 'string' || !Object.hasOwn(maps, drive.map) || !Object.hasOwn(cars, drive.car))
        return null
    const { map, car } = drive, { stages } = maps[map], last = stages.at(- 1).to, whole = Math.max(4, stages.length), stage = Number.isInteger(drive.stage) && drive.stage >= 0 && drive.stage <= whole ? drive.stage : whole
    const at = Number.isFinite(drive.at) && drive.at > 0 ? Math.min(drive.at, last - 30) : null
    return {
        map, stage, car, mode: typeof drive.mode === 'string' && Object.hasOwn(modes, drive.mode) ? drive.mode : 'explore', isNight: drive.isNight === true, isPractice: drive.isPractice === true,
        seed: Number.isFinite(drive.seed) ? drive.seed : 1, at, time: Number.isFinite(drive.time) ? Math.max(0, drive.time) : 0,
        // Without a number, as a page of an earlier version wrote it: half
        fuel: Number.isFinite(drive.fuel) ? Math.min(1, Math.max(0, drive.fuel)) : at === null ? 1 : 0.5, was: drive.was && typeof drive.was === 'object' ? drive.was : null
    }
}
