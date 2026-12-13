import { prepareHover } from './host-hover.ts';

// Margins move the page and its overlays together, including during a resize.
// The strip sits outside the page's box, so its panes, toolbar and native hit
// testing keep using the same measured content rectangle.
const TAB_STRIP_CSS = `
[m-tab-position]{--m-strip-size:40px}
[m-tab-position=top]{--m-tabs-top:var(--m-strip-size)}
[m-tab-position=bottom]{--m-tabs-bottom:var(--m-strip-size)}
[m-tab-position=vertical]{--m-strip-size:52px}
[m-tab-position=vertical][m-sidebar-side=left]{--m-tabs-left:var(--m-strip-size)}
[m-tab-position=vertical][m-sidebar-side=right]{--m-tabs-right:var(--m-strip-size)}
[m-tab-position] :is(m-page,m-launcher,m-page-loader:not([m-default]),.card-edge,.page-over){
  margin:var(--m-tabs-top,0px) var(--m-tabs-right,0px) var(--m-tabs-bottom,0px) var(--m-tabs-left,0px)!important
}
m-tab-strip{display:block;position:absolute;box-sizing:border-box;pointer-events:auto;overscroll-behavior:contain;
  overflow:hidden auto;scrollbar-width:none;color:var(--m-strip-ink,var(--fg,inherit));padding:3px 4px;scroll-padding:4px}
m-tab-strip::-webkit-scrollbar{display:none}
:is([data-sidebar=hidden],[data-sidebar=peek]):not(.framed,[m-background]) m-tab-strip{
  background-color:var(--m-strip-ground,var(--ground,Canvas))}
m-tab-strip[horizontal]{left:0;right:0;height:var(--m-strip-size);overflow:auto hidden;padding:3px 2px}
[m-tab-position=top] m-tab-strip{bottom:calc(100% + var(--m-strip-edge,0px))}
[m-tab-position=bottom] m-tab-strip{top:calc(100% + var(--m-strip-edge,0px))}
[m-tab-position=vertical] m-tab-strip{top:0;bottom:0;width:var(--m-strip-size)}
[m-tab-position=vertical][m-sidebar-side=left] m-tab-strip{right:calc(100% + var(--m-strip-edge,0px))}
[m-tab-position=vertical][m-sidebar-side=right] m-tab-strip{left:calc(100% + var(--m-strip-edge,0px))}
m-tab-strip > [m-drop=tabs]{display:flex;flex-direction:column;align-items:stretch;gap:4px;min-height:100%}
m-tab-strip[horizontal] > [m-drop=tabs]{flex-direction:row;width:max-content;min-width:100%;align-items:center}
m-tab-strip [m-drag=tab]{position:relative;flex:none}
m-tab-strip[horizontal] [m-drag=tab]{width:clamp(116px,15vw,200px)}
m-tab-strip .today{display:contents}
m-tab-strip .line-icon{fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round}
m-tab-strip .m-landing{visibility:hidden}
m-tab-strip .tab.m-dragging{opacity:.35}
m-tab-strip [m-drop=tabs].m-drop-into{outline:2px dashed currentColor;outline-offset:-2px}
m-tab-strip :is(.tab,.new-tab,.new-tab-row,.split-row){
  box-sizing:border-box;position:relative;display:flex;align-items:center;flex:none;min-width:0;height:33px;
  padding:0 8px;gap:7px;margin:0;cursor:default;border-radius:var(--m-strip-radius,11px);color:inherit;
  font-size:var(--m-strip-font,13px);line-height:18px;text-decoration:none;transition:none}
m-tab-strip :is(.tab,.new-tab,.new-tab-row):hover{background-color:var(--m-strip-hover,var(--hover,color-mix(in srgb,currentColor 8%,transparent)))}
m-tab-strip :is(.tab,.new-tab,.new-tab-row,.split-row):is(.active,.on){
  background-color:var(--m-strip-selected,var(--active,color-mix(in srgb,currentColor 15%,transparent)));
  color:var(--m-strip-selected-ink,inherit);box-shadow:var(--m-strip-shadow,var(--active-shadow,none))}
m-tab-strip .tab:is(.away,.asleep):not(.active,.on){opacity:.65}
m-tab-strip :is(.tab,.split-row) .title{flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
m-tab-strip .tab :is(.avatar,.fav){flex:none;width:16px;height:16px}
m-tab-strip .tab :is(.audible-icon,.audible){flex:none;width:14px;height:14px;fill:currentColor}
m-tab-strip .tab :is(.close,.x){display:grid;place-items:center;flex:none;position:static;width:18px;height:18px;min-width:0;
  padding:0;border:0;border-radius:5px;color:inherit;background:none;box-shadow:none;visibility:visible;opacity:0;pointer-events:none}
m-tab-strip .tab :is(.close,.x) svg{width:11px;height:11px;stroke-width:1.8}
m-tab-strip .tab:is(:hover,:focus-within) :is(.close,.x){opacity:.8;pointer-events:auto}
m-tab-strip .tab :is(.close,.x):hover{opacity:1;background:color-mix(in srgb,currentColor 12%,transparent)}
m-tab-strip :is(.new-tab,.new-tab-row){justify-content:center;width:33px;height:33px;padding:0}
m-tab-strip :is(.new-tab,.new-tab-row) :is(.grow,kbd,.title),m-tab-strip .cursor{display:none}
m-tab-strip .plus{display:grid;place-items:center;width:16px;height:16px;font-size:18px}
m-tab-strip .plus svg{width:13px;height:13px;stroke-width:1.6}
m-tab-strip .split-row{gap:2px;padding:0;overflow:visible}
m-tab-strip[horizontal] .split-pane-btn{width:105px;flex:none}
m-tab-strip:not([horizontal]) :is(.tab,.new-tab-row,.new-tab,.split-pane-btn,.split-swap){
  justify-content:center;flex:none;width:100%;height:36px;padding:0;gap:0}
m-tab-strip:not([horizontal]) .split-row{flex-direction:column;height:auto}
m-tab-strip:not([horizontal]) .title:not(.m-renaming),m-tab-strip:not([horizontal]) .tab:has(.m-renaming) > :not(.title){display:none}
m-tab-strip:not([horizontal]) .tab :is(.close,.x){position:absolute;top:0;right:0;width:15px;height:15px;
  background:var(--m-strip-close,Canvas);color:var(--m-strip-close-ink,CanvasText)}
m-tab-strip:not([horizontal]) .tab :is(.audible,.audible-icon,.eq,.zz){position:absolute;bottom:1px;right:1px;width:10px;height:10px}
m-tab-strip [m-drag=tab]:is(.m-drop-before,.m-drop-after)::after{
  content:"";position:absolute;inset:-3px 2px auto;height:2px;border-radius:2px;background:currentColor;pointer-events:none}
m-tab-strip [m-drag=tab].m-drop-after::after{top:auto;bottom:-3px}
m-tab-strip[horizontal] [m-drag=tab]:is(.m-drop-before,.m-drop-after)::after{inset:2px auto 2px -3px;width:2px;height:auto}
m-tab-strip[horizontal] [m-drag=tab].m-drop-after::after{left:auto;right:-3px}
`;

// The default layout never parses these selectors or matches them against
// sidebar rows. Reuse the same sheet across theme changes in this document.
const sheets = new WeakMap<Document, CSSStyleSheet>();
export function stripStyle(doc: Document) {
  let sheet = sheets.get(doc);
  if (!sheet) {
    sheet = new doc.defaultView!.CSSStyleSheet();
    sheet.replaceSync(TAB_STRIP_CSS);
    prepareHover(sheet);
    sheets.set(doc, sheet);
  }
  return sheet;
}
