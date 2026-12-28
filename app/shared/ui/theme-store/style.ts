// The theme store's own look (ui/theme-store/page.ts): laid out once, drawn in the colours, corners, lines and type of
// the theme the window has (ui/easel-style.ts, as every panel of Margin's). The pictures carry the colour here.
import { panelTokens } from '../easel-style.ts';

export const STORE_STYLE = `
${panelTokens('.store')}
.store{--soft:color-mix(in srgb,var(--ink) 74%,var(--paper));--fill:color-mix(in srgb,var(--ink) 7%,transparent);--fill2:color-mix(in srgb,var(--ink) 13%,transparent);
 --go:var(--ink);--on-go:var(--paper);--rb:calc(var(--r)*.62);--rc:calc(var(--r)*.86);--out:cubic-bezier(.2,.8,.2,1);
 position:absolute;inset:0;display:flex;flex-direction:column;container:store/inline-size;overflow:hidden;
 color:var(--ink);background:var(--paper);font-size:13.5px;font-weight:400;line-height:1.45;-webkit-font-smoothing:antialiased;user-select:none;-webkit-user-select:none;cursor:default}
.store:not([style*=font-family],[data-look],[data-theme=pixel]){font-family:-apple-system,system-ui,sans-serif}
.store:is([data-look],[data-theme=material]){--go:var(--key)}
.store[data-theme=neubrutalism]{--go:#ffdc67;--on-go:#15151b;font-weight:500}
.store[data-theme=liquid-glass]{--surface:light-dark(#fff,#31353d)}
*{box-sizing:border-box}
h1,h2,h3,p,dl,dd,ul{margin:0;padding:0}
[hidden]{display:none!important}
button,input,select{font:inherit;color:inherit;margin:0}
button{appearance:none;border:0;background:none;padding:0;cursor:default;text-align:inherit}
:focus-visible{outline:2px solid var(--key);outline-offset:2px}
svg{flex:none;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}

.top{flex:none;padding:18px 26px 10px;display:grid;gap:12px;border-bottom:1px solid transparent}
.top.under{border-color:var(--line)}
.bar{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
h1{font-size:25px;line-height:1.15;font-weight:680;letter-spacing:-.018em}
.pick{position:relative;display:inline-flex;align-items:center;height:30px;border-radius:var(--rb);background:var(--fill)}
.pick:hover{background:var(--fill2)}
.pick select{appearance:none;border:0;background:none;height:100%;padding:0 25px 0 11px;border-radius:inherit;max-width:230px;text-overflow:ellipsis}
.pick option{color:CanvasText;background:Canvas}
.pick>svg{position:absolute;right:9px;pointer-events:none;opacity:.7}
.pick i{font-style:normal;padding-left:11px;margin-right:-6px;color:var(--soft)}
.gap{flex:1}
.find{position:relative;display:inline-flex;align-items:center}
.find input{appearance:none;height:30px;width:200px;border:0;border-radius:var(--rb);background:var(--fill);padding:0 10px 0 30px;user-select:text;-webkit-user-select:text;outline-offset:0}
.find input::placeholder{color:var(--soft)}
.find input::-webkit-search-decoration{appearance:none}
.find>svg{position:absolute;left:10px;pointer-events:none;opacity:.7}
.groups{display:flex;gap:2px;flex-wrap:wrap;align-items:center;margin-left:-9px;flex:0 1 auto;min-width:0}
.bar.second{flex-wrap:nowrap;align-items:flex-start}
.groups button{height:28px;padding:0 9px;border-radius:var(--rb);color:var(--soft)}
.groups button:hover{color:var(--ink);background:var(--fill)}
.groups button[aria-pressed=true]{background:var(--fill2);color:var(--ink);font-weight:600}
.seg{display:inline-flex;background:var(--fill);border-radius:var(--rb);padding:2px;gap:2px}
.seg button{height:26px;padding:0 11px;border-radius:calc(var(--rb) - 2px);color:var(--soft);white-space:nowrap}
.seg button:hover{color:var(--ink)}
.seg button[aria-pressed=true],.seg button[aria-checked=true]{background:var(--surface);color:var(--ink);font-weight:600;box-shadow:0 0 0 1px var(--line)}

.body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:10px 26px 40px;outline:0}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,262px),1fr));gap:24px 20px;list-style:none}
.card{display:flex;flex-direction:column;min-width:0}
.pic{order:-1;position:relative;aspect-ratio:16/10;border-radius:var(--rc)}
.flip,.face{position:absolute;inset:0;border-radius:inherit}
.face{overflow:hidden;background:var(--tp,var(--fill));color:var(--ti,var(--ink));box-shadow:0 0 0 1px var(--line),0 1px 2px #0000000f,0 9px 22px -12px #00000047}
.store[data-theme=neubrutalism] .face,.store[data-theme=pixel] .face{border:var(--edge);box-shadow:var(--lift)}
.face img{display:block;width:100%;height:100%;object-fit:cover}
.plain{display:grid;place-content:center;justify-items:center;text-align:center;padding:16px;height:100%;color:var(--soft);text-wrap:balance}
.back{display:flex;flex-direction:column;gap:8px;padding:14px 16px 13px;visibility:hidden}
.back p{font-size:13px;line-height:1.42;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:5}
.back .few{margin-top:auto;font-size:12px;display:flex;gap:2px 12px;flex-wrap:wrap}
.acts{display:flex;gap:7px;flex-wrap:wrap;align-items:center}
.b{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:30px;padding:0 13px;border-radius:var(--rb);font-weight:600;white-space:nowrap;background:var(--fill)}
.b:hover{background:var(--fill2)}
.b.go{background:var(--go);color:var(--on-go)}.b.go:hover{background:color-mix(in srgb,var(--go) 86%,var(--on-go))}
.store[data-theme=neubrutalism] .b.go{box-shadow:inset 0 0 0 2px #15151b}
.b:disabled{opacity:.5}
.b.no{color:light-dark(#ae1e2c,#ffb1b6)}
.back .b{min-height:28px;padding:0 12px;border-radius:min(var(--rb),9px);background:color-mix(in srgb,var(--ti) 13%,var(--tp))}
.back .b:hover{background:color-mix(in srgb,var(--ti) 21%,var(--tp))}
.back .b.go{background:var(--ti);color:var(--tp);box-shadow:none}.back .b.go:hover{background:color-mix(in srgb,var(--ti) 86%,var(--tp))}
.back :focus-visible{outline-color:var(--ti)}
.back.bare{--tp:var(--surface);--ti:var(--ink)}
.cap{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:10px;padding-top:10px;border-radius:var(--rb)}
.cap b{font-size:14.5px;font-weight:640;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cap .line{grid-column:1/-1;color:var(--soft);min-height:1.45em}
.used{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--soft);max-width:150px;overflow:hidden;white-space:nowrap}
.used.now{color:var(--ink);font-weight:600}
.dot{width:8px;height:8px;border-radius:50%;background:var(--c,currentColor);flex:none}

/* A card only becomes two faces while it turns: a page of still pictures is one flat layer. */
.live .pic{perspective:1200px}
.live .flip{transform-style:preserve-3d;-webkit-transform-style:preserve-3d;transform:rotateY(0deg);transition:transform .46s var(--out)}
.live .face{backface-visibility:hidden;-webkit-backface-visibility:hidden}
.live .back{visibility:visible;transform:rotateY(180deg)}
.live.turned .flip{transform:rotateY(calc(var(--way,1)*180deg))}
.live:not(.turned) .back{pointer-events:none}
@media (prefers-reduced-motion:reduce){
 .live .pic{perspective:none}
 .live .flip,.live.turned .flip{transform:none;transform-style:flat;-webkit-transform-style:flat;transition:none}
 .live .back{transform:none;opacity:0;transition:opacity .16s}
 .live.turned .back{opacity:1}
}

.say{display:grid;gap:12px;justify-items:start;padding:26px 0;color:var(--soft);max-width:56ch}
.foot{margin-top:30px;padding-top:18px;border-top:1px solid var(--line);display:grid;gap:12px;color:var(--soft)}
.foot p{max-width:68ch}

.foot h2{font-size:15px;font-weight:650;color:var(--ink)}
.add{display:flex;align-items:center;gap:6px 14px;flex-wrap:wrap}.add .b{color:var(--ink);width:150px}.add p:not(.line){flex:1 1 300px}
.line{color:var(--ink)}.line.no{color:light-dark(#ae1e2c,#ffb1b6)}.lines{display:grid;gap:4px;margin-bottom:12px}.lines:empty{display:none}
.more{margin-top:20px}
.spaces{list-style:none;margin:8px 0 14px;max-width:520px}
.spaces li{display:flex;align-items:center;gap:9px;min-height:42px;border-bottom:1px solid var(--line)}
.spaces b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-right:auto}
.check{display:inline-flex;align-items:center;gap:7px;min-height:30px}.check input{width:15px;height:15px;accent-color:var(--key)}
.crumb{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px 0 6px;margin-left:-6px;border-radius:var(--rb);color:var(--soft);justify-self:start}
.crumb:hover{background:var(--fill);color:var(--ink)}
.one{margin:0 auto}
.head{display:flex;align-items:flex-end;gap:14px 18px;flex-wrap:wrap;margin-bottom:16px}
.head h1{font-size:32px;overflow-wrap:anywhere}
.head p{color:var(--soft);font-size:15px;margin-top:3px}
.head .acts{margin-left:auto}
.big{position:relative;aspect-ratio:16/10;border-radius:var(--rc);overflow:hidden;background:var(--tp,var(--fill));box-shadow:0 0 0 1px var(--line),0 18px 42px -22px #0000005c;transform-origin:0 0}
.big img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
.big.grow{transition:transform .4s var(--out)}
.strip{display:flex;align-items:flex-start;gap:10px;margin-top:12px;flex-wrap:wrap}
.th{width:104px;font-size:12px;color:var(--soft);text-align:center;border-radius:min(var(--rb),8px)}
.th span{display:block;position:relative;aspect-ratio:16/10;border-radius:min(var(--rb),8px);overflow:hidden;box-shadow:0 0 0 1px var(--line);margin-bottom:5px;background:var(--tp,var(--fill))}
.th img{display:block;width:100%;height:100%;object-fit:cover}
.th[aria-pressed=true]{color:var(--ink);font-weight:600}.th[aria-pressed=true] span{box-shadow:0 0 0 2px var(--paper),0 0 0 4px var(--key)}
.strip .seg{margin-left:auto}
.stage{display:grid;grid-template-columns:minmax(0,1fr) 206px;gap:30px}
.lead{font-size:15.5px;line-height:1.5;max-width:64ch;margin-top:26px;text-wrap:pretty;user-select:text;-webkit-user-select:text}
.one h2{font-size:17px;font-weight:650;margin:30px 0 4px}
.oh{display:flex;align-items:flex-end;gap:12px;margin:30px 0 2px;min-height:30px}.one .oh h2{margin:0 auto 0 0}
.soft{color:var(--soft)}
.link{color:var(--key);text-decoration:underline;text-underline-offset:2px;border-radius:4px}.link:hover{text-decoration-thickness:2px}
.options{max-width:820px}.opts{margin-top:8px}
.opt{display:grid;grid-template-columns:minmax(150px,230px) minmax(0,1fr);align-items:center;gap:6px 20px;min-height:48px;padding:8px 0;border-top:1px solid var(--line)}
.opt .what{display:grid}.opt small{font-size:12px;line-height:1.35;color:var(--soft)}
.how{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap}
.how .seg{flex-wrap:wrap}
.seg .chips{display:inline-flex;margin-right:7px;vertical-align:-1px}.chips .ink{width:11px;height:11px}.chips .ink+.ink{margin-left:-3px}
.how input[type=range]{width:min(230px,100%);height:22px;accent-color:var(--key)}
.how output{min-width:48px;font-variant-numeric:tabular-nums}
.undo{color:var(--soft);text-decoration:underline;text-underline-offset:2px;border-radius:4px;min-height:24px}.undo:hover{color:var(--ink)}
.dots{display:flex;align-items:center;gap:3px;flex-wrap:wrap}
.sw{width:26px;height:26px;display:grid;place-items:center;border-radius:50%}
.ink{width:18px;height:18px;border-radius:50%;background:var(--c);box-shadow:inset 0 0 0 1px #0000002e}
.sw:hover .ink{transform:scale(1.12)}
.sw[aria-pressed=true]{box-shadow:0 0 0 2px var(--ink)}
.any{position:relative;display:inline-flex;align-items:center;gap:6px;height:28px;margin-left:6px;padding:0 10px;border-radius:14px;background:var(--fill);color:var(--soft)}
.any:hover{background:var(--fill2);color:var(--ink)}.any .ink{margin-left:-4px}
.any input{position:absolute;inset:0;width:100%;height:100%;opacity:0}
.any:focus-within{outline:2px solid var(--key);outline-offset:2px}
.any[data-on]{box-shadow:0 0 0 2px var(--ink);color:var(--ink);font-weight:600}
.well input{width:44px;height:26px;padding:0;border:0;background:none}
.facts dt{font-size:12.5px;color:var(--soft)}.facts dd{margin-bottom:12px;overflow-wrap:anywhere;user-select:text;-webkit-user-select:text}
@container store (max-width:700px){.grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,208px),1fr));gap:20px 16px}.back{padding:11px 12px;gap:6px}.back p{-webkit-line-clamp:3}.back .few{display:none}.top,.body{padding-left:16px;padding-right:16px}.find{order:1;flex:1 1 100%}.find input{width:100%}.head .acts{margin-left:0}.opt{grid-template-columns:minmax(0,1fr)}}
/* (A picture as large as fits with its row of small ones in one look at the window.) */
@container store (max-width:460px){.bar.second{flex-wrap:wrap}.groups{flex:1 1 100%}.groups button{padding:0 7px}.groups{margin-left:-7px}}
@container store (min-width:861px){.one{max-width:min(1240px,max(800px,calc((100vh - 320px)*1.6 + 236px)))}}
@container store (max-width:860px){.stage{grid-template-columns:minmax(0,1fr);gap:22px}.facts{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:0 20px}}
@media (prefers-contrast:more){.store{--soft:var(--ink);--line:color-mix(in srgb,var(--ink) 55%,transparent)}.b,.pick,.find input,.seg{box-shadow:inset 0 0 0 1px var(--line)}}
`;

/** The bar of a theme being tried: Margin's own, the same in every theme. */
export const TRY_STYLE = `
*{box-sizing:border-box}
.try{display:flex;align-items:center;gap:6px;padding:7px 7px 7px 15px;border-radius:13px;background:rgba(28,28,30,.96);color:#fff;font:13px/1.35 -apple-system,system-ui,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.32),0 0 0 1px rgba(255,255,255,.13);white-space:nowrap;user-select:none;-webkit-user-select:none;cursor:default}
span{margin-right:8px;max-width:42ch;overflow:hidden;text-overflow:ellipsis}
button{appearance:none;border:0;margin:0;font:600 13px/1 -apple-system,system-ui,sans-serif;height:29px;padding:0 12px;border-radius:8px;color:#fff;background:rgba(255,255,255,.15);cursor:default}
button:hover{background:rgba(255,255,255,.24)}button.go{background:#fff;color:#1c1c1e}button.go:hover{background:#e6e6ea}
button:focus-visible{outline:2px solid #fff;outline-offset:2px}
@media (prefers-reduced-motion:no-preference){.try{animation:in .2s cubic-bezier(.2,.8,.2,1)}@keyframes in{from{opacity:0;transform:translateY(8px)}}}
`;
