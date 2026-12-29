import { panelTokens } from '../easel-style.ts';

export const STYLE = `
:host{display:block!important;visibility:visible!important;opacity:1!important;pointer-events:auto!important;transform:none!important;filter:none!important}
:host::before,:host::after{content:none!important}
*{box-sizing:border-box}
.start{position:absolute;inset:0;overflow:auto;overscroll-behavior:contain;container:start/size;color-scheme:light dark;
 background:var(--m-paper);color:var(--m-ink);font:14px/1.45 system-ui,sans-serif;cursor:default;text-align:start;overflow-wrap:anywhere;
 --soft:color-mix(in srgb,var(--m-ink) 78%,var(--m-paper));--wash:color-mix(in srgb,var(--m-ink) 8%,transparent);
 --round:min(16px,var(--m-r));--green:light-dark(#156b38,#87eab0);-webkit-font-smoothing:antialiased}
${panelTokens('.start')}
.start.welcome[data-theme=arcadia]:not([data-look]){
 background:linear-gradient(158deg,light-dark(#ddd9f8,#332c5e),light-dark(#cdc6f1,#282249) 52%,light-dark(#bfb7ec,#1f1a3b));
 --soft:color-mix(in srgb,var(--m-ink) 84%,var(--m-paper))}
.welcome .list{box-shadow:0 1px 2px #2a1f6b14,0 16px 36px -20px #2a1f6b66}
h1,h2,p,ul,ol,li,button{margin:0;padding:0;font:inherit;list-style:none}
h1{font-size:2.4em;line-height:1.18;font-weight:680;text-wrap:balance}
h1:focus{outline:none}h2,.lead{font-size:1.21em;line-height:1.45}h2{font-weight:620}
.lead,.note,.at{color:var(--soft)}.lead{margin-block-start:7px;text-wrap:pretty}
.col{width:min(560px,100% - 48px);margin-inline:auto;padding-block:clamp(36px,42cqh - 262px,190px) 40px}
.welcome .col{padding-block-start:clamp(52px,45cqh - 260px,226px)}
.welcome.many .col{padding-block-start:clamp(42px,45cqh - 334px,176px)}
.welcome.many .section,.welcome.many .end{margin-block-start:26px}
.wide{width:min(720px,100% - 48px)}
.mark{display:block;width:84px;height:84px;margin:-8px 0 22px -9px}
.line>.acts{margin-inline-start:auto}
.line,.under,.acts,footer,.option,.facts p{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.spacer{flex:1}.under,footer,.option{justify-content:space-between}.under{margin-block-start:16px}
.section{margin-block:38px 10px}.welcome .section{margin-block-start:44px}
.end{margin-block-start:42px;font-size:.97em}.gap{margin-block-start:32px}
button,select,input{color:inherit;cursor:default;font:inherit;max-width:100%;min-height:26px!important}
.button{height:auto!important;white-space:normal!important}
.button.main{min-height:32px!important}
button{background:none;border:0;appearance:none;text-align:inherit;white-space:normal}
button:disabled{opacity:.6}
:focus-visible{outline:2px solid var(--m-key);outline-offset:2px}
.link{font-weight:540;text-decoration:underline;text-decoration-color:color-mix(in srgb,currentColor 42%,transparent);text-underline-offset:3px}
.under .link,.section .link{text-decoration:none;color:var(--soft)}
.link:hover{text-decoration:underline}
.button,select{padding:6px 14px;font-weight:560;min-height:32px;border-radius:var(--m-button-r);background:var(--own-button,var(--wash));color:var(--own-on-button,var(--m-ink));border:var(--own-button-edge,0)}
.picker{display:inline-grid;position:relative;max-width:100%}
.picker::after{content:"";position:absolute;inset-inline-end:10px;top:42%;width:5px;height:5px;transform:rotate(45deg);border:solid currentColor;border-width:0 1.5px 1.5px 0;pointer-events:none}
.picker select{appearance:none;height:30px;min-height:28px;padding-block:2px;padding-inline:9px 24px}.main{background:var(--m-main);color:var(--m-on-main)}
.button:hover{filter:brightness(.94)}button:active{opacity:.78}
.list{background:var(--m-surface);border:1px solid var(--m-line);border-radius:var(--round);overflow:hidden}
.swatch{display:inline-block;width:12px;height:12px;margin-inline-end:8px;border-radius:50%}.item{position:relative}.stop{position:absolute;inset-inline-end:14px;top:16px}
.item+.item,.option+.option{border-block-start:1px solid var(--m-line)}
.row{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:12px;align-items:center;width:100%;padding:8px 16px;min-height:62px;font-size:1.08em;font-weight:560}
.row:focus-visible{outline-offset:-3px}
.row:is(:hover,:focus){background-color:color-mix(in srgb,var(--m-key) 10%,transparent)}
.at{display:flex;align-items:center;gap:10px;font-size:.9em;font-weight:400}
.chevron{width:7px;height:7px;border:solid currentColor;border-width:1.5px 1.5px 0 0;transform:rotate(45deg);margin-inline:5px}
:dir(rtl) .chevron{transform:rotate(-135deg)}[aria-expanded=true] .chevron{transform:rotate(135deg)}
.icon{width:36px;height:36px;display:grid;place-items:center;border-radius:9px}span.icon{background:var(--wash)}
.inside{padding:0 16px 18px 64px;display:grid;gap:14px;justify-items:start}
.inside>*,.line>*,.facts,.option>*{min-width:0}.inside p{max-width:54ch;text-wrap:pretty}
.steps .row{min-height:54px;font-weight:460}.steps .inside{padding-inline-start:50px}
.steps [aria-expanded=true]{font-weight:620}
.dot,.yes{display:grid;place-items:center;width:22px;height:22px;border-radius:50%;font-weight:700}
.dot:empty:before{content:"";width:10px;height:10px;border-radius:50%;border:1.5px solid currentColor}
[aria-expanded=true] .dot{background:color-mix(in srgb,var(--m-key) 16%,transparent)}
[aria-expanded=true] .dot:before{background:var(--m-key);border-color:var(--m-key)}
.done,.yes{background:color-mix(in srgb,var(--green) 17%,transparent);color:var(--green)}
.yes{width:48px;height:48px;font-size:1.85em;margin-block-end:20px}
.sketch{border:1px solid var(--m-line);border-radius:var(--round);display:grid;grid-template-columns:2fr 3fr;align-items:center;gap:8px;padding:7px;font-size:.9em;max-width:100%}
.sketch span{padding:6px;background:var(--wash);border-radius:5px}.sketch b{padding:4px;border:2px solid var(--m-key);border-radius:5px}
.looks{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px 20px;margin-block-start:14px}
.look{display:block;width:100%;font-size:.97em;font-weight:540}.look img{display:block;width:100%;height:auto;aspect-ratio:1.6;border-radius:min(12px,var(--round));box-shadow:0 0 0 1px var(--m-line),0 8px 20px -14px #0006;margin-block-end:9px}
.look:hover img{outline:2px solid var(--m-key)}.look[aria-checked=true] img{box-shadow:0 0 0 3px var(--m-paper),0 0 0 5.5px var(--m-key)}
.look[aria-checked=true]{font-weight:650}.look[aria-checked=true]:after{content:" ✓"}
.look:focus-visible{outline-offset:6px}.facts{display:grid;gap:4px;flex:1 1 240px}
footer{margin-block-start:30px;padding-block:18px 6px;border-top:1px solid var(--m-line);align-items:flex-end;gap:20px}
footer .main{min-height:36px;padding-inline:20px}.next{position:sticky;bottom:0;padding-block:8px;background:var(--m-paper);display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap}
.option{padding:16px;flex-wrap:nowrap}.option>div{flex:1}.choices{max-height:52cqh;overflow:auto}.choices .row{min-height:48px}
input{width:20px;accent-color:var(--m-key)}summary{padding-block:5px}.detail{display:grid;gap:10px}
.windows{position:absolute;inset:6px auto auto 8px;display:flex;gap:0;direction:ltr}
.windows button{display:grid;place-items:center;width:24px;height:28px}
.windows i{display:grid;place-items:center;width:13px;height:13px;background:var(--dot);color:transparent;font:600 11px/1 system-ui;border-radius:50%;border:1px solid #0002}
.windows:is(:hover,:focus-within) i{color:#222}
.sr{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
.start[data-look=dos],.start[data-look=pixel]{font-size:16px;--soft:var(--m-ink)}
.start:is([data-look=dos],[data-look=pixel],[data-look=macintosh]) h1{font-size:32px}
.start:is([data-look=dos],[data-look=pixel],[data-look=macintosh]) :is(.row,h2,.lead){font-size:16px}
.start[data-look=luna] h1{font-size:27px}.start[data-look=duolingo] h1{font-weight:800}
@container start (height < 670px) or (width < 560px){
 .wide :is(.look,.link,.button,select){scroll-margin-block:12px 62px}
 .wide footer{display:contents}.wide footer .facts{margin-block-start:24px}
 .wide footer .next{border-block-start:1px solid var(--m-line);margin-block-start:10px}
}
@container start (height < 670px) and (width >= 560px){
 .wide{padding-block-start:24px}.wide .section{margin-block-start:24px}
 .wide .looks{row-gap:14px}.wide .look img{max-height:18cqh;object-fit:cover;object-position:top}
}
@container start (width < 560px){
 .col{width:calc(100% - 32px)}.looks{grid-template-columns:repeat(2,minmax(0,1fr))}h1{font-size:2em}
 .row{gap:7px;padding-inline:10px}.inside{padding-inline:14px}.option{flex-wrap:wrap}.option>div{flex-basis:100%}
 .at{max-width:110px}.section,.welcome .section,.gap,.end{margin-block-start:22px}
}
@container start (width < 335px){.looks{grid-template-columns:minmax(0,1fr)}.at{max-width:82px}.steps .inside{padding-inline:12px}}
@media(prefers-contrast:more){.start{--soft:var(--m-ink)}.list,.look img,.button,select{border:1px solid currentColor}}
@media(prefers-reduced-transparency:reduce){.start{--wash:color-mix(in srgb,var(--m-ink) 12%,var(--m-paper))}}
`;
