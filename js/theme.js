// Seasonal theme. Christmas is on from 1 December to 7 January (Reyes);
// force it with ?navidad=1 or switch it off with ?navidad=0.
const param = new URLSearchParams(location.search).get('navidad');
const now = new Date();
const season = now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 7);

export const XMAS = param === '1' ? true : param === '0' ? false : season;

if (XMAS) document.documentElement.classList.add('xmas');
