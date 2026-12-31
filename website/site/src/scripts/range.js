// The sliders' coloured part: how far along each one stands, for styles/home.css.
export const along = r => r.style.setProperty('--at', (r.value - r.min) / (r.max - r.min));
document.querySelectorAll('input[type=range]').forEach(along); document.addEventListener('input', e => { if (e.target.type === 'range') along(e.target); });
