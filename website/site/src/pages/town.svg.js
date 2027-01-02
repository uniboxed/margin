// The made-up town on the trip's map, drawn from numbers when the site is built.
// Streets run every 62 across and every 46 down, turned 14 degrees; the walk goes along them, through the park on its path, and by the water to the ferry.
const TURN = -14 * Math.PI / 180, n = v => +v.toFixed(1), town = (x, y) => [450 + (x - 450) * Math.cos(TURN) - (y - 350) * Math.sin(TURN), 350 + (x - 450) * Math.sin(TURN) + (y - 350) * Math.cos(TURN)], p = (x, y) => town(x, y).map(n).join(' ');
const curve = ([a, b, c, d]) => t => [0, 1].map(i => a[i] * (1 - t) ** 3 + 3 * b[i] * t * (1 - t) ** 2 + 3 * c[i] * t * t * (1 - t) + d[i] * t ** 3), shore = curve([[430, 540], [600, 470], [700, 380], [930, 460]]); // the river's bank, from the middle on
// 1 to 5 in the site's own letters (Alegreya Sans Black, upright figures), and the middle of each.
const FIGURES = [
  ['M317-575L307-210L315 0L117 0L125-190L125-372L12-352L0-361L0-519L289-595z', 159],
  ['M391.5-557Q444-517 444-445Q444-402 419-350.5Q394-299 336-226L282-158L285-153L373-153L472-163L482-150L460 8L314 0L77 0L40 3L31-4L31-123L158-261Q206-314 227.5-343.5Q249-373 249-396Q249-412 239-421.5Q229-431 209-431Q182-431 146.5-414Q111-397 80-369L59-369L26-521Q153-597 259-597Q339-597 391.5-557z', 254],
  ['M361.5-557Q417-516 417-449Q417-412 397.5-376Q378-340 331-313L331-307Q380-290 403.5-257Q427-224 427-172Q427-118 392.5-76.5Q358-35 295.5-12Q233 11 151 11Q90 11 33 0L21-144L34-156Q103-136 155-136Q198-136 218.5-147Q239-158 239-180Q239-197 228-204.5Q217-212 193-212L109-212L100-224L103-358L148-360Q179-362 198.5-374Q218-386 218-408Q218-425 207-432.5Q196-440 172-440Q131-440 62-409L42-409L12-544Q57-570 110.5-584Q164-598 215-598Q306-598 361.5-557z', 220],
  ['M491-109L424-111L431-13L421 0L268 9L258-3L262-113L136-113L24-109L12-125L12-248L245-586L425-586L420-262L488-262L499-245zM177-262L266-262L265-373L254-373z', 256],
  ['M426-582L408-434L395-420L284-435L205-435L204-379L264-366Q345-349 383.5-309.5Q422-270 422-203Q422-139 388.5-90Q355-41 293.5-14.5Q232 12 151 12Q122 12 86 8Q50 4 21-2L10-142L23-155Q87-136 151-136Q192-136 214-148Q236-160 236-183Q236-202 222-213Q208-224 176-229L67-247L56-261L55-570L74-590L137-586L298-586L415-594z', 218],
];
export function GET() {
  let s = 11; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  let o = '<rect width="900" height="760" fill="#eceff1"/><g transform="rotate(-14 450 350)">';
  for (let x = -200; x < 1100; x += 62) for (let y = -200; y < 900; y += 46) {
    const w = 54, h = 38, [X, Y] = town(x, y), seen = X > 60 && X < 850 && Y > -20 && Y < 690, park = x >= 230 && x < 416 && y >= 120 && y < 256;
    if (r() < .06) { if (seen && !park) o += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="#c9e6bd"/>`; continue; }
    for (let q = x; q < x + w - 6;) { const b = Math.min(x + w - q, 10 + r() * 20), k = 12 + r() * 6, warm = r() < .12; if (seen && !park) o += `<path d="M${n(q)} ${y}h${n(b - 1.5)}v${n(k)}h${n(1.5 - b)}z" fill="#d9dde1"/><path d="M${n(q)} ${n(y + h - k)}h${n(b - 1.5)}v${n(k)}h${n(1.5 - b)}z" fill="${warm ? '#f3d9b8' : '#d9dde1'}"/>`; q += b; }
  }
  // the park: a path through it, a pond and trees
  o += '<rect x="234" y="122" width="178" height="130" rx="9" fill="#bfe3b0"/><path d="M230 210H262C300 210 296 176 334 176S376 187 416 187M334 176V118" fill="none" stroke="#eef5e4" stroke-width="6"/><path d="M286 146c14-10 34-2 32 12s-22 20-36 14-10-16 4-26z" fill="#9fd0ee"/>';
  o += '<g fill="#93c983">' + [[250, 140, 7], [264, 152, 5], [252, 184, 5], [356, 140, 8], [373, 150, 6], [396, 138, 6], [394, 166, 5], [340, 214, 8], [360, 228, 7], [384, 216, 6], [310, 232, 6], [272, 234, 7], [288, 222, 4], [398, 236, 5]].map(([x, y, q]) => `<circle cx="${x}" cy="${y}" r="${q}"/>`).join('') + '</g>';
  // the wide streets
  const wide = '<path d="M-200 302H1100M416 -200V900M602 -200V900" fill="none" stroke="#fff" stroke-width="16"/><path d="M-200 302H1100M416 -200V900" fill="none" stroke="#ffd97a" stroke-width="10"/>'; o += wide + '</g>';
  o += '<path d="M-20 560C160 470 260 610 430 540S700 380 930 460V760H-20z" fill="#9fd0ee"/><path d="M-20 560C160 470 260 610 430 540S700 380 930 460" fill="none" stroke="#fff" stroke-width="10"/>';
  // two of them cross the river
  for (const [x, y] of [[416, 536], [602, 488]]) o += `<path d="M${p(x, y)}L${p(x, 900)}" stroke="#7fb8dc" stroke-width="20"/><path d="M${p(x, y - 14)}L${p(x, 900)}" stroke="#fff" stroke-width="16"/>` + (x === 416 ? `<path d="M${p(x, y - 40)}L${p(x, 900)}" stroke="#ffd97a" stroke-width="10"/>` : '');
  // the walk
  const A = .44, B = .19, bank = Array.from({ length: 13 }, (_, i) => shore(A + (B - A) * i / 12)), [px, py] = bank.at(-1), out = [px + 14, py + 40];
  o += `<path d="M${n(px)} ${n(py)}L${out.map(n).join(' ')}" stroke="#fff" stroke-width="13" stroke-linecap="round"/><path d="M${out.map(n).join(' ')}C${n(px + 34)} ${n(py + 110)} ${n(px + 10)} ${n(py + 160)} ${n(px + 62)} 770" fill="none" stroke="#e5432d" stroke-width="5" stroke-dasharray="0 12.5" stroke-linecap="round"/>`;
  o += `<path d="M${p(230, 118)}L${p(230, 210)}L${p(262, 210)}C${p(300, 210)} ${p(296, 176)} ${p(334, 176)}S${p(376, 187)} ${p(416, 187)}L${p(416, 302)}L${p(602, 302)}L${bank.map(b => b.map(n).join(' ')).join('L')}L${out.map(n).join(' ')}" fill="none" stroke="#e5432d" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>`;
  [town(230, 118), town(334, 176), town(509, 302), bank[0], out].forEach(([x, y], i) => o += `<circle cx="${n(x)}" cy="${n(y)}" r="19" fill="#e5432d" stroke="#fff" stroke-width="4"/><path transform="translate(${n(x - FIGURES[i][1] * .0225)} ${n(y + 6.7)}) scale(.0225)" d="${FIGURES[i][0]}" fill="#fff"/>`);
  return new Response(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="132 10 612 745">${o}</svg>`, { headers: { 'content-type': 'image/svg+xml' } });
}
