export const EDIT = `@layer own{
.editor{max-width:620px;margin:auto}
.tabs,.step{padding:3px;gap:2px}
.tabs{margin:2px 0 12px}
.step{flex-wrap:wrap;flex-shrink:1}
.option,.reset{min-height:25px;padding:3px 7px;border-radius:max(0px,var(--round) - 3px);font-size:12px}
.option{flex:1;white-space:nowrap}
.option[aria-pressed=true]{background:var(--m-surface);box-shadow:0 1px 3px #0002,inset 0 0 0 1px var(--m-line);font-weight:600}
.tabs .option{font-size:13px;min-height:28px}
.reset{min-width:25px;color:var(--quiet);font-variant-numeric:tabular-nums}
.group{margin:14px 0}
.group h3{padding-bottom:6px;border-bottom:1px solid var(--m-line)}
.property{display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:39px;padding:5px 0}
.property.wide{display:block}
.wide>.property-name{display:block;margin-bottom:5px}
.property-name{flex:1}
.property .selector{flex:1.4;padding:4px 6px}
.swatches,.alternatives{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.swatches{justify-content:space-between;padding:3px}
.swatch,.well{position:relative;display:grid;place-items:center;width:23px;height:23px;border:1px solid var(--m-line);border-radius:50%}
.swatch[aria-pressed=true],.well:focus-within{outline:2px solid var(--m-ink);outline-offset:1px}
.well{background:var(--wash);font-size:18px;line-height:1;overflow:hidden}
.well input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}
.alternatives .option{flex:none;color:var(--quiet);font-size:11px;min-height:21px}
.alternatives .option[aria-pressed=true]{color:var(--m-ink)}
.editor .actions{margin-bottom:10px}
.editor .link{margin:0}
.editor>details{margin-top:12px}
.editor summary{font-size:13px;font-weight:550}
.editor .hold{flex:1;touch-action:none}
.editor .hold[aria-pressed=true]{box-shadow:inset 0 0 0 2px var(--m-key)}
.switch{position:relative;flex:none;width:32px;height:19px;border-radius:10px;background:var(--quiet)}
.switch[aria-checked=true]{background:var(--m-main)}
.switch::after{content:'';position:absolute;width:13px;height:13px;left:3px;top:3px;border-radius:50%;background:var(--m-paper)}
.switch[aria-checked=true]::after{left:16px;background:var(--m-on-main)}
.editor .day{margin:14px 0 6px}
.tabs .count{margin-left:6px;font-weight:400;font-variant-numeric:tabular-nums}
.entry{border-top:1px solid var(--m-line);padding:4px 0}
.entry .disclose{flex:1;text-align:left;justify-content:start;min-height:35px;padding:4px 0}
.disclose>span{flex:1}
.disclose .note,.entry .note{display:block;font-weight:400}
.entry .part{margin:6px 0;min-height:27px;padding-left:16px;font-size:12px}
.entry .actions{padding-inline-start:16px}
.entry .wish{padding:4px 16px;font-style:italic}
.editor .message:not(:empty){padding:7px 0}
.editor .confirm{padding:10px;background:var(--wash);border-radius:var(--round)}
}`;
