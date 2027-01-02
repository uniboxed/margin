// In the closed root, below each built-in theme's own shared rules for cards, buttons, fields and title bars.
export const STYLE = `@layer own{
*{box-sizing:border-box;min-width:0}
[hidden],.folded:empty,.actions:empty,.note:empty,.warning:empty,.line:empty,.answer:empty{display:none!important}
.panel{--quiet:var(--own-muted,color-mix(in srgb,var(--m-ink) 76%,var(--m-paper)));--round:min(12px,var(--m-button-r));--wash:color-mix(in srgb,var(--m-ink) 8%,var(--m-paper));overflow-wrap:anywhere;user-select:none;-webkit-user-select:none}
.panel,.scroll{overscroll-behavior:contain}
button,input,textarea,select,summary{color:inherit;font:inherit;line-height:1.35}
button,summary,select{cursor:pointer}
button{appearance:none;display:inline-flex;justify-content:center;align-items:center;background:none;border:0;padding:0;gap:6px;max-width:100%;text-align:inherit;overflow-wrap:anywhere;border-radius:var(--round)}
button:disabled{opacity:.52;cursor:default}
button:not(:disabled):is(:hover,[m-hover]),summary:hover{background-color:var(--m-line)}
button:not(:disabled):active{transform:scale(.97)}
:focus-visible{outline:2px solid var(--m-key);outline-offset:1px}
h2,h3,p,ul,pre{margin:0}
h2{font-size:18px;line-height:1.28;font-weight:650}
h3{font-size:1em;font-weight:620}
p,li{line-height:1.5}
ul{padding-inline-start:1.45em}
pre,code{white-space:pre-wrap;background:var(--wash);border-radius:4px;font:12px/1.5 ui-monospace,monospace}
pre{padding:10px}
.answer,.sent,.person,.card p,.card h3,pre,code{cursor:text;user-select:text;-webkit-user-select:text}
.icon{flex:none;width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.head .write{margin-right:6px}
.i-stop{fill:currentColor}
.icon:is(.i-down,.i-next,.i-out){width:13px;height:13px;opacity:.72}
.note,summary{color:var(--quiet);font-size:12px;line-height:1.45}
summary{padding:5px 0}
.btn,.field,.step,.tabs,.selector{border-radius:var(--round);background:var(--wash);border:var(--own-button-edge,1px solid transparent)}
.btn,.link,.tool{min-height:28px;font-weight:550}
.btn{background:var(--own-button,var(--wash));color:var(--own-on-button,inherit);padding:4px 11px;text-align:center;flex:0 0 auto}
.btn.main{background:var(--m-main);color:var(--m-on-main)}
.link{font-size:inherit;min-height:22px;text-decoration:underline;text-underline-offset:2px;display:inline;padding:0 2px}
.tool,.send{width:28px;height:28px;padding:0;flex-shrink:0}
.head,.pair,.actions,.tools,.small,.choice,.line,.warning,.step,.tabs{display:flex;align-items:center;gap:7px}
.head,.tools,.small,.warning{flex:none}
.head{min-height:44px;padding:6px 9px 6px 13px;gap:3px}
.head>span.title{align-content:center}
.title{flex:1;gap:4px;font-weight:650;text-align:left;justify-content:start;min-height:30px;padding:0 4px}
.beta{flex:none;padding:0 6px;margin-inline:2px;border-radius:min(6px,var(--m-button-r));background:color-mix(in srgb,currentColor 13%,transparent);font-size:11px;font-weight:600;line-height:18px}
.cut{white-space:nowrap;text-overflow:ellipsis;overflow:hidden;display:block}
.scroll{flex:1 1 auto;overflow-y:auto;overflow-x:hidden;padding:8px 14px 14px;scrollbar-width:thin}
.actions{flex-wrap:wrap;margin-top:10px}
.actions .link{margin-left:auto}
.card{padding:12px;margin-top:10px;border:1px solid var(--m-line);border-radius:min(16px,var(--m-r));background:var(--m-surface)}
.card>p,.card>label,.card>.field,.card>.choices,.card>.privacy,.card>details,.answer>*+*,.turn>.note,.answer:not(:empty),.line:not(:empty){display:block;margin-top:8px}
.card>label>.field{margin-top:4px;height:auto!important;padding-block:7px!important;line-height:1.4!important;field-sizing:content;max-height:12em;overflow-y:auto}
.did{padding:8px 8px 8px 12px}
.did h3,.here{display:flex;align-items:center;gap:7px;font-weight:550}
.did h3 .icon{color:var(--m-key)}
.result{display:flex;gap:10px;align-items:center;justify-content:space-between}
.result>.actions{margin-top:0;flex:none}
.field,.selector{display:block;width:100%;background:var(--wash);font-size:13px;line-height:1.4;color:var(--m-ink);padding:7px 10px;outline-offset:0;resize:none}
.turn.person{display:flex;flex-direction:column;align-items:flex-end}
.turn.person>h3{width:fit-content;max-width:88%;padding:8px 12px;border-radius:min(16px,var(--m-r));background:color-mix(in srgb,var(--m-key) 13%,var(--m-surface));color:var(--m-ink);font-weight:450;white-space:pre-wrap;line-height:1.4}
.turn+.turn{margin-top:12px}
.turn+.person{margin-top:20px}
.turn .change{display:flex;align-items:center;margin:10px 0;gap:10px}
.change::after{content:'';flex:1;border-top:1px solid var(--m-line)}
.earlier{min-height:150px}
.earlier input{margin-bottom:6px}
.choice{padding:9px 0;width:100%;justify-content:space-between;min-height:35px;border-radius:0;text-align:left;font-weight:500;gap:9px}
.choice>span:first-child{flex:1}
.choice .note{flex:0 1 auto;max-width:55%;text-align:right;font-weight:400}
.choice+.choice,.ai+.ai,.other{border-top:1px solid var(--m-line)}
.privacy{margin-top:10px}
.privacy .link{color:var(--m-ink)}
.pair{justify-content:space-between}
.embedded>h3{padding:0 0 10px}
.ais .card{margin-top:0;padding:1px 12px}
.ais .other{padding:8px 0}
.plan,.ai>.card{margin:0 0 10px}
.plan>*+*{margin-top:8px}
progress{accent-color:var(--m-key);width:100%;display:block;height:8px}
.radio{flex:none;width:17px;height:17px;border-radius:50%;border:1.5px solid var(--quiet)}
.radio[aria-checked=true]{border:5px solid var(--m-key);background:var(--m-paper)}
.composer{flex:none;margin:2px 10px 10px;border-radius:min(var(--m-r),15px);padding:8px 9px 7px;background:var(--m-surface);border:1px solid var(--m-line)}
.composer:focus-within{border-color:var(--m-key)}
.composer textarea{display:block;resize:none;outline:0;border:0;box-shadow:none;background:transparent;min-height:25px;max-height:108px;overflow-y:auto;font-size:14px;line-height:18px;width:100%;padding:3px;caret-color:var(--m-key)}
.composer textarea::placeholder,.field::placeholder{color:var(--quiet);opacity:1}
.tools{justify-content:space-between;margin-top:4px}
.models .check{color:var(--m-key);font-weight:650}
.models h3,.models+.choice,.choices h3:not(:first-child){margin-top:13px}
.models .choice{padding:7px 0}
.choice .picked{display:block;text-align:left;max-width:none}
.credit{font-size:11px}
.tools .pick{display:flex;color:var(--quiet);font-size:12px;padding:4px;gap:3px;min-width:0}
.send{margin-left:auto;min-width:0!important;padding:0!important}
.send:disabled .icon{color:var(--quiet)!important;-webkit-text-fill-color:currentColor}
.warning{padding:4px 13px;justify-content:space-between;max-height:7em;overflow:auto}
.small{padding:6px;gap:4px;min-height:41px}
.panel[data-look=beos].minimized{padding:0!important;background:var(--m-paper)!important}
.panel[data-look=beos].minimized::before{inset:0!important}
.panel[data-look=beos] .head{justify-content:end}
.small .btn{padding-inline:8px}
.small .open{flex:1;justify-content:start;font-weight:550;gap:8px;padding:0 6px;height:29px}
.mark{display:inline-grid;place-items:center;min-width:16px;height:16px;font-weight:700;color:var(--m-key)}
.mark .icon{stroke-width:2}
[data-kind=question] .mark,[data-kind=error] .mark{background:var(--m-main);color:var(--m-on-main);border-radius:50%;font-size:11px}
.pulse{display:inline-flex;gap:2px;align-items:center;flex:none}
.pulse i{display:block;width:4px;height:4px;border-radius:var(--round);background:var(--m-key)}
@media(prefers-reduced-motion:no-preference){
 .pulse i{animation:beat 1s ease-in-out infinite alternate}
 .pulse i:nth-child(2){animation-delay:-.33s}.pulse i:last-child{animation-delay:-.66s}
 @keyframes beat{from{opacity:.32;transform:translateY(1px)}to{opacity:1;transform:translateY(-1px)}}
}
.live{position:absolute!important;overflow:hidden;width:1px;height:1px;clip-path:inset(50%);white-space:nowrap}
.start h2{margin-bottom:12px}
.look{display:block;width:100%;text-align:left;margin:0 0 12px}
.look .caption{display:flex;gap:6px;flex-wrap:wrap;margin:5px 2px 0;font-weight:550}
.look .note{font-weight:400}
.sample{display:flex;width:100%;height:clamp(67px,10vh,119px);border-radius:var(--round);overflow:hidden;text-align:left;background:#fffefa;color:#1b1a1a;border:1px solid var(--m-line);font:600 12px/1.2 Georgia,serif}
.sample .side{width:33%;padding:5px;font:600 9px/1.45 system-ui}
.sample .page{flex:1;padding:10px;font-size:15px}
.sample i{display:block;height:9px;background:currentColor;opacity:.16;border-radius:3px;margin-top:4px}
.sample small{display:block;font-size:9px;margin-bottom:7px}
.kitchen .side{color:#882e34;background:repeating-linear-gradient(#d6503924 0 5px,transparent 5px 10px),repeating-linear-gradient(90deg,#d6503924 0 5px,#fff2da 5px 10px)}
.train .side{background:#102e2a;color:#f4cb74}
.train{background:#1c1e22;color:#f3f3f4}
.edition .side{background:#f6f2e7;color:#161719;font-family:Georgia,serif}
.suggest{display:flex;justify-content:start;width:100%;min-height:31px;padding:4px 2px}
.suggest::before{content:'↗';color:var(--quiet);margin-right:3px}
@media(prefers-contrast:more){.panel{--quiet:var(--m-ink)}.btn,.card,.field,.composer{border:1px solid currentColor}}
@media(prefers-reduced-transparency:reduce){.panel{backdrop-filter:none;background-color:var(--m-paper)}}
}`;
