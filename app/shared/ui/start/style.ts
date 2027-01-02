import { panelTokens } from '../easel-style.ts';

// The sky (scene.ts), and on it one window in the look's own design (`.sheet`: ui/own-surfaces.ts `start`). What moves is
// opacity and transform only, once as a page comes in (`.fresh`), but for the clouds and what's under way.
export const STYLE = `
:host{display:block!important;visibility:visible!important;opacity:1!important;pointer-events:auto!important;transform:none!important;filter:none!important}
:host::before,:host::after{content:none!important}
*{box-sizing:border-box}
.start{position:absolute;inset:0;overflow:hidden;container:start/size;color-scheme:light dark;
 background:var(--m-paper);color:var(--m-ink);font:14px/1.45 system-ui,sans-serif;cursor:default;text-align:start;overflow-wrap:anywhere;
 --start-soft:color-mix(in srgb,var(--m-ink) 78%,var(--m-paper));--start-wash:color-mix(in srgb,var(--m-ink) 8%,transparent);
 --start-round:min(16px,var(--m-r));--start-big:min(26px,calc(var(--m-r)*1.7));--start-green:light-dark(#156b38,#87eab0);-webkit-font-smoothing:antialiased}
${panelTokens('.start')}
h1,h2,p,ul,ol,li,button{margin:0;padding:0;font:inherit;list-style:none}

.sky,.sky .tone,.sky .shade{position:absolute;inset:0;overflow:hidden;pointer-events:none}
.sky i,.opening i{position:absolute;display:block}
.sky .shade{background:light-dark(transparent,rgba(5,6,14,.5))}
.sun{left:50%;bottom:-34%;width:90%;aspect-ratio:2;margin-left:-45%;background:radial-gradient(closest-side,rgba(255,246,222,.85),rgba(255,236,200,.28) 45%,transparent)}
.cloud{border-radius:50%;background:radial-gradient(closest-side,rgba(255,255,255,.34),transparent)}
.sky .low{left:-14%;top:56%;width:78%;height:34%}
.sky .right{left:42%;top:68%;width:88%;height:38%}
.sky .high{left:12%;top:26%;width:52%;height:20%;opacity:.5}
.plain .sky{display:none}
.stage,.under{position:absolute;inset:0;display:grid;place-items:center;padding:26px 24px}.under{pointer-events:none}

.start[data-face=hello]{background:light-dark(#fbf4e6,#17171c)}
.start[data-face=hello] .sky{opacity:0}
.hello{display:grid;justify-items:center;text-align:center;gap:0;color:light-dark(#22242e,#f4f1ea);--m-main:light-dark(#22242e,#f4f1ea);--m-on-main:light-dark(#fff,#17171c)}
.opening{position:relative;width:clamp(150px,44cqh,340px);aspect-ratio:1;border-radius:50%;overflow:hidden;margin-block-end:clamp(18px,5cqh,42px);background:#3f72cc}
.opening:after{content:"";position:absolute;inset:0;border-radius:50%;box-shadow:inset 0 10px 22px rgba(4,8,26,.5),inset 0 -2px 5px rgba(255,255,255,.55),inset 0 0 0 1px rgba(10,19,48,.12)}
.opening .air{left:0;right:0;top:0;height:200%;transform:translateY(-50%)}
.opening .sun{bottom:-22%}
.opening .low{left:-30%;top:60%;width:110%;height:30%}
.opening .right{left:30%;top:72%;width:110%;height:30%}
.hello h1{font-size:clamp(30px,7.4cqh,58px);line-height:1.08;font-weight:700}
.hello .lead{font-size:clamp(15px,2.3cqh,19px);margin-block-start:10px;color:light-dark(#4d5060,#c5c3bf)}
.hello .button{margin-block-start:clamp(20px,4.4cqh,38px)!important;min-height:44px!important;padding-inline:30px;font-size:16px;border-radius:min(22px,calc(var(--m-r)*1.7))}

.sheet{display:flex;flex-direction:column;width:min(760px,100%);max-height:100%;min-height:0;overflow:hidden;background:color-mix(in srgb,var(--m-paper) 93%,transparent);color:var(--m-ink);
 border:0;border-radius:var(--start-big);box-shadow:0 0 0 .5px light-dark(#ffffffa6,#ffffff2b),0 2px 6px #0a13301a,0 34px 80px -26px #0a133080}
.bar{flex:none;display:grid!important;grid-template-columns:1fr auto 1fr;align-items:center;min-height:48px;padding:0 14px}
.bar>b{grid-column:2;font-weight:560;font-size:13px}.bar>.dots{grid-column:3}
.back{display:grid;place-items:center;width:28px;height:28px}button.back{border-radius:min(9px,var(--m-r))}
button.back:hover{background:var(--start-wash)}.back svg{display:block;width:17px;height:17px}
.dots{justify-self:end;display:flex;gap:6px;padding-inline-end:4px}
.dots i{width:7px;height:7px;border-radius:min(4px,var(--m-r));background:currentColor;opacity:.22}.dots .past{opacity:.5}.dots .now{width:20px;opacity:1}
.body{flex:0 1 auto;min-height:0;overflow:hidden auto;overscroll-behavior:contain;padding:8px clamp(18px,6cqw,56px) 28px;display:flex;flex-direction:column;align-items:center;gap:0;scrollbar-width:thin}
.body>*{flex:none;max-width:100%}
.foot{flex:none;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px 18px;padding:14px 22px 16px;border-block-start:1px solid var(--m-line)}
.foot .main{min-height:36px!important;padding-inline:22px}

h1{font-size:30px;line-height:1.18;font-weight:680;text-align:center;text-wrap:balance}
h1:focus{outline:none}h2{font-size:1.07em;font-weight:620}
.lead,.note,.detail,.facts{color:var(--start-soft)}.lead{font-size:1.12em;margin-block-start:7px;text-align:center;text-wrap:pretty}
.said{margin-block-start:12px;font-weight:560}
.acts,.line{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.detail{display:grid;justify-items:center;gap:16px;margin-block-start:12px;text-align:center}.detail p{max-width:54ch;text-wrap:pretty}
.detail .acts{justify-content:center}.body>.acts{margin-block-start:16px}
button,select,input{color:inherit;cursor:default;font:inherit;max-width:100%;min-height:26px!important}
button{background:none;border:0;appearance:none;text-align:inherit;white-space:normal}
button:disabled{opacity:.6}
:focus-visible{outline:2px solid var(--m-key);outline-offset:2px}
.link{font-weight:540;text-decoration:underline;text-decoration-color:color-mix(in srgb,currentColor 42%,transparent);text-underline-offset:3px}
.foot .link{text-decoration:none;color:var(--start-soft)}.link:hover,.foot .link:hover{text-decoration:underline}
.button,select{padding:6px 14px;font-weight:560;min-height:32px;border-radius:var(--m-button-r);background:var(--own-button,var(--start-wash));color:var(--own-on-button,var(--m-ink));border:var(--own-button-edge,0)}
.button{height:auto!important;white-space:normal!important;text-align:center}
.main{background:var(--m-main);color:var(--m-on-main)}.button.main{min-height:32px!important}
.button:hover{filter:brightness(.94)}button:active{opacity:.78}
.picker{display:inline-grid;position:relative;max-width:100%}
.picker::after{content:"";position:absolute;inset-inline-end:10px;top:42%;width:5px;height:5px;transform:rotate(45deg);border:solid currentColor;border-width:0 1.5px 1.5px 0;pointer-events:none}
.picker select{appearance:none;height:30px;min-height:28px;padding-block:2px;padding-inline:9px 24px}
.private{display:flex;align-items:center;gap:7px;font-size:.93em}.private svg{display:block;width:16px;height:16px}

.tiles{display:flex;flex-wrap:wrap;justify-content:center;gap:10px;width:100%;margin-block:26px 4px}.tiles>li{width:119px}
.tile{display:grid;justify-items:center;align-content:start;width:100%;min-height:142px!important;height:100%;padding:16px 8px 12px;border-radius:var(--start-round);background:var(--m-surface);box-shadow:0 0 0 1px var(--m-line),0 5px 16px -10px #0a133059;text-align:center;font-weight:600}
.tile small{font-size:.84em;font-weight:400;color:var(--start-soft);line-height:1.3}
.icon{width:66px;height:66px;margin-block-end:9px}
.tile:is(:hover,:focus-visible){background:color-mix(in srgb,var(--m-key) 9%,var(--m-surface))}
.tile .icon{transition:transform .22s cubic-bezier(.3,1.5,.5,1)}.tile:hover .icon{transform:translateY(-3px) scale(1.06)}
.drawn{display:grid;place-items:center;font-size:27px;font-weight:640;color:var(--m-ink);background:var(--start-wash);border-radius:min(17px,calc(var(--m-r)*1.2));transform-origin:center}
.icon.drawn{width:54px;height:54px;margin:6px 6px 15px}.drawn svg{display:block;width:58%;height:58%}

.journey{display:flex;align-items:center;justify-content:center;gap:16px;margin-block:6px 20px}
.big{width:84px;height:84px}.big.drawn{width:68px;height:68px;margin:8px;font-size:32px}
.trail{display:flex;gap:9px;color:var(--m-key)}
.trail i{width:7px;height:7px;border-radius:min(4px,var(--m-r));background:currentColor;opacity:.28}.there .trail i{opacity:1}
.done{position:relative}.yes{position:absolute;inset-inline-start:calc(50% + 18px);top:56px;display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:light-dark(#1c7a42,#2f9a5b);color:#fff;box-shadow:0 0 0 3px var(--m-paper)}.yes svg{display:block;width:21px;height:21px}
.tally{display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin-block-start:20px}
.tally div{display:grid;justify-items:center;min-width:104px;padding:12px 14px;border-radius:var(--start-round);background:var(--m-surface);box-shadow:0 0 0 1px var(--m-line);color:var(--start-soft);font-size:.93em}
.tally b{font-size:27px;line-height:1.15;font-weight:680;color:var(--m-ink);font-variant-numeric:tabular-nums}
.chips{display:flex;flex-wrap:wrap;justify-content:center;gap:7px;margin-block-start:14px}
.chips span{display:flex;align-items:center;padding:5px 12px 5px 10px;border-radius:min(15px,var(--m-r));background:var(--start-wash);font-weight:540}
.swatch{display:inline-block;flex:none;width:11px;height:11px;margin-inline-end:8px;border-radius:min(6px,var(--m-r))}
.facts{display:grid;gap:4px;margin-block-start:18px;text-align:center}.facts p{display:flex;justify-content:center;align-items:center;flex-wrap:wrap;gap:4px 8px}

.list{width:100%;margin-block-start:22px;background:var(--m-surface);border:1px solid var(--m-line);border-radius:var(--start-round);overflow:hidden}
.item+.item,.option+.option{border-block-start:1px solid var(--m-line)}
.row{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:12px;align-items:center;width:100%;padding:8px 16px;min-height:52px;font-size:1.05em;font-weight:500}
.row:focus-visible{outline-offset:-3px}.row:is(:hover,:focus-visible){background-color:color-mix(in srgb,var(--m-key) 10%,transparent)}
.at{color:var(--start-soft);font-size:.9em;font-weight:400}
.inside{padding:0 16px 20px 52px;display:grid;gap:14px;justify-items:start}.inside>*,.line>*,.option>*{min-width:0}.inside p{max-width:58ch;text-wrap:pretty}
.steps [aria-expanded=true]{font-weight:640}
.dot{display:grid;place-items:center;width:24px;height:24px;border-radius:min(12px,var(--m-r));font-size:.86em;font-weight:650;background:var(--start-wash)}.dot svg{display:block;width:16px;height:16px}
[aria-expanded=true] .dot{background:var(--m-main);color:var(--m-on-main)}
.dot.done{background:color-mix(in srgb,var(--start-green) 17%,transparent);color:var(--start-green)}
.sketch{width:min(340px,100%);padding:9px 12px 12px;border-radius:min(12px,var(--m-r));border:1px solid var(--m-line);background:var(--m-paper);box-shadow:0 12px 26px -18px #0a133080;color:var(--m-ink);font-size:.93em}
.sketch .lights{display:flex;gap:5px;margin-block-end:9px}.lights i{width:8px;height:8px;border-radius:50%;background:var(--m-ink);opacity:.16}
.sketch p{max-width:none}.sketch .line{flex-wrap:nowrap;gap:9px;padding:7px 9px;border-radius:min(8px,var(--m-r));background:var(--start-wash)}.sketch .line b{flex:1;font-weight:560;text-align:start}
.sketch img{width:24px;height:24px}.folder svg{display:block;width:26px;height:22px}
.sketch .keys{display:flex;justify-content:flex-end;gap:7px;margin-block-start:9px}
.sketch .bars{display:flex;gap:12px}.bars>span{flex:1;display:grid;align-content:start;gap:4px;height:62px;padding:6px;border-radius:min(8px,var(--m-r));border:1.5px solid var(--m-line);background:var(--start-wash)}.bars>.on{border-color:var(--m-key)}
.bars i{height:7px;border-radius:4px;background:var(--m-ink);opacity:.2}.bars .two i+i{width:62%}.bars .on i{background:var(--m-key);opacity:1}.sketch .plus{font-size:1.25em;line-height:1}
.b{padding:3px 11px;border-radius:min(6px,var(--m-r));background:var(--start-wash)}.b.go{background:var(--m-main);color:var(--m-on-main);font-weight:600}
.toggle{width:34px;height:20px;border-radius:min(10px,var(--m-r));background:var(--m-key)}.toggle i{display:block;width:16px;height:16px;margin:2px 2px 2px 16px;border-radius:min(8px,var(--m-r));background:var(--m-paper)}
.tick{display:grid;place-items:center;width:18px;height:18px;border-radius:min(5px,var(--m-r));background:var(--m-key);color:var(--m-paper)}.tick svg{display:block;width:14px;height:14px}

.looks{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;width:100%;margin-block-start:22px;padding:4px}
.look{display:block;width:100%;font-size:.97em;font-weight:540}
.look img{display:block;width:100%;height:auto;aspect-ratio:1.6;object-fit:cover;object-position:top;border-radius:min(12px,var(--start-round));box-shadow:0 0 0 1px var(--m-line),0 10px 22px -14px #0a133080;margin-block-end:8px;transition:transform .2s cubic-bezier(.3,1.4,.5,1)}
.look:hover img{transform:translateY(-2px)}.look[aria-checked=true] img{box-shadow:0 0 0 3px var(--m-paper),0 0 0 5.5px var(--m-key)}
.look[aria-checked=true]{font-weight:650}.look[aria-checked=true]:after{content:" ✓"}.look:focus-visible{outline-offset:6px}

.caps{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;width:100%;margin-block-start:22px}
.cap{display:grid;justify-items:center;gap:9px;padding:16px 10px 14px;border-radius:var(--start-round);background:var(--m-surface);box-shadow:0 0 0 1px var(--m-line);color:var(--start-soft);text-align:center}
kbd{padding:5px 12px 6px;border-radius:min(8px,var(--m-r));background:var(--m-paper);color:var(--m-ink);font:600 16px/1.3 system-ui,sans-serif;box-shadow:0 0 0 1px var(--m-line),0 2px 0 color-mix(in srgb,var(--m-ink) 24%,var(--m-paper))}
.option{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 16px}.option>div{flex:1}
.beta{display:inline-block;margin-inline-start:7px;padding:0 6px;border-radius:min(6px,var(--m-r));background:var(--start-wash);font-size:11px;font-weight:600;line-height:18px;vertical-align:1px}
.choices .row{min-height:46px}input{width:20px;accent-color:var(--m-key)}summary{padding-block:5px}details{text-align:start}
.favicon{width:22px;height:22px}.body>.line{margin-block-end:12px;color:var(--start-soft)}
.windows{position:absolute;inset:6px auto auto 8px;display:flex;gap:0;direction:ltr}
.windows button{display:grid;place-items:center;width:24px;height:28px}
.windows i{display:grid;place-items:center;width:13px;height:13px;background:var(--start-dot);color:transparent;font:600 11px/1 system-ui;border-radius:50%;border:1px solid #0002}
.windows:is(:hover,:focus-within) i{color:#222}
.sr{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
.start:is([data-look=dos],[data-look=pixel],[data-look=macintosh]) h1{font-size:32px}

@media(prefers-reduced-motion:no-preference){
 .start:not(.still) .cloud{animation:start-drift 46s ease-in-out infinite alternate}
 .start:not(.still) .right{animation-duration:62s;animation-direction:alternate-reverse}
 .sky .tone.in{animation:start-in 1s ease both}
 .start:not(.still)[data-face=hello] .sky{transition:opacity .4s ease}
 .start:not(.still) .opening .air{animation:start-dawn 2.6s cubic-bezier(.3,.1,.2,1) both}
 .start:not(.still) .opening .sun{animation:start-sun 2.8s .3s cubic-bezier(.2,.7,.2,1) both}
 .start:not(.still) .hello>:not(.opening){animation:start-up .7s .5s cubic-bezier(.2,.8,.2,1) both}
 .start:not(.still) .hello>.lead{animation-delay:.6s}.start:not(.still) .hello>.button{animation-delay:.72s}
 .start.through .hello>:not(.opening){animation:start-out .18s ease both}
 .start.through .opening{animation:start-through .66s cubic-bezier(.6,0,.75,.4) both}
 .start.through .sky{animation:start-in .3s .34s ease both}
 .fresh:not(.still) .stage .sheet{animation:start-sheet .46s cubic-bezier(.2,.9,.25,1) both}
 .turned.fresh:not(.still) .stage .sheet{animation:start-in .24s ease both}
 .under .sheet{animation:start-out .2s .14s ease both}
 .fresh:not(.still) .stage :is(.tiles>li,.tally>div,.cap){animation:start-up .42s cubic-bezier(.2,.9,.25,1) both;animation-delay:calc(60ms + 34ms*var(--start-n,0))}
 .busy .trail i{animation:start-trail 1.1s ease-in-out infinite;animation-delay:calc(.14s*var(--start-n,0))}
 .fresh:not(.still) .stage .yes{animation:start-pop .42s .3s cubic-bezier(.3,1.6,.5,1) both}
}
@media(prefers-reduced-motion:reduce){.tile .icon,.look img{transition:none}}
@keyframes start-drift{to{transform:translateX(9%)}}
@keyframes start-in{from{opacity:0}to{opacity:1}}
@keyframes start-out{to{opacity:0}}
@keyframes start-up{from{opacity:0;transform:translateY(12px)}}
@keyframes start-sheet{from{opacity:0;transform:translateY(16px) scale(.985)}}
@keyframes start-dawn{from{transform:none}}
@keyframes start-sun{from{opacity:0;transform:translateY(34%)}}
@keyframes start-through{to{transform:scale(9)}}
@keyframes start-trail{40%{opacity:1;transform:scale(1.35)}80%{opacity:.28}}
@keyframes start-pop{from{opacity:0;transform:scale(.3)}}

@container start (width < 620px){
 .stage,.under{padding:14px 12px}.tiles{gap:9px}.tiles>li{width:112px}.looks{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}h1{font-size:25px}
 .inside{padding-inline:16px}.foot{padding-inline:16px}.tally div{min-width:86px;padding-inline:10px}
}
@container start (height < 560px){.stage,.under{padding-block:12px}.journey{margin-block:0 10px}.big{width:60px;height:60px}.big.drawn{width:50px;height:50px;margin:5px}.yes{top:36px}.tiles,.looks,.list,.caps{margin-block-start:14px}}
@container start (width < 335px){.looks{grid-template-columns:minmax(0,1fr)}}
@media(prefers-contrast:more){.start{--start-soft:var(--m-ink)}.sheet{background:var(--m-paper)}.sheet,.list,.tile,.look img,.button,select{border:1px solid currentColor}}
@media(prefers-reduced-transparency:reduce){.sheet{background:var(--m-paper)}.start{--start-wash:color-mix(in srgb,var(--m-ink) 12%,var(--m-paper))}}
`;
