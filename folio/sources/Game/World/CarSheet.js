import { CARS } from '../../data/cars.js'
import { KILO } from './Drivetrain.js'

// Name, unit, the number and its drawing
const SPECS = [
    [ 'Torque', 'Nm', ({ nm }) => nm, 'M13 2.500 5 13.500h6L10 21.500 19 10h-6.500z' ],
    [ 'Weight', 'kg', ({ mass }) => Math.round(mass * KILO / 10) * 10, 'M5 9h14l2 11.500H3zM12 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z' ],
    [ 'Tank', 'l', ({ tank }) => tank, 'M12 3s6 6.500 6 11a6 6 0 0 1-12 0c0-4.500 6-11 6-11z' ],
    [ 'Approach', '°', ({ approach }) => approach, 'M3 20h18L6 5' ],
    [ 'Clearance', 'cm', ({ clearance }) => clearance, 'M4 4h16M4 20h16M12 7v10M9 9.500 12 7l3 2.500M9 14.500l3 2.500 3-2.500' ]
]
const MOST = SPECS.map(([ , , get ]) => Math.max(...Object.values(CARS).map(get)))

const drawing = (path) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`

/** What a car is, in real units, as the drive uses them. The bar compares it with the other three */
export const getSpecs = (car) => SPECS.map(([ name, unit, get, path ], i) => `<li style="--amount:${(get(CARS[car]) / MOST[i]).toFixed(3)}">${drawing(path)}<span>${name}</span><b>${get(CARS[car])}${unit === '°' ? '' : ' '}${unit}</b><i></i></li>`).join('')

export const getList = (rows) => rows.map(([ name, value ]) => `<li><span>${name}</span><b>${value}</b></li>`).join('')

// On a low screen the car is seen first: the sheet is one button there until it is asked for
export const setFold = (sheet) =>
{
    const button = sheet.querySelector('.fold'), set = (isOpen) => { sheet.classList.toggle('is-folded', !isOpen); button.setAttribute('aria-expanded', isOpen) }
    set(innerHeight >= 520)
    button.addEventListener('click', (event) => { event.stopPropagation(); set(sheet.classList.contains('is-folded')) })
}
