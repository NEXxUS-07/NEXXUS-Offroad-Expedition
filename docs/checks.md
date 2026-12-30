# Checks before a release

Every push to `main` runs [tests.yml](../.github/workflows/tests.yml): the unit tests, and the game itself in a browser, a group of sections per job.

These should be required for `main` (GitHub: Settings → Rules → Rulesets → `main` → Require status checks to pass). Nothing in this repository turns that on by itself.

| Check | Why it is needed |
|---|---|
| `unit` | Physics, saves, rooms and ropes as plain numbers. One minute |
| `game (friends)` | Two and three players: direct, 100 ms, 250 ms, over the server, crossed questions, reach of the ropes |
| `game (cockpit)`, `game (cabin)`, `game (mirrors)` | All four cabins, on a phone and on a laptop |
| `game (engine)`, `game (cockpit)` | Nothing opens by itself, nothing stays pressed, a phone turned twenty times |
| `game (trails)`, `game (nature)` | The four trails, and their animals: no push, no damage |
| `game (pages)`, `game (engine)` | The first page, the saves, the map |

A job that passes only at the second try has not passed: the reason is looked for first.

## By hand, before a release

They take too long for every push. From `folio`, with a test build:

| Command | What it does |
|---|---|
| `npm run test:game -- round` | The four cars on the four maps, by day and by night, with a mouse and with a thumb: 64 drives over every kind of ground |
| `npm run test:game -- shore` | 60 drives out of the Amazon: each car, three lines, five seeds, with everything that falls and floods. A line may be a wrong one: it says how many got out on each, and one of the three has to work four times of five |
| `npm run test:game -- twenty` | Twenty changes of land and car, with the cabin in between: memory, shapes, voices |
| `npm run bench -- redrock 30` | Thirty minutes of a drive, as fast as the processor can |
| `npm run frames -- safari laptop 3` | What is really drawn, in real time. `BUILD=folder` compares with another build. Without a graphics chip these are no pictures a second of a phone |
