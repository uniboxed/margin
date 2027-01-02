// The theme renderer (PLAN.md §3): Margin's own code, the only code a theme
// gets. It takes a sanitized template (DOM, built here from the sanitizer's
// tree with DOM APIs) and a view model, and renders into a shadow root or a
// document. Updates are keyed and minimal: a list row is keyed by its item's
// id, a row whose item is the same object is skipped, and only text and
// attributes whose value changed are written. No eval, no Function, no
// innerHTML: theme strings only ever reach the DOM as text, attribute values
// the sanitizer allowed, and CSS through a constructed style sheet.
//
// The template language:
//   {{a.b}}                 text, and allowed attributes (aria-*, data-*, title, alt, ...)
//   <m-for each as [key]>   a keyed list (key: the item field, `id` by default)
//   <m-if test> … <m-else>  test is a path, `!path` negates
//   m-attr:name, m-class:name, m-style:--var
//   m-action + m-arg        a click runs one of Margin's actions (actions.ts)
//   m-icon                  an <img>'s src from a data: image in the view model
//   <m-page>                the page's place, reported as insets and a radius
//   m-drag, m-drop, m-peek, m-resize, m-rename, m-scroll, m-swipe, m-input, m-empty
//                           behaviors (ui/behaviors/): kept on the element, which
//                           the view knows with its scope (behaviorOf, subjectOf)
//   <template m-part>       a named part, shown in its slot (<m-menu>: `menu`,
//                           <m-editor>: `space-editor`, <m-palette>: `palette`,
//                           <m-notice>: `notice`, <m-launcher>: `launcher`,
//                           <m-prompt>: `prompt`, <m-settings>: `settings`,
//                           <m-page-loader>: `page-loader`, <m-picker>: `background-picker`)
//                           while the view model says so;
//                           in Margin's menus, notices and prompts only bound
//                           text shows (ui/sanitize.ts GUARDED_PARTS)
// Theme packages are loaded (sanitized, fonts made, sheets built) by
// ui/theme-loader.ts, and driven by ui/runtime.ts.
import { GUARDED_PARTS, GUARDED_SLOTS, TEXT_ATTRS, checkCssValue, checkIconUrl, guardText, parseInterpolation } from './sanitize.ts';
import type { CleanNode } from './sanitize.ts';
import { cssIn, type Scheme } from './scheme-css.ts';
import { WINDOW_BUTTONS_CSS, plainWindowButtons } from './window-buttons.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';

// Margin's own rules, under the theme's. The page slot never paints and
// never takes clicks: the browser's page is there.
/** A switch's card motion (space-switch-motion.ts `followCard`): the theme root's own ::before and ::after (a ground
 *  drawn over its whole window, cut at its own card only) cleared from the card in between, as its other parts are: the
 *  clip path each is given, in its own box. Nothing at rest. */
export const CARD_CUT_CSS = '[m-card-moving]::before{clip-path:var(--m-card-cut-before,none)!important}[m-card-moving]::after{clip-path:var(--m-card-cut-after,none)!important}';
export const HINT_STYLE = `
:where(m-tool-hint){position:fixed;z-index:2147483632;pointer-events:none;box-sizing:border-box;width:max-content;max-width:min(260px,100vw - 10px);max-height:calc(100vh - 10px);overflow:hidden;overflow-wrap:anywhere;white-space:normal;padding:5px 9px;border-radius:7px;font:12px system-ui;text-align:center;background:Canvas;color:CanvasText;box-shadow:0 2px 10px #0003,0 0 0 1px #8885}
:where(m-tool-hint kbd){margin-left:6px;font:inherit;opacity:.8}
`;
const CONTROL = '[m-instant-highlights] :is(button,a,input,select,textarea,summary,' +
  '[role=button],[role=tab],[role=menuitem],[role=menuitemcheckbox],[role=menuitemradio],[role=option],[role=switch],[role=treeitem],[data-highlight])';
const AWAY = ':is([data-sidebar="hidden"],.library-open:not([m-library-swipe])) .margin-sidebar', MOVES = ':is([data-media-id],.busy) *,.receiving';
const BASE_CSS = `
${CARD_CUT_CSS}
/* Apply on both entry and exit. The first layer lets this user preference
   win over a theme's important transitions, including transition: all.
   Descendant artwork, keyframes and the popup itself keep their motion. */
@layer margin-input {
  ${CONTROL},${CONTROL}::before,${CONTROL}::after {
    transition:none!important
  }
}
:where([m-sidebar-side="left"]){--m-toward-page:1;--m-toward-sidebar:-1}
:where([m-sidebar-side="right"]){--m-toward-page:-1;--m-toward-sidebar:1}
m-page{display:block;box-sizing:border-box;background:none!important;pointer-events:none!important}
${HINT_STYLE}
/* The outer card keeps the theme's border. Its content box, also a split's flex box, starts below the bar. */
[m-page-toolbar]{--m-bar-height:40px}
[m-page-toolbar=compact]{--m-bar-height:32px}
[m-page-toolbar] m-page{padding-top:var(--m-bar-height)!important}
/* These theme slots are siblings of the card. The default loader is already measured inside its content box. */
[m-page-toolbar] :is(m-launcher,m-page-loader:not([m-default])){margin-top:var(--m-bar-height)!important;border-top-left-radius:0!important;border-top-right-radius:0!important}
[m-page-toolbar] m-page>m-chrome{top:var(--m-bar-height)}
[m-page-toolbar] :is(.address-bar,.sidebar .address,.margin-sidebar .address,.m-toolbar-address,m-site-row,.margin-sidebar .top .nav,.sidebar .toolbar .nav){display:none!important}
m-page-toolbar,m-site-tools,m-site-panel,m-site-row{display:flex;align-items:center;box-sizing:border-box;min-width:0;pointer-events:auto}
m-site-row{position:relative;flex:none}
m-site-row>:first-child{width:100%;min-width:0}
m-site-row:has(m-site-tools)>:first-child{padding-right:38px!important}
m-site-row:has(m-site-tools>button:nth-child(2))>:first-child{padding-right:66px!important}
m-site-row:has(m-site-tools>button:nth-child(3))>:first-child{padding-right:94px!important}
m-site-tools{position:absolute;right:5px;top:50%;transform:translateY(-50%)}
[m-site-tools] .address-bar .address-tool.inert{display:none!important}
[m-site-tools] .address-bar .address-tools{right:34px}
[m-site-tools] .address-bar .address{padding-right:38px}
[m-site-tools]:not(.arcadia) .address-bar:has(m-site-tools>button:nth-child(2)) .address-tools{display:none!important}
[m-site-tools]:not(.arcadia) .address-bar:has(m-site-tools>button:nth-child(2)) .address{padding-right:94px}
m-page-toolbar,m-site-panel{color-scheme:light dark;--tool-bg:var(--m-toolbar-background,Canvas);--tool-fg:var(--m-toolbar-color,CanvasText);background:var(--tool-bg);color:var(--tool-fg);font:13px/1.3 system-ui,sans-serif}
m-page-toolbar{position:absolute;inset:0 0 auto;height:var(--m-tools-height,var(--m-bar-height));gap:2px;padding:2px 7px;overflow:hidden;border-radius:inherit;border-bottom-left-radius:0;border-bottom-right-radius:0;border-bottom:1px solid color-mix(in srgb,currentColor 12%,transparent);container-type:inline-size}
m-page[m-resize-clipped]>m-page-toolbar{inset:var(--m-resize-bar);transition:none}
/* A split's panes' own toolbars (behaviors/toolbar.ts): each over its pane's column, under the panes (the focused one's
   ring and its mask drawn round its bar and page as one card), Margin's strip over Safari's toolbar under it; over a
   stacked pane's band, above the band itself whichever comes first (the split draws its dividers again after the bar
   at times: the real Mac 2026-12-19, the band's ground over the bar), its title and grip gone, the pointer through it
   to the divider but on a button. */
m-page>m-page-toolbar[m-in-pane]{z-index:0;bottom:auto}
m-page>m-page-toolbar[m-pane-unplaced]{visibility:hidden!important}
m-page>m-page-toolbar[m-in-pane=band]{pointer-events:none;z-index:1}
m-page>m-page-toolbar[m-in-pane=band] button{pointer-events:auto}
m-pane[m-tools]::before,m-pane[m-tools]::after{top:calc(-1 * var(--m-tools-above,0px))!important}
/* A pane with its bar is one card with it: drawn above its bar (its ring and corner masks over the bar too, a stacked
   pane's as a top one's), its theme's edge, ring and shadow taken off its own box and drawn round bar and page by its
   card (m-pane-card, the pane's own box-shadow and radius: no shadow cast over the bar, none missing beside it). */
m-pane[m-tools]{z-index:2}
m-pane[m-tools-card]{box-shadow:none!important}
m-page>m-pane-card{position:absolute;z-index:1;display:block;box-sizing:border-box;background:none!important;pointer-events:none!important}
m-page[m-moving]>m-pane-card{visibility:hidden!important}
m-pane[m-tools]>m-chrome>m-chrome-bar{visibility:hidden!important}
m-divider[m-tools-over]::before,m-divider[m-tools-over]::after,m-divider[m-tools-over]>m-band-title{visibility:hidden!important}
[m-card-moving] m-page>m-page-toolbar{inset:var(--m-tools-inset,0 0 auto);border-radius:var(--m-tools-radius,inherit);border-bottom-left-radius:0;border-bottom-right-radius:0;clip-path:inset(var(--m-tools-cut,0px) 0 0);background-color:var(--m-tools-bg,var(--tool-bg));color:var(--m-tools-fg,var(--tool-fg));transition:none}
:is(m-page-toolbar,m-site-tools,m-site-panel) button{box-sizing:border-box;display:flex;flex:none;align-items:center;justify-content:center;gap:9px;width:28px;height:28px;padding:0;border:0;border-radius:var(--m-toolbar-radius,7px);background:none;color:inherit;font:inherit;cursor:default;min-width:0}
:is(m-page-toolbar,m-site-tools,m-site-panel) [hidden]{display:none!important}
:is(m-page-toolbar,m-site-tools,m-site-panel) button:enabled:is(:hover,[aria-expanded=true]){background:color-mix(in srgb,currentColor 10%,transparent)}
:is(m-page-toolbar,m-site-tools,m-site-panel) button:enabled:is(:active,[aria-busy=true]){background:color-mix(in srgb,currentColor 18%,transparent)}
:is(m-page-toolbar,m-site-tools,m-site-panel) button:focus-visible{outline:2px solid Highlight;outline-offset:-2px}
:is(m-page-toolbar,m-site-tools,m-site-panel) svg{flex:none;width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
:is(m-page-toolbar,m-site-tools,m-site-panel) m-ext-icon{flex:none;display:grid;place-items:center;width:16px;height:16px;background:center/contain no-repeat;mask:center/contain no-repeat;font-weight:600;pointer-events:none}
button[m-nowhere]{opacity:.38;pointer-events:none}
:is(m-page-toolbar,m-site-tools,m-site-panel) span,m-site-panel strong{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
m-page-toolbar .m-tool-url{flex:1;justify-content:flex-start;padding:0 10px;background:color-mix(in srgb,currentColor 6%,transparent)}
m-page-toolbar[m-developer] .m-tool-url{font:12px ui-monospace,monospace;box-shadow:inset 0 -2px var(--accent,#4384ee)}
m-page-toolbar[m-developer] [data-tool="controls"],m-site-panel button[aria-pressed=true]{color:var(--accent,color-mix(in srgb,#4384ee 70%,var(--tool-fg)))}
m-site-panel{position:fixed;z-index:2147483630;width:min(272px,100vw - 12px);max-height:calc(100vh - 12px);overflow:auto;flex-direction:column;align-items:stretch;padding:6px;border-radius:12px;box-shadow:0 0 0 1px color-mix(in srgb,currentColor 14%,transparent),0 8px 32px #0003}
/* (A title bar for a theme that draws one: ui/own-layout.ts ownBar.) */
m-site-panel>.own-bar{display:none}
m-site-panel hr{height:1px;flex:none;margin:4px 7px;border:none;background:color-mix(in srgb,currentColor 13%,transparent)}
m-site-panel strong,m-site-panel small{display:block;padding:7px 9px;opacity:.75;font-size:12px}
m-site-panel button{width:100%;height:32px;justify-content:flex-start;padding:0 9px;text-align:left}
m-site-panel button:disabled{opacity:.55}
m-site-panel>button[aria-pressed=true]::after{content:'✓';margin-left:auto}
m-site-panel>div>div{display:flex}
m-site-panel>div>div>button:first-child{flex:1}
m-site-panel button[data-tool="pin"]{justify-content:center;width:32px;padding:0}
m-site-panel [data-tool="pin"][aria-pressed=true] svg{fill:currentColor}
/* (These looks give the pin on a card a ground of their own, which the hover above is under. Darker by its filter, with its mark as clear.) */
.arcadia:is(.airbnb,.fluent,.linear,.luna,.material,.shadcn,.ubuntu) m-site-panel .site-tiles [data-tool="pin"]:enabled:hover{filter:brightness(.87) contrast(1.15)}
/* The compact bar (docs/SIDEBAR.md "The page toolbar"): the address in the middle of the bar, not between its buttons,
   moved only as far as they make it (each side takes the same room, never less than its buttons and a gap); Copy URL
   hangs off the address's left, so it's the address that's centred. */
[m-page-toolbar=compact] m-page-toolbar{gap:0;padding:1px 0 0}
[m-page-toolbar=compact] m-page-toolbar>div{display:flex;align-items:center;min-width:max-content;gap:0;flex:1 1 0}
[m-page-toolbar=compact] m-page-toolbar>div:last-child{justify-content:flex-end;gap:4px;padding:0}
[m-page-toolbar=compact] m-page-toolbar>div:first-child::before{content:'';flex:none;width:2.5px}
[m-page-toolbar=compact] m-page-toolbar>div:first-child::after{content:'';flex:none;width:34px}
[m-page-toolbar=compact] m-page-toolbar>div:last-child::before{content:'';flex:none;width:10px}
[m-page-toolbar=compact] m-page-toolbar>div:last-child::after{content:'';flex:none;width:1px}
[m-page-toolbar=compact] m-page-toolbar>div:nth-child(2){flex:0 1 auto;min-width:0;margin-left:-20px}
[m-page-toolbar=compact] m-page-toolbar>div:nth-child(2):not(:has([data-tool="copy"])){margin-left:0}
[m-page-toolbar=compact] m-page-toolbar .m-tool-url{flex:0 1 auto;width:auto;padding:0 7px}
[m-page-toolbar=compact] m-page-toolbar .m-tool-url span:has(>bdi){direction:rtl}
[m-page-toolbar=compact] m-page-toolbar [data-tool="panes"]+[data-tool="close"]{margin-left:-4px}
@container (max-width:600px){
  m-page-toolbar button:not([data-tool],.m-tool-url){display:none}
}
@container (max-width:375px){[m-page-toolbar=compact] m-page-toolbar :is([data-tool="reload"],[data-tool="extensions"]){display:none}}
@container (max-width:308px){
  [m-page-toolbar=compact] m-page-toolbar :is([data-tool="copy"],[data-tool="controls"]){display:none}
  /* (No Copy URL to hang there, however far a theme has it: the address starts after Forward.) */
  [m-page-toolbar=compact] m-page-toolbar>div:nth-child(2){margin-left:0!important}
  [m-page-toolbar=compact] m-page-toolbar>div:first-child::after{width:8px}
}
/* (A split's pane in a small window: its options and its close to the last, the options alone in a strip of one, Close Split
   Pane among them; the address before Back and Forward, and only with room for a word of it.) */
@container (max-width:250px){m-page>m-page-toolbar :is([data-tool="back"],[data-tool="forward"]){display:none!important}}
@container (max-width:150px){m-page>m-page-toolbar .m-tool-url{display:none!important}}
@container (max-width:84px){m-page>m-page-toolbar [data-tool="panes"]~[data-tool="close"]{display:none!important}}
@container (max-width:450px){[m-page-toolbar=""] m-page-toolbar:not(:has(.m-tool-title)) :is([data-tool="copy"],[data-tool="camera"],[data-tool="inspector"],[data-tool="console"]){display:none}}
@container (max-width:250px){m-page-toolbar :is([data-tool="extensions"],[data-tool="sidebar"]){display:none}}
/* A windowed list's spacers (ListWindow): the undrawn rows' room, nothing of their own. */
m-spacer{display:block!important;box-sizing:content-box!important;margin:0!important;padding:0!important;border:0!important;min-height:0!important;max-height:none!important;flex:none!important;background:none!important;visibility:hidden!important;pointer-events:none!important;overflow-anchor:none!important}
m-page[m-split]{display:flex!important;flex-direction:row;align-items:stretch}
m-page[m-split="column"]{flex-direction:column}
m-split-group{display:flex;box-sizing:border-box;flex:1 1 0px;min-width:0;min-height:0;flex-direction:row;align-items:stretch;background:none!important;pointer-events:none!important}
m-split-group[m-split="column"]{flex-direction:column}
m-pane{display:block;box-sizing:border-box;flex:1 1 0px;min-width:0;min-height:0;background:none!important;pointer-events:none!important}
m-divider{display:block;box-sizing:border-box;flex:0 0 var(--m-split-gap,8px);position:relative;pointer-events:auto!important;cursor:col-resize;touch-action:none;outline:none;-webkit-user-select:none;user-select:none}
m-divider[m-axis="column"]{cursor:row-resize}
m-pane{position:relative}
/* Each pane a card of its own: painted above the gap (its edge, shadow and ring on every side, the gap's too), the
   grip and band title above it; its inner corners (where it meets another pane) masked in the theme's
   --m-pane-ground over its window, its outer ones left to the page card's (themes README, Split View). Each mask is
   clipped to its pane's half facing the other pane, that half's edge on a whole CSS pixel (round()): on a fraction of a
   device pixel WebKit drew one column of the ground down the whole pane (2026-11-28, tests/theme/pane-mask-seam). */
m-page[m-split]{isolation:isolate}
m-pane{z-index:1}
m-divider::before,m-divider::after,m-divider>m-band-title{z-index:2}
/* (The gap goes on up between two panes' own bars, under their cards' shadows: it was open there, a pale strip.) */
[m-page-toolbar] m-page[m-split] m-divider[m-axis="row"]::before{content:"";position:absolute;inset:calc(-1 * var(--m-bar-height)) 0 100%;z-index:0;background:inherit;pointer-events:none}
m-pane::before{content:"";position:absolute;inset:0;z-index:1;border-radius:inherit;box-shadow:0 0 0 100vmax var(--m-pane-ground,transparent);clip-path:var(--m-pane-clip,inset(0));pointer-events:none}
/* Live native openings supply the gap. Move only the paint, leaving the
   divider target, flex sizes and toolbar bands in the measurement tree. */
m-page[m-live-panes] m-divider{background:none!important}
m-page[m-live-panes] m-divider>m-band-title,m-page[m-live-panes] m-divider::before,m-page[m-live-panes] m-divider::after{translate:var(--m-live-grip,0px 0px)!important}
/* A drag keeps the hosted edges in place. Outline only the two changing
   branches. The label belongs to the captured divider and takes no input. */
m-page[m-live-panes] m-pane:not([m-tools]){box-shadow:none!important}
m-page[m-live-panes="ready"]>[m-tools-for]{translate:var(--m-live-move)!important;width:var(--m-live-width)!important}
m-page[m-live-panes="ready"]>m-pane-card{height:var(--m-live-height)!important}
m-page[m-live-panes] m-pane::before,m-page[m-live-panes] m-pane::after{inset:var(--m-live-edge,0)!important}
m-page[m-live-panes] m-pane[m-tools]::before,m-page[m-live-panes] m-pane[m-tools]::after{margin-top:calc(-1 * var(--m-tools-above,0px))!important}
m-page[m-live-panes] m-pane::after{content:""!important;position:absolute;z-index:1;border-radius:inherit;pointer-events:none;box-shadow:var(--m-live-ring,none)!important}
m-page[m-live-panes="waiting"] :is(m-pane,m-divider)::before,m-page[m-live-panes="waiting"] :is(m-pane,m-divider)::after{visibility:hidden!important}
/* While a space's background shows (its layer under everything, cut at Margin.app's holes), the gaps between panes and
   their inner corners are that background (its colour, grain and picture), never a flat colour over it: no divider
   colour, no ground in the masks, the layer rounding each pane's window's hole itself (ui/background.ts roundAtPanes).
   Not while the theme's own ground comes in over the layer, a slide to a space with none (its m-space-blend-appearance
   without m-space-blend-background): the gaps take that ground with the rest of the frame. */
[m-background]:is(:not([m-space-blend-appearance]),[m-space-blend-background]) m-page[m-split] m-divider{background:none!important}
[m-background]:is(:not([m-space-blend-appearance]),[m-space-blend-background]) m-page[m-split] m-pane{--m-pane-ground:transparent!important}
m-pane>m-pane-loader{position:absolute;inset:0;border-radius:inherit;display:flex;background:Canvas;color:CanvasText;color-scheme:light dark;flex-direction:column;align-items:center;justify-content:center;gap:10px;overflow:hidden;pointer-events:none;font:500 13px/1.3 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;-webkit-user-select:none;user-select:none}
m-pane-loader>m-pane-spinner{display:block;flex:none;width:20px;height:20px;box-sizing:border-box;border-radius:50%;border:2px solid color-mix(in srgb,currentColor 18%,transparent);border-top-color:color-mix(in srgb,currentColor 70%,transparent);animation:m-pane-spin .9s linear infinite}
m-pane-loader>m-pane-label{display:block;max-width:90%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;opacity:.72}
m-pane-loader>img[m-pane-icon]{display:block;flex:none;width:32px;height:32px;object-fit:contain}
m-pane-loader>img[m-pane-icon]:not([src]){display:none}
@keyframes m-pane-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){m-pane-loader>m-pane-spinner{animation-duration:2.4s}}
m-pane>m-pane-unopened{position:absolute;inset:0;z-index:1;display:flex;background:Canvas;color:CanvasText;color-scheme:light dark;flex-direction:column;align-items:center;justify-content:center;gap:12px;overflow:hidden;pointer-events:auto!important;font:500 13px/1.3 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;-webkit-user-select:none;user-select:none}
m-pane-unopened>m-pane-label{display:block;max-width:90%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;opacity:.72}
m-pane-unopened>m-pane-detail{display:block;max-width:min(300px,90%);margin-top:-6px;font-weight:400;text-align:center;text-wrap:balance;opacity:.72}
m-pane-unopened>:empty{display:none}
m-pane-unopened>m-pane-retry{display:flex;align-items:center;justify-content:center;flex:none;box-sizing:border-box;padding:5px 14px;border-radius:7px;background:color-mix(in srgb,currentColor 10%,transparent);cursor:default;outline:none}
m-pane-unopened>m-pane-retry:hover{background:color-mix(in srgb,currentColor 16%,transparent)}
m-pane-unopened>m-pane-retry:active{background:color-mix(in srgb,currentColor 22%,transparent)}
m-pane-unopened>m-pane-retry:focus-visible{box-shadow:0 0 0 2px color-mix(in srgb,currentColor 45%,transparent)}
m-chrome{position:absolute;inset:0;z-index:3;pointer-events:none;color-scheme:light dark;font:500 13px/1.3 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;-webkit-user-select:none;user-select:none}
m-chrome>*{pointer-events:auto!important}
m-chrome-bar{position:absolute;left:0;right:0;top:0;z-index:2;height:calc(var(--m-chrome-bar,52px) - var(--m-chrome-edge,0px));display:flex;align-items:center;gap:8px;padding:0 16px;box-sizing:border-box;background:Canvas;color:CanvasText;border-bottom:1px solid color-mix(in srgb,currentColor 12%,transparent)}
m-chrome-title{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:600}
m-chrome-host{flex:none;white-space:nowrap;opacity:.6}
m-chrome-host:empty{display:none}
/* A pane's arrow (docs/FLEX-SPLIT.md step 1): on the edge its app is cut at, pointing out; pressed, the pane opens to
   fit its app, and its arrow points back. Over the app's window, Margin's to take the pointer. */
m-pane>m-pane-open{position:absolute;z-index:2;display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:22px;height:44px;top:calc(50% - 22px);border-radius:11px;background:color-mix(in srgb,Canvas 86%,transparent);color:CanvasText;color-scheme:light dark;box-shadow:0 0 0 .5px color-mix(in srgb,CanvasText 22%,transparent),0 2px 8px rgb(0 0 0/.22);pointer-events:auto!important;cursor:pointer;opacity:.82;transition:opacity .12s ease-out,transform .12s ease-out}
m-pane>m-pane-open[m-edge="left"]{left:6px}
m-pane>m-pane-open[m-edge="right"]{right:6px}
m-pane>m-pane-open:is([m-edge="top"],[m-edge="bottom"]){width:44px;height:22px;top:auto;left:calc(50% - 22px)}
m-pane>m-pane-open[m-edge="top"]{top:6px}
m-pane>m-pane-open[m-edge="bottom"]{bottom:6px}
m-pane>m-pane-open:hover,m-pane>m-pane-open[m-hover]{opacity:1;transform:scale(1.06)}
m-pane-open::before{content:"";display:block;width:7px;height:7px;box-sizing:border-box;border:solid currentColor;border-width:2px 2px 0 0;--m-turn:45deg;transform:rotate(var(--m-turn))}
m-pane-open[m-edge="left"]::before{--m-turn:225deg}
m-pane-open[m-edge="top"]::before{--m-turn:-45deg}
m-pane-open[m-edge="bottom"]::before{--m-turn:135deg}
m-pane-open[m-opened]::before{transform:rotate(calc(var(--m-turn) + 180deg))}
@media (prefers-reduced-motion:reduce){m-pane>m-pane-open{transition:none}}
/* Another split shown whose windows aren't in place yet (behaviors/split.ts, m-moving): none of its own drawing over
   the windows before (its dividers, the panes' shadows, rings and corner masks, the arrows); a pane's loader stays. */
m-page[m-moving] m-divider,m-page[m-moving] m-pane::before,m-page[m-moving] m-pane::after,m-page[m-moving] m-pane-open{visibility:hidden!important}
m-page[m-moving] m-pane{box-shadow:none!important}
:where([m-row-stop]):focus-visible{outline:2px solid Highlight;outline-offset:-2px}
/* Chromium lacks match-parent. The sidebar starts at the left even when a title reads right to left. */
:where([dir="auto"]){text-align:left;text-align:match-parent}
m-drop-zone{position:fixed;z-index:2147483600;display:block;box-sizing:border-box;pointer-events:none!important;border-radius:10px;background:rgb(10 132 255/.16);box-shadow:inset 0 0 0 2px rgb(10 132 255/.75);transition:left .12s ease-out,top .12s ease-out,width .12s ease-out,height .12s ease-out}
@media (prefers-reduced-motion:reduce){m-drop-zone{transition:none}}
m-divider>m-band-title{position:absolute;left:12px;right:calc(50% + 34px);top:50%;transform:translateY(-50%);display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font:500 12px/16px -apple-system,BlinkMacSystemFont,system-ui,sans-serif;opacity:.72;pointer-events:none;-webkit-user-select:none;user-select:none}
m-window-controls,m-drag-region,m-palette,m-notice,m-menu,m-editor,m-launcher,m-prompt,m-settings,m-page-loader,m-toast,m-preview,m-picker,m-folder-card{display:block}
${WINDOW_BUTTONS_CSS}
m-launcher .brief-page{height:100%;box-sizing:border-box;overflow:auto;overscroll-behavior:contain;padding:clamp(22px,6vw,72px) clamp(16px,5vw,64px);overflow-wrap:anywhere}
m-launcher .brief-page>*{max-width:680px;margin-inline:auto}
m-launcher .brief-page header span{font-size:12px;letter-spacing:.08em;text-transform:uppercase;opacity:.75}
m-launcher .brief-page h1{margin:5px 0 22px;font-size:clamp(32px,5vw,54px);line-height:1.1;letter-spacing:-.035em}
m-launcher .brief-page .settings-form .setting-group{margin:26px 0 0}
m-launcher .brief-page .settings-form .actions{display:flex;align-items:baseline;flex-wrap:wrap;gap:6px 14px;margin:10px 0}
m-launcher .brief-page .settings-form .actions button{max-width:100%;padding:6px 12px;white-space:normal;overflow-wrap:anywhere;text-align:start;color:inherit}
m-launcher .brief-page .settings-form .actions .help{flex:1 1 200px;margin:0;line-height:1.5}
m-launcher .brief-page .settings-form>.help{font-size:15px;line-height:1.55;margin:10px 0}
m-preview-page{display:block}
m-preview[m-default]{position:fixed;left:var(--m-page-left,0px);top:var(--m-page-top,0px);right:var(--m-page-right,0px);bottom:var(--m-page-bottom,0px);z-index:2147483630;overflow:hidden;border-radius:var(--m-page-radius,0px);pointer-events:none;color-scheme:light dark;font:13px/1.3 -apple-system,BlinkMacSystemFont,system-ui,sans-serif}
m-preview[m-default]:is([m-loading],[m-quick-tab]){pointer-events:auto}
m-preview[m-default]>[m-preview-card]{position:absolute;left:round(down,clamp(0px,8%,calc(50% - 210px)),1px);right:round(down,clamp(0px,8%,calc(50% - 210px)),1px);top:round(down,clamp(0px,7%,calc(50% - 186px)),1px);bottom:round(down,clamp(0px,7%,calc(50% - 186px)),1px);display:flex;flex-direction:column;border-radius:12px;overflow:hidden;background:Canvas;color:CanvasText;box-shadow:0 0 0 100vmax rgba(0,0,0,.32),0 18px 48px rgba(0,0,0,.3);animation:m-preview-in .15s cubic-bezier(.2,.8,.2,1) both}
m-preview[m-default][m-quick-tab]>[m-preview-card]{bottom:auto;height:44px}
m-preview[m-default][m-closing]>[m-preview-card]{animation:m-preview-out .15s cubic-bezier(.4,0,1,1) both}
m-preview[m-default] [m-preview-bar]{flex:none;height:52px;box-sizing:border-box;display:flex;align-items:center;gap:6px;padding:0 10px;pointer-events:auto;border-bottom:1px solid color-mix(in srgb,CanvasText 12%,transparent)}
m-preview[m-default] [m-preview-bar] button{font:inherit;color:inherit;height:28px;min-width:28px;padding:0 9px;border-radius:7px;border:1px solid color-mix(in srgb,CanvasText 16%,transparent);background:transparent;cursor:default}
m-preview[m-default] [m-preview-bar] button:hover{background:color-mix(in srgb,CanvasText 8%,transparent)}
m-preview[m-default] [m-preview-host]{flex:1 1 0;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;opacity:.7}
m-preview[m-default] [m-preview-field]{display:none;flex:1 1 0;min-width:0;height:30px;box-sizing:border-box;padding:0 10px;border-radius:8px;border:1px solid color-mix(in srgb,CanvasText 18%,transparent);background:transparent;color:inherit;font:inherit;outline:none}
m-preview[m-default][m-quick-tab] [m-preview-field]{display:block}
m-preview[m-default][m-quick-tab] :is([m-preview-host],[m-preview-button="preview.back"],[m-preview-button="preview.forward"],[m-preview-button="preview.copyUrl"],[m-preview-button="preview.expand"]){display:none}
m-preview[m-default][m-quick-tab] m-preview-page{display:none}
m-preview[m-default] m-preview-page{flex:1 1 auto;min-height:0;background:transparent;transition:background-color .1s ease-out}
m-preview[m-default]:is([m-loading],[m-closing]) m-preview-page{background:Canvas;transition:none}
m-preview[m-default][m-closing]:not([m-loading]) m-preview-page{background:var(--m-peek-color,Canvas)}
m-preview[m-default][m-morphing]::before{content:'';position:absolute;inset:0;background:rgba(0,0,0,.32);animation:m-preview-fade-in .15s ease-out both}
m-preview[m-default][m-morphing][m-closing]::before{animation:m-preview-fade-out .15s ease-in both}
m-preview[m-default][m-morphing]>[m-preview-card]{box-shadow:0 18px 48px rgba(0,0,0,.3)}
@keyframes m-preview-in{from{opacity:0;transform:scale(.96)}to{opacity:1;transform:none}}
@keyframes m-preview-out{from{opacity:1;transform:none}to{opacity:0;transform:scale(.96)}}
@keyframes m-preview-fade-in{from{opacity:0}to{opacity:1}}
@keyframes m-preview-fade-out{from{opacity:1}to{opacity:0}}
@media (prefers-reduced-motion:reduce){m-preview[m-default]>[m-preview-card]{animation-name:m-preview-fade-in}m-preview[m-default][m-closing]>[m-preview-card]{animation-name:m-preview-fade-out}}
m-menu{position:fixed;left:var(--m-menu-x,0px);top:var(--m-menu-y,0px);z-index:2147483600;outline:none}
/* The host is already shortened in the middle. Let this one submenu fit its words in the theme's font. */
.arcadia m-menu .tab-menu.child:has([data-icon="linkRules.addHost"]){width:max-content;max-width:calc(100vw - 8px)}
m-folder-card{position:fixed;left:var(--m-folder-card-x,0px);top:var(--m-folder-card-y,0px);z-index:2147483590}
m-picker{position:fixed;left:var(--m-picker-x,0px);top:var(--m-picker-y,0px);z-index:2147483600;outline:none}
[m-arrived] m-launcher,[m-arrived] m-launcher :is(*,::before,::after){animation-duration:0s!important;animation-delay:0s!important}
m-menu:empty,m-editor:empty,m-palette:empty,m-notice:empty,m-launcher:empty,m-prompt:empty,m-settings:empty,m-page-loader:empty,m-toast:empty,m-preview:empty,m-picker:empty,m-folder-card:empty{display:none}
:is(m-menu,m-editor,m-palette,m-notice,m-launcher,m-prompt,m-settings,m-page-loader,m-toast,m-preview:not([m-default]),m-picker,m-folder-card)[m-closing]{pointer-events:none}
m-picker-field,m-picker-slider,m-picker-dial{display:block;position:relative;box-sizing:border-box;touch-action:none;-webkit-user-select:none;user-select:none}
m-picker-field{min-height:120px;overflow:hidden}
m-picker-field[m-variant=wheel]{background:var(--m-field-wheel)}
m-picker-field[m-variant=cells]{display:grid;grid-template-columns:repeat(16,1fr);grid-auto-rows:1fr}
m-picker-field [m-cell]{display:block;min-width:0;min-height:0}
m-picker-field [m-knob]{position:absolute;left:0;top:0;translate:-50% -50%;box-sizing:border-box;width:24px;height:24px;border-radius:50%;padding:3px;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.35);z-index:1}
m-picker-field [m-knob=key]{width:34px;height:34px;padding:4px;z-index:2}
m-picker-field [m-knob]>i{display:block;width:100%;height:100%;border-radius:inherit;background:var(--m-knob-color)}
m-picker-field [m-picker-empty]{position:absolute;inset:0;display:grid;place-items:center;text-align:center;pointer-events:none}
m-picker-slider{height:32px;min-width:80px}
m-picker-slider [m-wave]{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none}
m-picker-slider [m-wave] path{fill:none;stroke:currentColor;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
m-picker-slider [m-dim]{opacity:.25}
m-picker-slider [m-track]{position:absolute;left:0;right:0;top:50%;height:4px;translate:0 -50%;border-radius:2px;background:color-mix(in srgb,currentColor 22%,transparent);overflow:hidden;pointer-events:none}
m-picker-slider [m-fill]{height:100%;background:currentColor}
m-picker-slider [m-thumb]{position:absolute;left:0;top:50%;translate:-50% -50%;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.35);pointer-events:none}
m-picker-dial{width:72px;height:72px;flex:none;border-radius:50%}
m-picker-dial [m-dot]{position:absolute;width:4px;height:4px;translate:-50% -50%;border-radius:50%;background:currentColor;opacity:.22;pointer-events:none}
m-picker-dial [m-dot][m-on]{opacity:.85}
m-picker-dial [m-face],m-picker-dial [m-shade]{position:absolute;inset:20%;border-radius:50%;pointer-events:none}
m-picker-dial [m-face]{background:var(--m-face,none);background-color:#9a9aa0}
m-picker-dial [m-pointer]{position:absolute;left:50%;top:-4px;width:4px;height:10px;translate:-50% 0;border-radius:2px;background:#fff}
m-picker-dial [m-dial-label]{position:absolute;left:50%;top:100%;translate:-50% 0;white-space:nowrap;font-size:11px}
m-toast[m-default]{position:fixed;display:flex;gap:10px;align-items:center;left:50%;top:18px;transform:translateX(-50%);z-index:2147483640;padding:7px 14px;border-radius:999px;background:rgba(28,28,32,.9);color:#f5f5f7;font:500 12.5px/1.3 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.28),0 0 0 1px rgba(255,255,255,.12);pointer-events:none;white-space:nowrap;max-width:min(80vw,360px);overflow:hidden;text-overflow:ellipsis;animation:m-toast-in .14s ease-out}
m-toast[hidden]{display:none!important}
m-toast[m-default] button{all:unset;pointer-events:auto;margin:-3px -8px -3px 0;padding:3px 9px;border-radius:999px;background:rgba(255,255,255,.16);font-weight:600;cursor:default}
m-toast[m-default] button:hover{background:rgba(255,255,255,.26)}
m-toast[m-default] button:focus-visible{outline:2px solid #fff}
@keyframes m-toast-in{from{opacity:0;transform:translate(-50%,-6px) scale(.97)}to{opacity:1;transform:translate(-50%,0) scale(1)}}
@media (prefers-reduced-motion:reduce){m-toast[m-default]{animation:none}}
m-page-loader[m-default]{position:fixed;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;background:Canvas;color:CanvasText;font:13px/1.3 system-ui,sans-serif;text-align:center;opacity:0;visibility:hidden;pointer-events:none;transition:opacity .12s linear,visibility 0s linear .12s}
[m-page-state="loading"]>m-page-loader[m-default]{opacity:1;visibility:visible;pointer-events:auto;transition:none}
[m-page-state="elsewhere"]>m-page-loader[m-default]{opacity:1;visibility:visible;pointer-events:none;transition:none}
[m-page-state="elsewhere"]>m-page-loader[m-default]>[m-loader-icon]{opacity:.55}
[m-page-state="elsewhere"]>m-page-loader[m-default]>[m-loader-spin]{display:none}
[m-page-state="minimized"]>m-page-loader[m-default],[m-page-state="outside"]>m-page-loader[m-default]{opacity:1;visibility:visible;pointer-events:auto;transition:none}
[m-page-state="minimized"]>m-page-loader[m-default]>[m-loader-spin],[m-page-state="outside"]>m-page-loader[m-default]>[m-loader-spin]{display:none}
m-page-restore{position:fixed;z-index:2147483001;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding-top:200px;pointer-events:none;background:none}
m-page-restore>[m-restore-detail]{flex:none;box-sizing:border-box;max-width:min(380px,100% - 48px);margin:0;color:CanvasText;color-scheme:light dark;opacity:.7;font:13px/1.4 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;text-align:center;text-wrap:balance}
m-page-restore[m-with-detail]{padding-top:0;justify-content:flex-start}
m-page-restore[m-with-detail]::before{content:"";flex:0 0 calc(50% + 52px)}
m-page-restore>[m-restore-action]{display:block;flex:none;pointer-events:auto;padding:6px 16px;border:0;border-radius:999px;background:Canvas;color:CanvasText;color-scheme:light dark;box-shadow:0 0 0 .5px color-mix(in srgb,CanvasText 22%,transparent),0 1px 6px color-mix(in srgb,CanvasText 14%,transparent);font:500 13px/1.3 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;cursor:default}
m-page-restore>:empty,m-page-restore>[m-restore-action]:empty{display:none}
m-page-restore>[m-restore-action]:hover{background:color-mix(in srgb,CanvasText 8%,Canvas)}
m-page-restore>[m-restore-action]:active{background:color-mix(in srgb,CanvasText 14%,Canvas)}
m-page-restore>[m-restore-action]:focus-visible{outline:none;box-shadow:0 0 0 2px color-mix(in srgb,CanvasText 45%,transparent)}
[m-words]{pointer-events:none}
m-private-note{position:fixed;box-sizing:border-box;display:flex;align-items:flex-end;justify-content:center;padding:0 24px 28px;pointer-events:none}
m-private-note[m-in-bar]{z-index:2147483000;align-items:center;padding:12px 16px}
m-private-note>p{box-sizing:border-box;max-width:44em;margin:0;padding:6px 12px;border-radius:min(var(--own-r,8px),12px);background:var(--own-paper,transparent);color:var(--own-ink,CanvasText);color-scheme:dark;font:var(--k-size,13px)/1.4 var(--own-font,-apple-system,BlinkMacSystemFont,system-ui,sans-serif);text-align:center}
m-private-note[m-in-bar]>p{padding:0;background:none}
m-private-note span{display:inline-block}
m-page-picture{position:fixed;z-index:2147483000;box-sizing:border-box;display:block;overflow:hidden;background:Canvas;color:CanvasText;pointer-events:none;font-size:13px;line-height:1.3}
m-page-picture>img{display:block;width:100%;height:100%;object-fit:cover;object-position:top left;opacity:.45;filter:saturate(.6)}
m-page-picture>[m-picture-label]{position:absolute;left:50%;bottom:28px;transform:translateX(-50%);max-width:min(80%,420px);box-sizing:border-box;padding:7px 14px;border-radius:999px;background:Canvas;color:CanvasText;box-shadow:0 1px 6px color-mix(in srgb,CanvasText 18%,transparent);overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
m-page-picture>[m-picture-label]:empty{display:none}
m-page-slow{position:fixed;z-index:2147483001;box-sizing:border-box;display:flex;align-items:flex-end;justify-content:center;padding-bottom:28px;pointer-events:none;background:none}
m-page-slow>[m-slow-label]{display:block;max-width:min(80%,420px);box-sizing:border-box;padding:7px 14px;border-radius:999px;background:Canvas;color:CanvasText;color-scheme:light dark;box-shadow:0 1px 6px color-mix(in srgb,CanvasText 18%,transparent);font:500 13px/1.3 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
m-page-quiet{position:fixed;z-index:2147483000;box-sizing:border-box;display:block;overflow:hidden;pointer-events:none;opacity:1;animation:m-quiet-over .2s linear var(--m-quiet-after,1s) forwards}
m-page-quiet>[m-quiet-pane]{position:absolute;display:block;box-sizing:border-box}
m-page-quiet[m-leaving]{opacity:0;transition:opacity .12s linear}
@keyframes m-quiet-over{to{opacity:0}}
[m-page-quiet]:not([m-page-state="loading"]) m-page-loader,[m-page-quiet]:not([m-page-state="loading"]) m-page-loader *{transition:none!important}
@media (prefers-reduced-motion:reduce){m-page-quiet{animation-duration:0s}m-page-quiet[m-leaving]{transition:none}}
[m-page-under] m-page-loader{background:var(--m-page-under)!important}
/* An app opening in the system's own light or dark, not the space's: its loader is as the app will be (runtime.ts, split.ts). */
:is(m-page-loader,m-pane-loader)[m-loader-scheme="dark"]{color-scheme:dark!important}
:is(m-page-loader,m-pane-loader)[m-loader-scheme="light"]{color-scheme:light!important}
m-page-loader[m-default]>[m-loader-icon]{display:block;width:32px;height:32px;margin-bottom:4px;object-fit:contain}
m-page-loader[m-default]>[m-loader-icon]:not([src]){display:none}
m-page-loader[m-default]>[m-loader-spin]{display:block;width:18px;height:18px;box-sizing:border-box;border-radius:50%;border:2px solid color-mix(in srgb,currentColor 18%,transparent);border-top-color:color-mix(in srgb,currentColor 70%,transparent);animation:m-loader-spin .9s linear infinite}
m-page-loader[m-default]>[m-loader-label]{display:block;max-width:min(80%,420px);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;opacity:.7}
@keyframes m-loader-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){m-page-loader[m-default]{transition:none}m-page-loader[m-default]>[m-loader-spin]{animation:none}}
m-startup{position:fixed;inset:0;z-index:2147483647;box-sizing:border-box;display:grid;place-items:center;background:Canvas;color:CanvasText;font:13px/1.35 system-ui,sans-serif;text-align:center;pointer-events:auto!important;cursor:default;-webkit-user-select:none;user-select:none}
m-startup>[m-startup-spin]{grid-area:1/1;display:block;width:18px;height:18px;box-sizing:border-box;border-radius:50%;border:2px solid color-mix(in srgb,currentColor 18%,transparent);border-top-color:color-mix(in srgb,currentColor 70%,transparent);animation:m-loader-spin .9s linear infinite}
m-startup>[m-startup-stuck]{position:absolute;left:50%;top:calc(50% + 60px);transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:14px;width:min(460px,calc(100% - 48px))}
m-startup [m-startup-text]{margin:0}
m-startup>[m-startup-keys]{position:absolute;left:50%;top:calc(50% + 30px);transform:translateX(-50%);width:min(460px,calc(100% - 48px))}
m-startup:has(>[m-startup-keys])>[m-startup-stuck]{top:calc(50% + 84px)}
m-startup [m-startup-actions]{display:flex;flex-wrap:wrap;justify-content:center;gap:10px}
m-startup [m-startup-action]{font:inherit;color:inherit;padding:6px 14px;border-radius:8px;border:1px solid color-mix(in srgb,currentColor 30%,transparent);background:color-mix(in srgb,currentColor 8%,transparent);cursor:pointer}
m-startup [m-startup-action]:focus-visible{outline:2px solid currentColor;outline-offset:2px}
@media (prefers-reduced-motion:reduce){m-startup>[m-startup-spin]{animation:none}}
m-startup[m-held],m-startup[m-held]::before,m-startup[m-held]::after,m-startup[m-held]>[m-startup-spin]{animation:none!important}
m-startup[m-held]>[m-startup-spin]{visibility:hidden}
:where(select[m-input="setting-choice"]){field-sizing:content}
/* What moves by itself in the sidebar (what's playing, a row loading, a download) moves while it's seen: hidden, or behind the
   Library, it stands still. A part that a theme keeps in sight beside the Library says --m-moves:running. */
${AWAY} :is(${MOVES}),${AWAY} :is(${MOVES},.busy)::before,${AWAY} :is(${MOVES},.busy)::after{animation-play-state:var(--m-moves,paused)!important}
${AWAY} .downloads-slot{--m-card-moves:var(--m-moves,paused)}
template{display:none!important}
[m-passthrough]{pointer-events:none!important}
:where([m-passthrough])>:where(:not(m-page)){pointer-events:auto}
[m-away]{visibility:hidden!important}
[m-sidebar-fixed] [m-resize]{display:none!important}
[m-away] :is(m-notice,m-prompt){visibility:visible!important}
[m-bar-open] m-notice>*{z-index:56!important}
.m-drag-ghost{position:fixed!important;margin:0!important;pointer-events:none!important;z-index:2147483601!important;box-sizing:border-box}
.m-landing{opacity:0!important;visibility:visible!important}
[m-selected][aria-selected=true]{outline:2px solid var(--accent,var(--m-accent,#2876dc));outline-offset:-2px;background-color:color-mix(in srgb,var(--accent,var(--m-accent,#2876dc)) 17%,transparent)}
.m-drag-ghost [m-drag-count]{position:absolute;right:6px;top:50%;transform:translateY(-50%);display:grid;place-items:center;box-sizing:border-box;min-width:21px;height:21px;padding:0 6px;border-radius:12px;background:#1765cb;color:white;background:AccentColor;color:AccentColorText;box-shadow:0 1px 4px #0003;font:600 12px system-ui}
[contenteditable].m-renaming{cursor:text;user-select:text;-webkit-user-select:text;text-overflow:clip!important}
[contenteditable].m-renaming:is(:focus,:focus-visible){outline:none}
.m-renaming::selection{background:color-mix(in srgb,currentcolor 25%,transparent)}
`;

// `m-passthrough`, `m-away`, `m-sidebar-fixed`, `m-page-toolbar`, `m-bar-away`, `m-page-slides`, `m-page-state`, `m-starting`, `m-startup`, `m-command` and `m-option` are the host's and the
// runtime's, on the theme's root (a theme can't write m- attributes of its own; its CSS can select
// them). `m-page-state` (Margin.app's own window: ui/runtime.ts followPage): `shown`, a hosted window
// shows through the page's place, which draws nothing; `loading`, an item is being opened: the page
// card opaque, with the theme's `page-loader` part in its `<m-page-loader>`, or Margin's own loader
// (`m-page-loader[m-default]`, above: a quiet spinner and Margin's words, laid over the page's place by
// the runtime; it fades out over the hosted window as `shown` comes); `empty`, nothing to show: the
// launcher. `m-starting`: from the first frame until the state's data is drawn (a theme's skeleton).
// `m-page-slides` (Margin.app's own window, ui/host-app.ts pageSlides): the page area may be placed past
// the window's edge (Margin's own page, or a hosted window in a tile of Margin's Space): a theme's Library
// slides the page past it, its width kept, rather than making room (a window placed otherwise can't follow).
// `m-startup` (Margin.app's own window, its default browser getting ready): the start screen, Margin's
// `<m-startup>` over the whole window, the theme's loader marks in it (`> m-startup::before`, `::after`).
// `m-page-quiet` (Margin.app's own window, ui/runtime.ts followQuiet): Margin's `<m-page-quiet>` over the page's place,
// the page's own colour over the loader while a browser brings an open tab in front (issue #43); the loader under it
// never fades out while it's there.
// `m-page-toolbar` (ui/behaviors/toolbar.ts): Margin's bar is over the page, the address and Back, Forward and Reload not in the
// sidebar meanwhile. `m-bar-away`: the sidebar is docked, and the theme's own bar for them isn't over the page (Hide Toolbar, or
// a developer site's bar there): what's in it goes in the sidebar, as while that's out over the page.
// `m-command` (ui/runtime.ts): ⌘ is held (a drifted pin's "Separate From Pinned Tab" in place of its way back);
// `m-option`: ⌥ is (a split's part leaves the split in place of closing).
// `m-arrived`: for a second after another theme was drawn here in this one's place (host/overlay.ts mount): Margin's own page
// in the page area was there already, so a theme's way in for it doesn't play (Settings blinked at the end of a blend).
// `m-list-more` (ui/behaviors/scroll.ts, a theme on Arcadia): the tab list goes on under the bottom bar.
// The others: the pointer over the page's slot
// goes to the page under it, past the root's own background (the in-page
// host sets it while the pointer is there; what the theme draws over the
// page still takes it), and Margin out of the way (Chrome outside full
// screen, a copy that stood back) shows only its notices and prompts, and
// the sidebar's width can't be dragged (Margin.app's own window as a tile
// beside a hosted one: its handle goes; ui/host-app.ts sidebarFixed).
//
// Margin's slots, and what each shows: a theme's part (`<template m-part>`),
// else what the theme put inside the slot, while `test` holds.
const SLOTS: Record<string, { part: string, test: string[] }> = {
  'm-menu': { part: 'menu', test: ['menu'] },
  'm-folder-card': { part: 'folder-card', test: ['folderCard'] },
  'm-editor': { part: 'space-editor', test: ['editor'] },
  'm-palette': { part: 'palette', test: ['palette', 'open'] },
  'm-notice': { part: 'notice', test: ['notice'] },
  'm-launcher': { part: 'launcher', test: ['launcher'] },
  'm-page-loader': { part: 'page-loader', test: ['pageLoader'] },
  'm-prompt': { part: 'prompt', test: ['prompt'] },
  'm-settings': { part: 'settings', test: ['settingsForm'] },
  'm-toast': { part: 'toast', test: ['toast'] },
  'm-preview': { part: 'preview', test: ['preview'] },
  // Margin's own bar over a quick window (ui/quick-bar.ts, in Margin.app's panel over its Safari window).
  'm-quick-bar': { part: 'quick-bar', test: ['quickBar'] },
  // The window's buttons, in Margin's own window (Margin's plain ones where the theme draws none: ui/window-buttons.ts).
  'm-window-controls': { part: 'window-controls', test: ['window', 'buttons'] },
  // Edit Theme Color drawn by the theme (M2.9 step 5b: ui/picker/part.ts; without the part, Margin's own panel).
  'm-picker': { part: 'background-picker', test: ['picker'] },
};
// Margin's own words (ui/sanitize.ts GUARDED_PARTS): inside these parts and
// slots, text the theme wrote is dropped again here, whatever tree the
// template came from, and only bound labels show.
const GUARDED = new Set(GUARDED_PARTS);
const GUARDED_SLOT = new Set(GUARDED_SLOTS);
const TEXT_ATTR = new Set(TEXT_ATTRS);

// ---------------------------------------------------------------------------
// From the sanitizer's tree to DOM.

/**
 * Builds the sanitized tree as DOM, in an inert document (nothing in it
 * loads or runs). The renderer compiles it; it is never shown itself.
 * @param tree the `tree` from sanitizeTemplate or sanitizeTheme
 * */
export function buildTemplate(tree: { children: CleanNode[] }, doc?: Document): DocumentFragment {
  const inert = doc ?? document.implementation.createHTMLDocument('');
  const frag = inert.createDocumentFragment();
  const add = (parent: Node, node: CleanNode) => {
    if (node.type === 'text') { parent.appendChild(inert.createTextNode(node.value)); return; }
    const el = node.ns === 'svg' ? inert.createElementNS(SVG_NS, node.name) : inert.createElement(node.name);
    for (const [name, value] of node.attrs) el.setAttribute(name, value);
    for (const child of node.children) add(el, child);
    parent.appendChild(el);
  };
  for (const node of tree.children) add(frag, node);
  return frag;
}

// ---------------------------------------------------------------------------
// Paths and scopes.

const HOLE = /^\s*\{\{([^{}]*)\}\}\s*$/;
const splitPath = (text: string) => text.trim().split('.');

// Text with holes, as parts: strings and paths (arrays), or null when it
// has none (the sanitizer's own parser, so both agree on what a hole is).
function interpolation(text: string) {
  const r = parseInterpolation(text);
  return r.bound ? r.parts.map((p) => (typeof p === 'string' ? p : p.path)) : null;
}

const own = Object.prototype.hasOwnProperty;

// A scope is { name, value, parent }; the root's parent is null and its
// value is the view model. (Its values: plain data from ui/view-model.ts, read
// by path; a row's item is what behaviors know a row by: subjectOf.)
type Scope = { name: string | null, value: any, parent: Scope | null };
type Path = string[];
// Text with holes: its strings and paths.
type Parts = (string | Path)[];

function lookup(scope: Scope, path: Path): unknown {
  const head = path[0];
  let s = scope;
  let v;
  while (s.parent && s.name !== head) s = s.parent;
  if (s.parent) v = s.value;
  else { const vm = s.value; v = vm != null && own.call(vm, head) ? vm[head] : undefined; }
  for (let i = 1; i < path.length; i++) {
    if (v == null || typeof v !== 'object') return undefined;
    const seg = path[i];
    v = own.call(v, seg) ? v[seg] : undefined;
  }
  return v;
}

const asText = (v: unknown) => (v == null || v === false ? '' : typeof v === 'object' ? '' : String(v));
const joinParts = (parts: Parts, scope: Scope) => {
  if (parts.length === 1 && typeof parts[0] !== 'string') return asText(lookup(scope, parts[0]));
  let out = '';
  for (const p of parts) out += typeof p === 'string' ? p : asText(lookup(scope, p));
  return out;
};

// ---------------------------------------------------------------------------
// Compiling: a block is a static skeleton plus a list of bindings, each
// found by its child-index path in the skeleton.

// An element's own bindings (ElementBinding).
type Own =
  | { kind: 'attr' | 'class' | 'style' | 'motion', name: string, p: Path }
  | { kind: 'icon', p: Path }
  | { kind: 'action', name: string, p: Path | null, literal: string | null }
  | { kind: 'input', name: string }
  | { kind: 'behavior', name: string, value: string }
  | { kind: 'interp', name: string, parts: Parts }
  | { kind: 'page' };
// A binding, found by its child-index path in the block's skeleton.
type BindingPlan =
  | { kind: 'text', path: number[], parts: Parts }
  | { kind: 'element', path: number[], own: Own[] }
  | { kind: 'for', path: number[], each: Path, as: string, key: string, body: Plan, pure: boolean, window: boolean }
  | { kind: 'if', path: number[], test: Path, neg: boolean, yes: Plan, no: Plan | null }
  | { kind: 'slot', path: number[], slot: string, part: string, test: Path, fallback: Plan | null };
type ForPlan = Extract<BindingPlan, { kind: 'for' }>;
type IfPlan = Extract<BindingPlan, { kind: 'if' }>;
type SlotPlan = Extract<BindingPlan, { kind: 'slot' }>;
export type Plan = { frag: DocumentFragment, bindings: BindingPlan[], heads: Set<string>, single: boolean,
  /** Whether something in it was left out (`ViewOptions.may`), and whether it says or does anything still. */
  lost: boolean, left: boolean };
// What compiling carries: `guard` inside Margin's own words (GUARDED).
type CompileCtx = { controlHints?: boolean, doc: Document, behaviors: { name: string, value: string }[], guard: boolean, warn: (message: string) => void,
  /** The names of rows being compiled, each its row's button for a screen reader, with what says the row is the one open. */
  names?: Map<Element, string | null>,
  /** What this window does (`ViewOptions.may`). */
  may?: ViewOptions['may'] };

// What a row opens. A theme draws a row as a link with no address, which a screen reader takes for loose text: here it's
// made a button by its name, and the one open said, in every theme. A row with buttons of its own (×, the speaker) is an
// item holding them, its name the button that opens it (a button's own parts aren't read out).
const ROW_ACTIONS = new Set(['tab.activate', 'pin.open', 'favorite.open', 'split.focus', 'archive.restore']);

// The behaviors that change what Margin keeps: none in a window that keeps nothing (`ViewOptions.may`).
const EDITS = new Set(['m-rename', 'm-drop']);

/** What's in an element, counted while it's compiled for a window that does only some of it (Plan's own two). */
type Held = { lost: boolean, left: boolean };

function compileBlock(nodes: ChildNode[], ctx: CompileCtx, locals: Set<string>): Plan {
  const frag = ctx.doc.createDocumentFragment();
  const bindings: Plan['bindings'] = [];
  const heads = new Set<string>();
  const usePath = (path: Path) => { heads.add(path[0]); };
  const visit = (parent: Node, list: ChildNode[], at: number[], held: Held) => {
    const kept = significant(list);
    for (const node of kept) {
      const path = [...at, parent.childNodes.length];
      if (node.nodeType === 3) {
        let data = (node as Text).data;
        if (ctx.guard) {
          const g = guardText(data);
          if (g.removed) { ctx.warn?.(`static text in a guarded part, not shown: ${JSON.stringify(g.removed.slice(0, 60))}`); data = g.text; if (!data) continue; }
        }
        const parts = interpolation(data);
        if (parts) {
          parent.appendChild(ctx.doc.createTextNode(''));
          for (const p of parts) if (typeof p !== 'string') usePath(p);
          bindings.push({ kind: 'text', path, parts });
          held.left = true;
        } else parent.appendChild(ctx.doc.createTextNode(data));
        continue;
      }
      if (node.nodeType !== 1) continue;
      const el = (node as Element);
      const name = el.localName;
      if (el.namespaceURI !== SVG_NS && name === 'm-for') {
        // (`each` and `as`: the sanitizer keeps no <m-for> without them, nor an <m-if> without `test`.)
        const each = splitPath(el.getAttribute('each')!.replace(HOLE, '$1'));
        const as = el.getAttribute('as')!;
        const key = el.getAttribute('key') || 'id';
        usePath(each);
        const body = compileBlock([...el.childNodes], ctx, new Set([...locals, as]));
        if (gone(held, body)) continue;
        for (const h of body.heads) if (h !== as) heads.add(h);
        // A row is pure when it reads nothing but its own item (and what's
        // inside it): then the same item object means nothing to do.
        const pure = [...body.heads].every((h) => h === as);
        parent.appendChild(ctx.doc.createComment(''));
        bindings.push({ kind: 'for', path, each, as, key, body, pure, window: el.hasAttribute('window') });
        continue;
      }
      if (el.namespaceURI !== SVG_NS && name === 'm-if') {
        const said = el.getAttribute('test')!;
        const neg = said.startsWith('!');
        const test = splitPath(said.replace(/^!/, ''));
        usePath(test);
        const children = [...el.childNodes];
        const elseAt = children.findIndex((c) => c.nodeType === 1 && (c as Element).localName === 'm-else');
        // (No space is made in such a window either.)
        if (ctx.may && elseAt < 0 && !neg && test[0] === 'newSpace') { held.lost = true; continue; }
        const yes = compileBlock(elseAt < 0 ? children : children.slice(0, elseAt), ctx, locals);
        const no = elseAt < 0 ? null : compileBlock([...children[elseAt].childNodes], ctx, locals);
        if (gone(held, yes, no)) continue;
        for (const h of yes.heads) heads.add(h);
        if (no) for (const h of no.heads) heads.add(h);
        parent.appendChild(ctx.doc.createComment(''));
        bindings.push({ kind: 'if', path, test, neg, yes, no });
        continue;
      }
      if (name === 'template') continue; // a part: compiled once (View), shown in its slot
      // (A button for what this window doesn't do isn't there; one that says the space's name says it, and is no button.)
      const asks = ctx.may ? el.getAttribute('m-action') : null;
      const words = asks !== null && !ctx.may!(asks, el.getAttribute('m-arg'));
      if (words && !el.textContent?.includes('{{space.name}}')) { held.lost = true; continue; }
      const before = [bindings.length, ctx.behaviors.length], its: Held = { lost: false, left: words || asks !== null || el.namespaceURI !== SVG_NS && /^m-(?!drag-region$|piece$)/.test(name) };
      const copy = el.namespaceURI === SVG_NS ? ctx.doc.createElementNS(SVG_NS, el.localName) : ctx.doc.createElement(name);
      const own: Own[] = [];
      // (A name takes the direction it's written in, so one too long is cut at its end; it stands where the others do.)
      if (el.hasAttribute('m-rename') && !el.hasAttribute('dir')) copy.setAttribute('dir', 'auto');
      let role: string | null = null, current: string | null = null; // (set after its attributes, over the theme's)
      if (ctx.names?.has(el)) { role = 'button'; current = ctx.names.get(el) ?? null; }
      if (ROW_ACTIONS.has(el.getAttribute('m-action') ?? '') && name !== 'button') {
        // (A favorite is its tile: its name shows in some themes only, and a name that isn't drawn can't be pressed.)
        const title = el.getAttribute('m-action') !== 'favorite.open' && el.querySelector('button') && el.querySelector('[m-rename]'), open = el.getAttribute('m-class:active');
        if (title) {
          (ctx.names ??= new Map()).set(title, open);
          role = el.getAttribute('role') ? 'group' : 'listitem';
        } else [role, current] = ['button', open];
      }
      if (current && !el.hasAttribute('m-attr:aria-current')) { const p = splitPath(current.replace(HOLE, '$1')); usePath(p); own.push({ kind: 'attr', name: 'aria-current', p }); }
      const guarded = ctx.guard || (el.namespaceURI !== SVG_NS && GUARDED_SLOT.has(name));
      for (const attr of [...el.attributes]) {
        let a = attr.name;
        let value = attr.value;
        if (guarded && TEXT_ATTR.has(a)) {
          const g = guardText(value);
          if (g.removed) { ctx.warn?.(`static ${a} in a guarded part, not shown: ${JSON.stringify(g.removed.slice(0, 60))}`); value = g.text; if (!value) continue; }
        }
        // Bind after the text guard, once when compiling the desktop UI.
        // WebKit's separate title timer cannot be dismissed by a host leave.
        if (ctx.controlHints && (a === 'title' || a === 'm-attr:title')) {
          const bound = a === 'm-attr:title';
          a = bound ? 'm-attr:data-help' : 'data-help';
          // A title may have been the only name of an icon-only control.
          if (!el.hasAttribute('aria-label') && !el.hasAttribute('m-attr:aria-label')
            && (el.getAttribute('role') === 'radio' || (name === 'button' && !el.textContent?.trim()))) {
            if (bound) own.push({ kind: 'attr', name: 'aria-label', p: splitPath(value.replace(HOLE, '$1')) });
            else {
              const parts = interpolation(value);
              if (parts) own.push({ kind: 'interp', name: 'aria-label', parts });
              else copy.setAttribute('aria-label', value);
            }
          }
        }
        if (a.startsWith('m-attr:')) { const p = splitPath(value.replace(HOLE, '$1')); usePath(p); own.push({ kind: 'attr', name: a.slice(7), p }); continue; }
        if (a.startsWith('m-class:')) {
          const p = splitPath(value.replace(HOLE, '$1')), name = a.slice(8);
          usePath(p);
          own.push({ kind: el.getAttribute('data-motion-class') === name ? 'motion' : 'class', name, p });
          continue;
        }
        if (a.startsWith('m-style:')) { const p = splitPath(value.replace(HOLE, '$1')); usePath(p); own.push({ kind: 'style', name: a.slice(8), p }); continue; }
        if (a === 'm-icon' || a === 'm-input' || a === 'm-clock') its.left = true;
        if (a === 'm-icon') { const p = splitPath(value.replace(HOLE, '$1')); usePath(p); own.push({ kind: 'icon', p }); continue; }
        if (words && (a === 'm-action' || a === 'aria-haspopup' || a === 'aria-label' || a === 'title')) continue;
        if (a === 'm-action') {
          const arg = el.getAttribute('m-arg');
          const p = arg != null && HOLE.test(arg) ? splitPath(arg.replace(HOLE, '$1')) : null;
          if (p) usePath(p);
          own.push({ kind: 'action', name: value, p, literal: p ? null : arg });
          continue;
        }
        if (a === 'm-arg') continue;
        if (a === 'm-input') {
          own.push({ kind: 'input', name: value });
          copy.setAttribute(a, value);
          // Margin's Settings inputs: their type is Margin's to set.
          if (value === 'setting-number') copy.setAttribute('type', 'number');
          if (value === 'setting-toggle') { copy.setAttribute('type', 'checkbox'); copy.setAttribute('switch', ''); }
          if (value === 'setting-shortcut') { copy.setAttribute('type', 'text'); copy.setAttribute('readonly', ''); }
          if (value === 'setting-color') copy.setAttribute('type', 'color');
          continue;
        }
        if (ctx.may && EDITS.has(a)) continue; // (nothing is named or dropped there)
        if (a.startsWith('m-')) {
          // A behavior: kept as written (a theme's CSS can select it), and
          // known to the view with the element's scope.
          ctx.behaviors.push({ name: a, value });
          own.push({ kind: 'behavior', name: a, value });
          copy.setAttribute(a, value);
          continue;
        }
        const parts = interpolation(value);
        if (parts) { for (const p of parts) if (typeof p !== 'string') usePath(p); own.push({ kind: 'interp', name: a, parts }); continue; }
        copy.setAttribute(a, value);
      }
      if (role) copy.setAttribute('role', role);
      if (words) { copy.setAttribute('m-words', ''); copy.setAttribute('tabindex', '-1'); }
      if (name === 'm-page') own.push({ kind: 'page' });
      if (own.length) bindings.push({ kind: 'element', path, own });
      parent.appendChild(copy);
      const slot = el.namespaceURI !== SVG_NS ? SLOTS[name] : null;
      if (slot) {
        // Its part (or what's inside it) goes in while the test holds.
        usePath(slot.test);
        const inside = [...el.childNodes].filter((c) => c.nodeType === 1 || /\S/.test(c.nodeValue ?? ''));
        if (!inside.length && name === 'm-window-controls') inside.push(plainWindowButtons(ctx.doc));
        const fallback = inside.length ? compileBlock(inside, GUARDED_SLOT.has(name) ? { ...ctx, guard: true } : ctx, locals) : null;
        if (fallback) for (const h of fallback.heads) heads.add(h);
        bindings.push({ kind: 'slot', path, slot: name, part: slot.part, test: slot.test, fallback });
      } else if (name !== 'm-page') visit(copy, [...el.childNodes], path, its);
      // (With all it was there for left out, it goes too: a row at the foot, a heading, the line between two lists.)
      if (its.lost && !its.left) {
        copy.remove();
        bindings.length = before[0];
        ctx.behaviors.length = before[1];
        held.lost = true;
        continue;
      }
      held.lost ||= its.lost;
      held.left ||= its.left;
    }
  };
  const all: Held = { lost: false, left: false };
  visit(frag, nodes, [], all);
  // A row's first node must stay put while content comes and goes before a
  // list's or a condition's anchor: start such a block with an empty marker.
  if (!frag.firstChild || (frag.firstChild.nodeType === 8)) {
    frag.insertBefore(ctx.doc.createComment(''), frag.firstChild);
    for (const b of bindings) b.path[0]++;
  }
  return { frag, bindings, heads, single: frag.childNodes.length === 1, ...all };
}
/** Counts a list's or a condition's blocks in what they're in; true: they had only what's left out, so they aren't there. */
function gone(held: Held, ...blocks: (Plan | null)[]): boolean {
  const lost = blocks.some((b) => b?.lost), left = blocks.some((b) => b?.left);
  held.lost ||= lost;
  held.left ||= left;
  return lost && !left;
}

// Whitespace between elements, as authors indent: dropped when it holds a
// newline, else kept as one space (it can matter between inline elements).
function significant(list: ChildNode[]) {
  const out: Node[] = [];
  for (const n of list) {
    if (n.nodeType === 3) {
      const t = (n as Text).data;
      // (A template's node: in a document.)
      if (!/\S/.test(t)) { if (!t.includes('\n') && t.length) out.push(n.ownerDocument!.createTextNode(' ')); continue; }
      out.push(n);
    } else if (n.nodeType === 1) out.push(n);
  }
  return out;
}

const nodeAt = (root: DocumentFragment, path: number[]) => {
  let n: Node = root;
  for (const i of path) n = n.childNodes[i];
  return n;
};

// ---------------------------------------------------------------------------
// Instances: a block made real, its bindings live.

class Block {
  // Its fields (set in its constructor and methods; declared only: nothing at run time).
  declare doc: Document;
  declare scope: Scope;
  declare first: ChildNode;
  declare last: ChildNode;
  declare single: boolean;
  declare parts: Binding[];
  declare frag: DocumentFragment | null;
  // A list's row (ForBinding): its key, the item it shows, its place in the old order.
  declare key: string | number;
  declare item: unknown;
  declare at: number;
  constructor(plan: Plan, view: View, scope: Scope) {
    const frag = (plan.frag.cloneNode(true) as DocumentFragment);
    this.doc = view.doc;
    this.scope = scope;
    // (A block has a node at least: compileBlock starts an empty one with a marker.)
    this.first = frag.firstChild!;
    this.last = frag.lastChild!;
    this.single = plan.single;
    const targets = plan.bindings.map((b) => nodeAt(frag, b.path));
    this.parts = plan.bindings.map((b, i) => makeBinding(b, targets[i], view, scope));
    this.frag = frag; // holds the nodes until the block is inserted
  }
  update() { for (const p of this.parts) p.update(this.scope); }
  insertBefore(parent: Node, ref: Node | null) {
    if (this.frag) { parent.insertBefore(this.frag, ref); this.frag = null; return; }
    if (this.single) { parent.insertBefore(this.first, ref); return; }
    let n = this.first;
    const end = this.last;
    // (`next`: there is one until `end`.)
    for (;;) { const next = n.nextSibling; parent.insertBefore(n, ref); if (n === end) break; n = next!; }
  }
  // Out of the DOM. A row of several nodes keeps them, in order, in a
  // fragment until it goes back in.
  remove() {
    if (this.frag) return;
    if (this.single) { (this.first as ChildNode).remove(); return; }
    const frag = this.doc.createDocumentFragment();
    let n = this.first;
    const end = this.last;
    for (;;) { const next = n.nextSibling; frag.appendChild(n); if (n === end) break; n = next!; }
    this.frag = frag;
  }
}

// A binding made real.
type Binding = { update(scope: Scope): void };
function makeBinding(b: BindingPlan, node: Node, view: View, scope: Scope): Binding {
  switch (b.kind) {
    case 'text': return new TextBinding(node as Text, b.parts);
    case 'element': return new ElementBinding(node as HTMLElement | SVGElement, b.own, view, scope);
    case 'for': return new ForBinding(node as ChildNode, b, view);
    case 'if': return new IfBinding(node as ChildNode, b, view);
    case 'slot': return new SlotBinding(node as Element, b, view);
  }
  throw new Error(`renderer: unknown binding ${(b as BindingPlan).kind}`);
}

class TextBinding {
  // Its fields (set in its constructor and methods; declared only: nothing at run time).
  declare node: Text;
  declare parts: Parts;
  declare last: string;
  constructor(node: Text, parts: Parts) { this.node = node; this.parts = parts; this.last = ''; }
  update(scope: Scope) {
    const v = joinParts(this.parts, scope);
    if (v !== this.last) { this.last = v; this.node.data = v; }
  }
}

const isAria = (name: string) => name.startsWith('aria-');
const BOOLEAN = new Set(['hidden', 'disabled']);

class ElementBinding {
  // Its fields (set in its constructor and methods; declared only: nothing at run time).
  declare el: HTMLElement | SVGElement;
  declare view: View;
  declare own: Own[];
  declare last: unknown[];
  constructor(el: HTMLElement | SVGElement, own: Own[], view: View, scope: Scope) {
    this.el = el;
    this.view = view;
    this.own = own;
    this.last = own.map(() => undefined);
    if (view.preview) return; // inert swipe panes need the values, never the action and input scopes
    for (const o of own) {
      if (o.kind === 'action') view.actions.set(el, { name: o.name, p: o.p, literal: o.literal, scope });
      if (o.kind === 'input') { view.inputs.set(el, o.name); view.scopes.set(el, scope); }
      if (o.kind === 'behavior') {
        let entry = view.behaviorEls.get(el);
        if (!entry) { entry = { attrs: {}, scope }; view.behaviorEls.set(el, entry); }
        entry.attrs[o.name] = o.value;
      }
      if (o.kind === 'page') view.pageEl = el;
    }
  }
  update(scope: Scope) {
    const el = this.el;
    const own = this.own;
    for (let i = 0; i < own.length; i++) {
      const o = own[i];
      switch (o.kind) {
        case 'interp': {
          const v = joinParts(o.parts, scope);
          if (v !== this.last[i]) { this.last[i] = v; el.setAttribute(o.name, v); }
          break;
        }
        case 'attr': {
          let v = lookup(scope, o.p);
          if (BOOLEAN.has(o.name)) v = v ? '' : null;
          else if (isAria(o.name)) v = v == null || typeof v === 'object' ? null : String(v);
          else v = v == null || v === false || typeof v === 'object' ? null : v === true ? '' : String(v);
          // (`v`: a string or null, set just above.)
          if (v !== this.last[i]) { this.last[i] = v; if (v === null) el.removeAttribute(o.name); else el.setAttribute(o.name, v as string); }
          break;
        }
        case 'class':
        case 'motion': {
          const v = Boolean(lookup(scope, o.p));
          if (v !== this.last[i]) {
            // Let a theme distinguish an actual state change from first paint,
            // a remounted list item, or an inert destination during a swipe.
            if (o.kind === 'motion' && this.last[i] !== undefined && !this.view.preview && !el.hasAttribute('m-changed')) {
              el.setAttribute('m-changed', '');
            }
            this.last[i] = v;
            el.classList.toggle(o.name, v);
          }
          break;
        }
        case 'style': {
          let v = lookup(scope, o.p);
          if (v != null && v !== '' && !checkCssValue(v)) { this.view?.warn?.(`m-style:${o.name}: value refused`); v = null; }
          v = v == null || v === '' ? null : String(v);
          // (`v`: a string or null, as above.)
          if (v !== this.last[i]) { this.last[i] = v; if (v === null) el.style.removeProperty(o.name); else el.style.setProperty(o.name, v as string); }
          break;
        }
        case 'icon': {
          let v = lookup(scope, o.p);
          v = checkIconUrl(v) ? v : null;
          // (`v`: an icon's data: URL or null.)
          if (v !== this.last[i]) { this.last[i] = v; if (v === null) el.removeAttribute('src'); else el.setAttribute('src', v as string); }
          break;
        }
        default: break;
      }
    }
  }
}

class IfBinding {
  // Its fields (set in its constructor and methods; declared only: nothing at run time).
  declare anchor: ChildNode;
  declare b: IfPlan;
  declare view: View;
  declare state: boolean | null;
  declare blocks: [Block | null, Block | null];
  constructor(anchor: ChildNode, b: IfPlan, view: View) {
    this.anchor = anchor;
    this.b = b;
    this.view = view;
    this.state = null; // true, false, or null before the first update
    this.blocks = [null, null]; // [yes, no], kept once made
  }
  update(scope: Scope) {
    const v = Boolean(lookup(scope, this.b.test)) !== this.b.neg;
    const idx = v ? 0 : 1;
    if (v === this.state) { const blk = this.blocks[idx]; if (blk) blk.update(); return; }
    if (this.state !== null) { const old = this.blocks[this.state ? 0 : 1]; if (old) old.remove(); }
    this.state = v;
    const plan = v ? this.b.yes : this.b.no;
    if (!plan) return;
    let blk = this.blocks[idx];
    if (!blk) { blk = new Block(plan, this.view, scope); this.blocks[idx] = blk; }
    else blk.scope = scope;
    blk.update();
    // (An anchor is always in its block, never a block's only node: compileBlock.)
    blk.insertBefore(this.anchor.parentNode!, this.anchor);
  }
}

// A slot (<m-menu>, <m-editor>, ...): the theme's part for it, made once and
// kept, inside it while the view model's test holds. When the test stops
// holding, the slot is marked `m-closing` (and inert: no focus, no presses)
// and, when the theme gives that slot a way out (`--m-exit` set on it while
// closing: `m-menu[m-closing] { --m-exit: 1 }`, and the animations it starts),
// the part leaves once they've ended (followed by their events), SLOT_EXIT_MS
// at most; none: at once, as before.
const SLOT_EXIT_MS = 400;
class SlotBinding {
  // Its fields (set in its constructor and methods; declared only: nothing at run time).
  declare el: Element;
  declare b: SlotPlan;
  declare view: View;
  declare block: Block | null;
  declare shown: boolean;
  declare leaving: boolean;
  declare turn: number; // the leave going on (one stopped doesn't take away what came after)
  constructor(el: Element, b: SlotPlan, view: View) {
    this.el = el;
    this.b = b;
    this.view = view;
    this.block = null;
    this.shown = false;
    this.leaving = false;
    this.turn = 0;
  }
  update(scope: Scope) {
    const on = Boolean(lookup(scope, this.b.test));
    // Leave the existing form untouched while the next theme arrives. The old controls belong to
    // the previous Space. A cancelled switch resumes the same block, including its scroll position.
    if (this.b.part === 'launcher' && this.shown && !this.leaving) {
      const el = this.el as HTMLElement;
      if (this.view.holdLauncher) {
        if (!el.inert) {
          el.inert = true;
          // Both engines can retain focus until the next paint. Release only
          // a control in the outgoing form, never the sidebar or command bar.
          const focused = this.view.container.activeElement;
          if (focused && el.contains(focused)) (focused as HTMLElement).blur?.();
        }
        return;
      }
      if (on && el.inert) el.inert = false;
    }
    if (!on) {
      if (this.shown && !this.leaving) this.leave(); // (shown: made)
      return;
    }
    const plan = this.view.parts.get(this.b.part) ?? this.b.fallback;
    if (!plan) return;
    if (this.leaving) this.stay();
    if (!this.block) this.block = this.b.part === 'launcher' ? this.view.launcherBlock(plan, scope) : new Block(plan, this.view, scope);
    this.block.scope = scope;
    this.block.update();
    if (!this.shown) { this.block.insertBefore(this.el, null); this.shown = true; }
  }
  leave() {
    const el = this.el as HTMLElement;
    const win = el.ownerDocument.defaultView!;
    el.setAttribute('m-closing', '');
    el.inert = true;
    this.leaving = true;
    const turn = ++this.turn;
    // (The animations the mark starts, followed by their events, never by getAnimations: WebKit's matchingAnimations
    // crashed its web process from it, Element's too goes through it: DECISIONS.md "A slot's way out followed by events".)
    const running = new Map<EventTarget, number>();
    const onStart = (e: Event) => { running.set(e.target!, (running.get(e.target!) ?? 0) + 1); };
    const onEnd = (e: Event) => {
      const n = running.get(e.target!) ?? 0;
      if (!n) return; // (one running before the mark)
      if (n === 1) running.delete(e.target!); else running.set(e.target!, n - 1);
      if (!running.size) done();
    };
    const done = () => {
      el.removeEventListener('animationstart', onStart);
      el.removeEventListener('animationend', onEnd);
      el.removeEventListener('animationcancel', onEnd);
      if (!this.leaving || this.turn !== turn) return;
      this.stay();
      this.block!.remove();
      this.shown = false;
    };
    // (A theme's way out says itself on the closing slot, `--m-exit` (themes README); none: at once, as before.)
    if (!win.getComputedStyle(el).getPropertyValue('--m-exit').trim()) { done(); return; }
    // (None named on the slot or in its part with the mark, Reduce Motion's say (`animation: none`): at once. Read from
    // the style the mark gave, never by counting frames: on a loaded machine an animation's first event can come frames
    // late (Chromium's compositor holding its start), and "none started by the second frame" took the part away before
    // its way out began, 2026-12-02: DECISIONS.md, "The whole gate in CI".)
    const named = (n: Element) => win.getComputedStyle(n).animationName.split(',').some((a) => a.trim() !== '' && a.trim() !== 'none');
    if (!named(el) && ![...el.querySelectorAll('*')].some(named)) { done(); return; }
    el.addEventListener('animationstart', onStart);
    el.addEventListener('animationend', onEnd);
    el.addEventListener('animationcancel', onEnd);
    // (Never past SLOT_EXIT_MS, a hidden window's frames paused or an endless one among them.)
    win.setTimeout(done, SLOT_EXIT_MS);
  }
  stay() {
    const el = this.el as HTMLElement;
    this.leaving = false;
    el.removeAttribute('m-closing');
    el.inert = false;
  }
}

// Longest increasing subsequence of `seq` (entries < 0 are skipped); returns
// the indexes into seq that are in it.
function lis(seq: number[]) {
  const tails: number[] = [];
  const prev: number[] = new Array(seq.length);
  for (let i = 0; i < seq.length; i++) {
    const v = seq[i];
    if (v < 0) continue;
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (seq[tails[mid]] < v) lo = mid + 1; else hi = mid; }
    prev[i] = lo > 0 ? tails[lo - 1] : -1;
    tails[lo] = i;
  }
  const out = new Set<number>();
  let k = tails.length ? tails[tails.length - 1] : -1;
  while (k >= 0) { out.add(k); k = prev[k]; }
  return out;
}

class ForBinding {
  // Its fields (set in its constructor and methods; declared only: nothing at run time).
  declare anchor: ChildNode;
  declare b: ForPlan;
  declare view: View;
  declare rows: Block[];
  declare byKey: Map<string | number, Block>;
  declare pool: Map<string | number, Block>;
  declare items: unknown[] | null;
  declare keys: (string | number)[]; // each item's key, a repeated one made its own (`items`' order)
  declare scope: Scope | null; // the scope its rows were last drawn in
  declare win: ListWindow | null; // `window`: only the rows near its scroller's view drawn
  constructor(anchor: ChildNode, b: ForPlan, view: View) {
    this.anchor = anchor;
    this.b = b;
    this.view = view;
    this.rows = []; // in DOM order
    this.byKey = new Map();
    this.pool = new Map(); // rows that left, kept for when their key comes back
    this.items = null;
    this.keys = [];
    this.scope = null;
    this.win = null;
  }
  key(item: unknown, i: number) {
    const k = item != null && typeof item === 'object' && own.call(item, this.b.key) ? (item as Record<string, unknown>)[this.b.key] : undefined;
    return typeof k === 'string' || typeof k === 'number' ? k : `\u0000${i}`;
  }
  update(scope: Scope) {
    const list = lookup(scope, this.b.each);
    const items = Array.isArray(list) ? list : [];
    if (this.b.pure && items === this.items) return;
    this.items = items;
    this.scope = scope;
    const keys: (string | number)[] = new Array(items.length);
    const seen = new Set<string | number>();
    for (let i = 0; i < items.length; i++) {
      let k = this.key(items[i], i);
      if (seen.has(k)) { k = `${k}\u0000${i}`; this.view.warn?.(`m-for ${this.b.each.join('.')}: repeated key`); }
      seen.add(k);
      keys[i] = k;
    }
    this.keys = keys;
    if (this.b.window && !this.win) this.win = ListWindow.make(this);
    if (this.win) this.win.place(); else this.draw(0, items.length);
  }
  // Draws items[from, to) as its rows (all of them unless it's windowed), in order, before its anchor (a windowed
  // list's: before its bottom spacer). Rows are kept by key: one whose item is the same object is left as it is.
  draw(from: number, to: number) {
    const items = this.items!;
    const keys = this.keys;
    const scope = this.scope!;
    const { pure, as } = this.b;
    const view = this.view;
    const old = this.rows;
    const n = to - from;
    const next: Block[] = new Array(n);
    const at = new Map<string | number, number>();
    let fresh = 0;
    for (let j = 0; j < n; j++) {
      const item = items[from + j];
      const k = keys[from + j];
      at.set(k, j);
      let row = this.byKey.get(k);
      if (!row) {
        row = this.pool.get(k);
        if (row) { this.pool.delete(k); row.at = -1; } else {
          const rowScope = { name: as, value: item, parent: scope };
          row = new Block(this.b.body, view, rowScope);
          row.key = k;
          row.item = undefined;
          row.at = -1;
        }
        fresh++;
      }
      row.scope.parent = scope;
      if (!pure || row.item !== item) { row.item = item; row.scope.value = item; row.update(); }
      next[j] = row;
    }
    // Rows that left: out of the DOM, into the pool.
    if (old.length + fresh !== n || fresh) {
      for (const row of old) {
        if (at.has(row.key) && next[at.get(row.key)!] === row) continue;
        row.remove();
        this.byKey.delete(row.key);
        this.pool.set(row.key, row);
      }
      // (A windowed list keeps as many as it draws: the rows a scroll back brings again, never the whole list's.)
      const cap = this.win ? Math.max(WINDOW_POOL, n) : view.options.rowPool ?? Math.max(256, items.length);
      // (`first`: the pool has one, it's over its cap.)
      while (this.pool.size > cap) { const first = this.pool.keys().next().value!; this.pool.delete(first); }
    }
    // Order: rows on the longest increasing run of old positions stay;
    // the rest (and new rows) go in front of their successor.
    let same = next.length === old.length;
    if (same) for (let i = 0; i < next.length; i++) if (next[i] !== old[i]) { same = false; break; }
    if (!same) {
      for (let i = 0; i < old.length; i++) old[i].at = i;
      const seq = next.map((r) => (this.byKey.get(r.key) === r ? r.at : -1));
      const stay = lis(seq);
      const parent = this.anchor.parentNode!; // (in its block: IfBinding's anchor)
      let ref: ChildNode = this.win ? this.win.bottom : this.anchor;
      for (let i = next.length - 1; i >= 0; i--) {
        const row = next[i];
        if (!stay.has(i)) row.insertBefore(parent, ref);
        ref = row.first;
      }
      this.byKey.clear();
      for (const row of next) this.byKey.set(row.key, row);
    }
    this.rows = next;
  }
}

// A windowed list (`<m-for … window>`, themes README "Long lists"): only the rows near its scroller's view are drawn, the
// rows before and after them stood for by two empty spacers (<m-spacer>) as tall as they'd be, so the scroller's
// height, its scrollbar and every drawn row's place are what they'd be with all of them drawn. Its scroller is the
// list's parent element. A drawn row's height is measured (from its first element to the next row's); one never drawn
// is taken as tall as the drawn ones of its kind (its item's `kind`), else as all drawn ones are on average. The rows
// drawn reach two of the scroller's heights past its view on each side, and are drawn again when a scroll comes within
// one of their edge (on the scroll event, before its frame is painted), when its size changes, and when its items do.
// While the Library slides in only the rows in view are drawn (`View.seenOnly`), the rest once it's there (`fillLists`).
const WINDOW_FIRST = 40; // rows drawn while the scroller has no size yet (not laid out, or not shown)
const WINDOW_POOL = 32; // rows kept out of the DOM for a scroll back, at least
const WINDOW_GUESS = 24; // a row's height (px) before any is measured
class ListWindow {
  // Its fields (set in its constructor and methods; declared only: nothing at run time).
  declare list: ForBinding;
  declare scroller: HTMLElement;
  declare top: HTMLElement;
  declare bottom: HTMLElement;
  declare heights: Map<string | number, { h: number, kind: string }>; // measured, by key
  declare kinds: Map<string, { sum: number, n: number }>; // the measured heights by kind, for the rows never drawn
  declare from: number; // the rows drawn: items[from, to)
  declare to: number;
  static make(list: ForBinding): ListWindow | null {
    const parent = list.anchor.parentNode;
    if (!parent || parent.nodeType !== 1) {
      list.view.warn?.(`m-for ${list.b.each.join('.')} window: its parent isn't an element (its scroller), drawn whole`);
      return null;
    }
    return new ListWindow(list, parent as HTMLElement);
  }
  constructor(list: ForBinding, scroller: HTMLElement) {
    this.list = list;
    this.scroller = scroller;
    this.heights = new Map();
    this.kinds = new Map();
    this.from = 0;
    this.to = 0;
    const doc = list.view.doc;
    this.top = doc.createElement('m-spacer');
    this.bottom = doc.createElement('m-spacer');
    // (Before any row is drawn: made on the list's first update. The rows go between them.)
    scroller.insertBefore(this.top, list.anchor);
    scroller.insertBefore(this.bottom, list.anchor);
    if (list.view.preview) return; // a detached snapshot never scrolls or observes sizes
    scroller.addEventListener('scroll', () => this.scrolled(), { passive: true });
    const win = doc.defaultView;
    if (win && typeof win.ResizeObserver === 'function') new win.ResizeObserver(() => this.place()).observe(scroller);
  }
  // Its scroller's size now, or null while it has none to measure (not in the document, not laid out, not shown).
  frame(): { h: number, k: number, viewTop: number } | null {
    const sc = this.scroller;
    const h = sc.clientHeight;
    if (!sc.isConnected || !(h > 0) || !sc.getClientRects().length) return null;
    // (`k`: CSS px per screen px, a transform's scale undone; 1 unless the scroller is scaled.)
    const box = sc.getBoundingClientRect();
    const k = box.height > 0 && Math.abs(sc.offsetHeight / box.height - 1) > 0.01 ? sc.offsetHeight / box.height : 1;
    // (The view's top in the list's own terms: from its top spacer's top.)
    const viewTop = (box.top + sc.clientTop / k - this.top.getBoundingClientRect().top) * k;
    return { h, k, viewTop };
  }
  kindOf(item: unknown): string {
    const kind = item != null && typeof item === 'object' ? (item as { kind?: unknown }).kind : undefined;
    return typeof kind === 'string' ? kind : '';
  }
  // A row's height: measured, else its kind's (the mean of those measured), else every measured row's mean.
  heightOf(i: number, all: number): number {
    const m = this.heights.get(this.list.keys[i]);
    if (m) return m.h;
    const kind = this.kinds.get(this.kindOf(this.list.items![i]));
    return kind && kind.n ? kind.sum / kind.n : all;
  }
  // Where each row starts in the list (offs[i]; offs[n]: the whole list's height).
  offsets(): number[] {
    let sum = 0;
    let n = 0;
    for (const k of this.kinds.values()) { sum += k.sum; n += k.n; }
    const all = n ? sum / n : WINDOW_GUESS;
    const count = this.list.items!.length;
    const offs = new Array(count + 1);
    offs[0] = 0;
    for (let i = 0; i < count; i++) offs[i + 1] = offs[i] + this.heightOf(i, all);
    return offs;
  }
  // The rows drawn now, measured (each from its first element's top to the next one's, the last to the bottom
  // spacer's). Whether any came out other than `offs` had it.
  measure(k: number, offs: number[] | null): boolean {
    const rows = this.list.rows;
    if (!rows.length) return false;
    let next = this.bottom.getBoundingClientRect().top;
    let changed = false;
    for (let j = rows.length - 1; j >= 0; j--) {
      const el = firstElement(rows[j]);
      // (A row with no box, nothing of it drawn or `display: none`: no height, its top the next one's.)
      const top = el && el.getClientRects().length ? el.getBoundingClientRect().top : next;
      const h = Math.max(0, (next - top) * k);
      next = top;
      // (Each row's own key and item: before a redraw, what's drawn may be from items that have since changed.)
      const i = this.from + j;
      const key = rows[j].key;
      const kind = this.kindOf(rows[j].item);
      const was = this.heights.get(key);
      if (!was || Math.abs(was.h - h) > 0.01 || was.kind !== kind) {
        if (was) { const s = this.kinds.get(was.kind)!; s.sum -= was.h; s.n--; }
        const s = this.kinds.get(kind) ?? { sum: 0, n: 0 };
        s.sum += h; s.n++;
        this.kinds.set(kind, s);
        this.heights.set(key, { h, kind });
      }
      if (!offs || Math.abs(offs[i + 1] - offs[i] - h) > 0.5) changed = true;
    }
    return changed;
  }
  // The rows for the view drawn, the spacers as tall as the rest.
  place() {
    const list = this.list;
    const count = list.items?.length ?? 0;
    const v = this.frame();
    if (!v) {
      // (Nothing to measure: the first rows, until the scroller has a size (its ResizeObserver says so).)
      this.drawn(0, Math.min(count, WINDOW_FIRST), null);
      return;
    }
    this.measure(v.k, null); // (what's drawn, before it's moved: the heights the window is worked out from)
    for (let pass = 0; pass < 3; pass++) {
      const offs = this.offsets();
      const reach = list.view.seenOnly ? 0 : 2 * v.h;
      if (list.view.seenOnly) list.view.short.add(this);
      const from = Math.max(0, upper(offs, v.viewTop - reach) - 1);
      const to = Math.min(count, upper(offs, v.viewTop + v.h + reach));
      this.drawn(from, to, offs);
      // (Rows drawn for the first time measured: worked out again when one wasn't as tall as taken.)
      if (!this.measure(v.k, offs)) return;
    }
    this.drawn(this.from, this.to, this.offsets());
  }
  drawn(from: number, to: number, offs: number[] | null) {
    const changed = this.from !== from || this.to !== to;
    this.list.draw(from, to);
    this.from = from;
    this.to = to;
    const o = offs ?? this.offsets();
    this.top.style.height = `${o[from]}px`;
    this.bottom.style.height = `${o[o.length - 1] - o[to]}px`;
    if (changed) this.list.view.options.onWindowRows?.();
  }
  // A scroll: the rows drawn again only when the view comes within one of its heights of the drawn rows' edge.
  scrolled() {
    const v = this.frame();
    if (!v) return;
    const count = this.list.items?.length ?? 0;
    const start = parseFloat(this.top.style.height) || 0;
    const end = start + (this.bottom.getBoundingClientRect().top - this.top.getBoundingClientRect().bottom) * v.k;
    const total = end + (parseFloat(this.bottom.style.height) || 0);
    const wantTop = Math.max(0, v.viewTop - v.h);
    const wantEnd = Math.min(total, v.viewTop + 2 * v.h);
    if ((this.from === 0 || start <= wantTop) && (this.to === count || end >= wantEnd)) return;
    this.place();
  }
}
// The first index whose value is over `y` (offs ascending).
function upper(offs: number[], y: number): number {
  let lo = 0;
  let hi = offs.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (offs[mid] <= y) lo = mid + 1; else hi = mid; }
  return lo;
}

// ---------------------------------------------------------------------------
// The sidebar's rows (View.rowElements): the first element of every row of a list of the view model's tab, pin, folder
// and private rows (ui/view-model.ts TabRow, PinRow, FolderRow, PrivateRow: not the palette's rows, the menus', the chips), in the
// blocks drawn now, nested lists too (a folder's pins).

const ROW_KINDS = new Set(['tab', 'pin', 'folder', 'private']);
const isRow = (item: unknown) => !!item && typeof item === 'object' && ROW_KINDS.has((item as { kind?: string }).kind as string)
  && ('pinned' in item || 'isFolder' in item || 'isPrivate' in item);
function firstElement(block: Block): Element | null {
  for (let n: ChildNode | null = block.first; n; n = n.nextSibling) {
    if (n.nodeType === 1) return n as Element;
    if (n === block.last) break;
  }
  return null;
}
function collectRows(block: Block, out: Element[]) {
  for (const part of block.parts) {
    if (part instanceof ForBinding) {
      const first = part.rows[0]?.item;
      // The mixed list may begin with a split before its first tab.
      const rows = isRow(first) || (first as { isSplit?: boolean } | null)?.isSplit;
      for (const row of part.rows) {
        if (rows) { const el = firstElement(row); if (el) out.push(el); }
        collectRows(row, out);
      }
    } else if (part instanceof IfBinding) {
      const shown = part.state === null ? null : part.blocks[part.state ? 0 : 1];
      if (shown) collectRows(shown, out);
    } else if (part instanceof SlotBinding) {
      if (part.shown && part.block) collectRows(part.block, out);
    }
  }
}

// Every list's rows (View.rowNodes): each row's top-level elements, whatever its list shows, nested lists too.
function collectListRows(block: Block, out: Set<Element>) {
  for (const part of block.parts) {
    if (part instanceof ForBinding) {
      for (const row of part.rows) {
        for (let n: ChildNode | null = row.first; n; n = n.nextSibling) {
          if (n.nodeType === 1) out.add(n as Element);
          if (n === row.last) break;
        }
        collectListRows(row, out);
      }
    } else if (part instanceof IfBinding) {
      const shown = part.state === null ? null : part.blocks[part.state ? 0 : 1];
      if (shown) collectListRows(shown, out);
    } else if (part instanceof SlotBinding) {
      if (part.shown && part.block) collectListRows(part.block, out);
    }
  }
}

// ---------------------------------------------------------------------------
// The view.

type Edges ={ left: number, top: number, right: number, bottom: number };
// Where the page goes (View.measure).
export type Layout = {
  insets: Edges, radius: number, radii: number[], outer: Edges & { radius: number }, container: { width: number, height: number },
  /** A split's panes laid out in `<m-page>` (ui/behaviors/split.ts): the split's id, each `<m-pane>`'s box by its item. */
  split?: string, panes?: { id: string, rect: number[] }[],
};

export type ViewOptions = {
  onWindowRows?: () => void,
  /** Show title text through the desktop window's shared hint owner. */
  controlHints?: boolean,
  /** A window that does only some of it (a private one, private-window.ts `privateMay`): whether it does this. A button for
   *  what it doesn't is left out of the theme as it's compiled, and nothing in it is renamed or dropped into. */
  may?: (action: string, arg: string | null) => boolean,
  /** Draw the page in isolation while the previous sidebar is still sliding. */
  launcherOnly?: { root: Element, slot: Element },
  onAction?: (name: string, arg: any, info: { element: Element, event: Event }) => void,
  onInput?: (name: string, value: string) => void,
  onLayout?: (layout: Layout) => void,
  onWarn?: (message: string) => void,
  sheets?: CSSStyleSheet[],
  /** Drawn in this light or dark whatever the page's own is (`sheets` made for it: ui/scheme-css.ts); none: the page's. */
  scheme?: Scheme,
  trustedOnly?: boolean,
  rowPool?: number,
};

// A theme root's inline style as what a pane's look hangs on: a slide's blend (--m-space-blend, frame by frame) and the
// Library's offsets left out.
function styleKey(style: string | null): string {
  return (style ?? '').replace(/--m-(space-blend|library-[\w-]+)\s*:[^;]*;?/g, '');
}

export class View {
  // Its fields (set in its constructor and methods; declared only: nothing at run time).
  declare container: ShadowRoot | Document;
  declare doc: Document;
  declare options: ViewOptions;
  declare actions: WeakMap<Element, { name: string, p: Path | null, literal: string | null, scope: Scope }>;
  declare inputs: WeakMap<Element, string>;
  declare scopes: WeakMap<Element, Scope>;
  declare behaviorEls: WeakMap<Element, { attrs: Record<string, string>, scope: Scope }>;
  declare pageEl: HTMLElement | SVGElement | null;
  declare behaviors: { name: string, value: string }[];
  declare warn: ((message: string) => void) | null;
  declare parts: Map<string, Plan>;
  declare plan: Plan;
  declare rootScope: Scope;
  declare block: Block | null;
  declare layout: Layout | null;
  holdLauncher = false;
  /** Windowed lists draw no more than what's in view (the Library sliding in), until `fillLists`. */
  seenOnly = false;
  readonly short = new Set<ListWindow>(); // (those drawn so)
  private declare stagedLauncher?: Block;
  private libraryOffset = 0;
  private libraryTrim = 0;
  declare frame: number;
  declare listeners: (() => void)[];
  declare sheets: CSSStyleSheet[];
  readonly preview: boolean;
  constructor(container: ShadowRoot | Document, template: DocumentFragment | View, options: ViewOptions = {}) {
    this.container = container;
    this.doc = container.nodeType === 9 ? (container as Document) : (container as ShadowRoot).ownerDocument as Document; // (a shadow root is in one)
    this.options = options;
    this.actions = new WeakMap();
    this.inputs = new WeakMap();
    this.scopes = new WeakMap(); // an input's scope
    this.behaviorEls = new WeakMap(); // element -> { attrs: { 'm-drag': 'tab', ... }, scope }
    this.pageEl = null;
    this.behaviors = [];
    this.warn = options.onWarn ?? null;
    // An inert swipe preview shares only the compiled template with this theme.
    // Block clones the plan's fragments. Scopes, bindings and DOM are always new.
    this.preview = template instanceof View;
    if (template instanceof View) {
      this.parts = template.parts;
      this.plan = template.plan;
    } else {
      this.parts = new Map();
      this.plan = this.compile(template);
    }
    this.rootScope = { name: null, value: {}, parent: null };
    this.block = null;
    this.layout = null;
    this.frame = 0;
    this.listeners = [];
    this.sheets = [];
    if (this.preview) return;
    this.adoptSheets();
  }

  private adoptSheets() {
    const { container, options } = this;
    const sheets = [options.scheme ? baseSheetIn(this.doc, options.scheme) : baseSheet(this.doc), ...(options.sheets ?? [])];
    container.adoptedStyleSheets = [...container.adoptedStyleSheets.filter((s) => !sheets.includes(s)), ...sheets];
    this.sheets = sheets;
  }

  // Reuse the compiled parts, input and action bindings, and the actual form when the
  // sidebar catches up. The caller supplies the very same sanitized theme.
  complete(container: ShadowRoot | Document, template: DocumentFragment, options: ViewOptions) {
    this.destroy();
    this.container = container;
    this.options = options;
    this.warn = options.onWarn ?? null;
    this.behaviors = [];
    this.plan = this.compile(template);
    this.adoptSheets();
    return this;
  }

  launcherBlock(plan: Plan, scope: Scope) {
    const block = this.stagedLauncher ?? new Block(plan, this, scope);
    this.stagedLauncher = this.options.launcherOnly ? block : undefined;
    return block;
  }

  private compile(template: DocumentFragment) {
    const ctx: CompileCtx = { controlHints: this.options.controlHints, doc: this.doc, behaviors: this.behaviors, guard: false, warn: (m) => this.warn?.(m), may: this.options.may };
    // The theme's parts, compiled once, before the template that shows them.
    const findParts = (nodes: NodeListOf<ChildNode>) => {
      for (const n of nodes) {
        if (n.nodeType !== 1) continue;
        const el = (n as Element);
        if (el.localName === 'template' && el.namespaceURI !== SVG_NS) {
          const name = el.getAttribute('m-part');
          if (name && !this.parts.has(name)) this.parts.set(name, compileBlock([...el.childNodes], GUARDED.has(name) ? { ...ctx, guard: true } : ctx, new Set<string>()));
          continue;
        }
        findParts(el.childNodes);
      }
    };
    const page = this.options.launcherOnly;
    if (page) {
      findParts(page.root.querySelectorAll('template[m-part="launcher"], template[m-part="settings"]'));
      const root = page.root.cloneNode(false) as Element;
      root.appendChild(page.slot.cloneNode(false));
      return compileBlock([root], ctx, new Set<string>());
    }
    findParts(template.childNodes);
    return compileBlock([...template.childNodes], ctx, new Set<string>());
  }

  /** Whether the theme reads the view model's `head` anywhere (its template or a part): what it draws. */
  reads(head: string) {
    return this.plan.heads.has(head) || [...this.parts.values()].some((part) => part.heads.has(head));
  }

  /** Renders the view model: the first call builds, later ones update. */
  update(vm: unknown) {
    this.rootScope.value = vm ?? {};
    if (!this.block) {
      this.block = new Block(this.plan, this, this.rootScope);
      this.block.update();
      if (this.stagedLauncher && !this.options.launcherOnly) this.stagedLauncher = undefined;
      const parent = this.container.nodeType === 9 ? (this.container as Document).body : this.container;
      this.block.insertBefore(parent, null);
      if (!this.preview) this.listen(parent);
    } else this.block.update();
    if (this.options.onLayout) this.scheduleLayout();
  }

  listen(parent: Node) {
    const click = (e: Event) => {
      let n = (e.target as any);
      const stop = this.container;
      let anchor = null;
      while (n && n !== stop && n !== this.doc) {
        if (!anchor && n.localName === 'a') anchor = n;
        const action = this.actions.get(n);
        if (action) {
          e.preventDefault();
          if (this.options.trustedOnly !== false && !e.isTrusted) return;
          const arg = action.p ? lookup(action.scope, action.p) : (action.literal ?? undefined);
          this.options.onAction?.(action.name, arg, { element: n, event: e });
          return;
        }
        n = n.parentNode;
      }
      if (anchor) e.preventDefault(); // links in a theme never navigate
    };
    const input = (e: Event) => {
      // (An input event's target: an element, one of Margin's inputs if it's known.)
      const name = this.inputs.get(e.target as Element);
      if (name) this.options.onInput?.(name, (e.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value);
    };
    parent.addEventListener('click', click);
    parent.addEventListener('input', input);
    this.listeners.push(() => { parent.removeEventListener('click', click); parent.removeEventListener('input', input); });
    if (typeof ResizeObserver === 'function' && this.options.onLayout) {
      const ro = new ResizeObserver(() => {
        // (A size there for a frame only is gone again by the report, which would look like no change, while what was drawn in
        // that frame was placed by it: the report after a new size is always made.)
        const now = this.layout && this.measure();
        if (now && !sameLayout(now, this.layout)) this.layout = null;
        this.scheduleLayout();
      });
      const host = this.container.nodeType === 9 ? this.doc.documentElement : (this.container as ShadowRoot).host;
      ro.observe(host);
      if (this.pageEl) ro.observe(this.pageEl);
      this.listeners.push(() => ro.disconnect());
    }
  }

  // --- What behaviors ask of the view (ui/behaviors/) -------------------------

  /** Keep native titles where this view has no desktop hint owner. */
  help(el: HTMLElement, label: string) {
    if (this.options.controlHints) el.dataset.help = label;
    else el.title = label;
  }

  /** The theme's root element (the template's one root). */
  rootElement(): Element | null {
    let n = this.block?.first ?? null;
    while (n && n.nodeType !== 1) n = n.nextSibling;
    return (n as Element | null);
  }
  /** Whether a node is in what this view drew (not the container's host, not the page). */
  // (Asked of events' targets in Margin's container and document: nodes.)
  owns(node: EventTarget | null) {
    const root = this.rootElement();
    return !!root && !!node && (node === root || root.contains(node as Node));
  }
  /** The behaviors an element of the theme has, and its scope: { attrs, scope } or null. */
  behaviorOf(el: Element) { return this.behaviorEls.get(el) ?? null; }
  /**
   * The nearest element from `node` up (to the container) with behavior
   * `name` (and `value`, if given): { el, value, scope }.
   */
  behaviorAt(node: EventTarget | null, name: string, value?: string) {
    for (let n = (node as any); n && n !== this.container && n !== this.doc; n = n.parentNode) {
      const b = this.behaviorEls.get(n);
      if (b && Object.hasOwn(b.attrs, name) && (value === undefined || b.attrs[name] === value)) return { el: (n as HTMLElement | SVGElement), value: b.attrs[name], scope: b.scope };
    }
    return null;
  }
  /** The nearest element from `node` up with an action: { el, name, arg }. */
  actionAt(node: EventTarget | null) {
    for (let n = (node as any); n && n !== this.container && n !== this.doc; n = n.parentNode) {
      const a = this.actions.get(n);
      if (a) return { el: (n as HTMLElement | SVGElement), name: a.name, arg: a.p ? lookup(a.scope, a.p) : (a.literal ?? undefined) };
    }
    return null;
  }
  /** An action element's action and argument now. */
  actionOf(el: Element) {
    const a = this.actions.get(el);
    return a ? { name: a.name, arg: a.p ? lookup(a.scope, a.p) : (a.literal ?? undefined) } : null;
  }
  /**
   * What a row is drawn from: the item of the innermost <m-for> around an
   * element with a behavior or an action (a tab row, a pin, a folder, a
   * space's chip), or null outside any list.
   * */
  subjectOf(el: Element) {
    const scope = this.behaviorEls.get(el)?.scope ?? this.actions.get(el)?.scope ?? this.scopes.get(el);
    return scope?.parent ? scope.value : null;
  }
  /** The sidebar's rows drawn now (tabs, pins, folders: their first elements), in order (ui/row-motion.ts). */
  rowElements(): Element[] {
    const out: Element[] = [];
    if (this.block) collectRows(this.block, out);
    return out;
  }
  /**
   * Every row of every list drawn now (each `<m-for>` item's own top-level elements, nested lists' too, in what's
   * shown): what's part of a row wherever its parts are drawn (ui/empty.ts).
   * */
  rowNodes(): Set<Element> {
    const out = new Set<Element>();
    if (this.block) collectListRows(this.block, out);
    return out;
  }
  /** The connected elements with behavior `name` (`value`), in document order. */
  marked(name: string, value?: string): (HTMLElement | SVGElement)[] {
    const root = this.rootElement();
    if (!root) return [];
    const sel = value === undefined ? `[${name}]` : `[${name}="${value}"]`;
    // (A theme's elements: HTML's and SVG's only, ui/sanitize.ts.)
    const all = [...(root.matches(sel) ? [root] : []), ...root.querySelectorAll(sel)] as (HTMLElement | SVGElement)[];
    return all.filter((el) => { const b = this.behaviorEls.get(el); return !!b && Object.hasOwn(b.attrs, name); });
  }
  /** The connected elements with action `name`, in document order. */
  actionElements(name: string, within?: Element) {
    const root = within ?? this.rootElement();
    if (!root) return [];
    return [...root.querySelectorAll('button, a')].filter((el) => this.actions.get(el)?.name === name);
  }
  /** The input bound to `name` (m-input), if one is drawn. */
  input(name: string): HTMLInputElement | null {
    const root = this.rootElement();
    // (Drawn twice: the one in sight. A look's own sidebar has a space editor too, behind the Library's Spaces.)
    const all = [...(root?.querySelectorAll<HTMLElement>(`input[m-input="${name}"]`) ?? [])];
    const el = all.length > 1 ? all.find((e) => e.getClientRects().length && e.ownerDocument.defaultView!.getComputedStyle(e).visibility !== 'hidden') ?? all[0] : all[0];
    return el && this.inputs.get(el) === name ? (el as HTMLInputElement) : null;
  }

  scheduleLayout() {
    if (this.frame) return;
    const win = this.doc.defaultView!; // (the view's document is shown: it has a window)
    this.frame = win.requestAnimationFrame(() => {
      this.frame = 0;
      this.reportLayout();
    });
  }

  /**
   * The page's place measured and reported now, not at the next frame (a
   * drag of the sidebar's width just ended: the host hears the last place
   * before it's told the drag is over, behaviors/resize.ts).
   */
  flushLayout() {
    if (this.frame) { this.doc.defaultView?.cancelAnimationFrame(this.frame); this.frame = 0; }
    this.reportLayout();
  }

  private reportLayout() {
    const layout = this.measure();
    if (layout && !sameLayout(layout, this.layout)) { this.layout = layout; this.options.onLayout?.(layout); }
  }

  /** The lists drawn only as far as they were seen (`seenOnly`), drawn as far as they are otherwise. */
  fillLists() {
    this.seenOnly = false;
    const lists = [...this.short];
    this.short.clear();
    for (const l of lists) if (l.scroller.isConnected) l.place();
  }

  // Only the toolbar and paint layers use these insets. In particular,
  // measure() still sees the requested page even during a slow redraw.
  presentResize(left: number, right: number) {
    const el = this.pageEl;
    if (!el) return;
    const inset = left || right ? `0px ${right}px 0px ${left}px` : '';
    if (el.style.getPropertyValue('--m-resize-inset') === inset) return;
    el.style.setProperty('--m-resize-inset', inset);
    el.style.setProperty('--m-resize-bar', inset ? `0px ${right}px auto ${left}px` : '');
    el.toggleAttribute('m-resize-clipped', !!inset);
  }

  /** Keep reporting the full tile. A positive trim clips its right edge, a negative one its left. */
  presentLibraryOffset(offset: number, trim = 0) {
    if (offset === this.libraryOffset && trim === this.libraryTrim) return;
    this.libraryOffset = offset;
    this.libraryTrim = trim;
    const root = this.rootElement() as HTMLElement | null;
    if (!root) return;
    if (offset) root.style.setProperty('--m-library-offset', offset + 'px');
    else root.style.removeProperty('--m-library-offset');
    root.toggleAttribute('m-library-clipped', !!trim);
    if (trim) root.style.setProperty('--m-library-clip', `0px ${Math.max(0, trim)}px 0px ${Math.max(0, -trim)}px`);
    else root.style.removeProperty('--m-library-clip');
  }

  /**
   * Where the page goes: `<m-page>`'s content box (inside its border and
   * padding) as insets from the container's edges, and its inner corner
   * radius. `outer` is its border box, for themes that draw over the page.
   */
  measure(): Layout | null {
    const el = this.pageEl;
    if (!el || !el.isConnected) return null;
    const win = this.doc.defaultView!; // (as above)
    const c = this.container.nodeType === 9
      ? { left: 0, top: 0, right: win.innerWidth, bottom: win.innerHeight, width: win.innerWidth, height: win.innerHeight }
      : (this.container as ShadowRoot).host.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const cs = win.getComputedStyle(el);
    const px = (v: string) => parseFloat(v) || 0;
    const bw = { left: px(cs.borderLeftWidth) + px(cs.paddingLeft), top: px(cs.borderTopWidth) + px(cs.paddingTop), right: px(cs.borderRightWidth) + px(cs.paddingRight), bottom: px(cs.borderBottomWidth) + px(cs.paddingBottom) };
    // An extra measure between display frames must never send the presented position back to the host.
    const offset = this.libraryOffset && px(cs.translate);
    const outer = { left: r.left - c.left - offset, top: r.top - c.top, right: c.right - r.right + offset, bottom: c.bottom - r.bottom };
    const round = (v: number) => Math.round(v * 100) / 100;
    const corner = (v: string) => px(String(v).split(' ')[0]);
    const radii = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map(corner);
    const border = Math.max(px(cs.borderTopWidth), px(cs.borderLeftWidth));
    // The toolbar owns the card's upper corners. The hosted content meets its straight bottom edge.
    const toolbar = el.querySelector(':scope > m-page-toolbar');
    const inner = radii.map((v, i) => toolbar && i < 2 ? 0 : round(Math.max(0, v - border)));
    // (A split's panes, Margin's own `<m-pane>`s in the page's place: each one's box, by its item, in order.)
    // (Every pane of the split's tree, its groups' too, in order: ui/behaviors/split.ts.)
    const paneEls = [...el.querySelectorAll('m-pane[m-pane-id]')];
    const split = paneEls.length >= 2 ? el.getAttribute('m-split-id') : null;
    return {
      insets: { left: round(outer.left + bw.left), top: round(outer.top + bw.top), right: round(outer.right + bw.right), bottom: round(outer.bottom + bw.bottom) },
      radius: inner[0],
      radii: inner,
      outer: { left: round(outer.left), top: round(outer.top), right: round(outer.right), bottom: round(outer.bottom), radius: round(radii[0]) },
      container: { width: round(c.width), height: round(c.height) },
      ...(split ? {
        split,
        panes: paneEls.map((p) => {
          const b = p.getBoundingClientRect();
          const rect = [round(b.left - c.left - offset), round(b.top - c.top), round(b.width), round(b.height)];
          return { id: p.getAttribute('m-pane-id') ?? '', rect };
        }),
      } : {}),
    };
  }

  /**
   * The page card's outer box (`<m-page>`'s border box) in the window's pixels, and its corners' radii (top left,
   * clockwise; a percentage of the box's width): what a space's background is cut out of (ui/background.ts). Not part
   * of the layout Margin.app is told. Null with no page drawn (none in the theme, or no box).
   */
  measurePageOuter(): { left: number, top: number, width: number, height: number, radii: number[] } | null {
    const el = this.pageEl;
    if (!el || !el.isConnected) return null;
    const r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return null;
    const cs = this.doc.defaultView!.getComputedStyle(el); // (as measure)
    const radius = (v: string) => {
      const first = String(v ?? '').trim().split(/\s+/)[0] ?? '';
      const n = parseFloat(first) || 0;
      return first.endsWith('%') ? (n / 100) * r.width : n;
    };
    return {
      left: r.left, top: r.top, width: r.width, height: r.height,
      radii: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map(radius),
    };
  }

  /**
   * A split's panes as drawn (each `<m-pane>`'s border box in the window's pixels, as `measurePageOuter`), their corners'
   * radii (top left, clockwise) and whether the pane's own bar is above it (`m-tools`): where the space's background
   * rounds its windows' holes (ui/background.ts `roundAtPanes`). Empty with no split shown.
   */
  measurePaneCorners(): { left: number, top: number, width: number, height: number, radii: number[], tools: boolean }[] {
    const el = this.pageEl;
    if (!el || !el.isConnected || !el.hasAttribute('m-split')) return [];
    const win = this.doc.defaultView!;
    const root = this.rootElement();
    // (What the theme's radii hang on: the theme root's attributes (its class, data-sidebar, its style's own values but
    // a slide's blend and the Library's offsets, frame by frame), the system's light or dark, the pane's own attributes.)
    const rootKey = root ? JSON.stringify([root.getAttributeNames().sort().map((n) => n + '=' + (n === 'style' ? styleKey(root.getAttribute(n)) : root.getAttribute(n))),
      !!win.matchMedia?.('(prefers-color-scheme: dark)').matches]) : '';
    return [...el.querySelectorAll('m-pane[m-pane-id]')].flatMap((p) => {
      const r = p.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) return [];
      const key = rootKey + JSON.stringify(p.getAttributeNames().filter((n) => n !== 'style' && n !== 'm-pane-id').sort().map((n) => n + '=' + p.getAttribute(n)));
      let corners = this.paneCorners.get(p);
      if (corners?.key !== key) {
        const cs = win.getComputedStyle(p);
        corners = { key, raw: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius] };
        this.paneCorners.set(p, corners);
      }
      const radius = (v: string) => {
        const first = String(v ?? '').trim().split(/\s+/)[0] ?? '';
        const n = parseFloat(first) || 0;
        return first.endsWith('%') ? (n / 100) * Math.min(r.width, r.height) : n;
      };
      return [{
        left: r.left, top: r.top, width: r.width, height: r.height,
        radii: corners.raw.map(radius),
        tools: p.hasAttribute('m-tools'),
      }];
    });
  }
  // Each pane's corner radii as its theme gives them (`measurePaneCorners`), read again only once what they hang on changes.
  private paneCorners = new WeakMap<Element, { key: string, raw: string[] }>();

  /**
   * Where the preview card's window goes (docs/PEEK-SPLIT.md §2): the theme's `<m-preview-page>` (in its `preview` part) as the
   * page's own box is measured, its content box in the container's coordinates, and its inner corner radius. Laid out,
   * not as drawn: the card's open (a scale) and close never move it (offsets ignore transforms). Null with no card drawn
   * (none in the theme, Quick Tab's field alone, the element hidden).
   */
  measurePeekPage(): { x: number, y: number, width: number, height: number, radius: number, above: number | null, top: boolean } | null {
    const root = this.rootElement();
    const el = root?.querySelector('m-preview-page') as HTMLElement | null;
    if (!el || !el.isConnected || typeof el.offsetWidth !== 'number') return null;
    const win = this.doc.defaultView!;
    const cs = win.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || el.offsetWidth <= 0 || el.offsetHeight <= 0) return null;
    let x = 0, y = 0;
    // (Each offset is from its offset parent's padding edge: that parent's border added.)
    for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) {
      x += n.offsetLeft;
      y += n.offsetTop;
      const p = n.offsetParent as HTMLElement | null;
      if (p) { x += p.clientLeft; y += p.clientTop; }
    }
    const c = this.container.nodeType === 9 ? { left: 0, top: 0 } : (this.container as ShadowRoot).host.getBoundingClientRect();
    const px = (v: string) => parseFloat(v) || 0;
    const left = px(cs.borderLeftWidth) + px(cs.paddingLeft), top = px(cs.borderTopWidth) + px(cs.paddingTop);
    const right = px(cs.borderRightWidth) + px(cs.paddingRight), bottom = px(cs.borderBottomWidth) + px(cs.paddingBottom);
    const round = (v: number) => Math.round(v * 100) / 100;
    // (The card rounds what it draws there, not the window behind it: its lower corners are the page's where it ends at them.)
    const card = el.closest('[m-preview-card]') as HTMLElement | null;
    // (What's Margin's right above it, opaque: the card's bar; with none, the page's toolbar and the frame where the card
    // reaches over them, never all of a title bar: what's drawn over that one makes the card's upper corners round.)
    let bar: number | null = null, clipped = 0;
    if (card && card !== el && el.offsetParent === card) {
      const over = this.pageEl ? this.measure()?.insets.top ?? 0 : 0, at = y - c.top;
      bar = el.offsetTop > 0.5 ? el.offsetTop : over > at ? Math.min(at, 24) : 0;
    }
    if (card && card !== el && el.offsetParent === card && el.offsetLeft <= 0.5
      && Math.abs(card.clientWidth - el.offsetLeft - el.offsetWidth) <= 1 && Math.abs(card.clientHeight - el.offsetTop - el.offsetHeight) <= 1) {
      const its = win.getComputedStyle(card);
      if (its.overflowX !== 'visible') clipped = px(String(its.borderBottomLeftRadius).split(' ')[0]) - Math.max(px(its.borderBottomWidth), px(its.borderLeftWidth));
    }
    return {
      x: round(x - c.left + left), y: round(y - c.top + top),
      width: round(Math.max(0, el.offsetWidth - left - right)), height: round(Math.max(0, el.offsetHeight - top - bottom)),
      radius: round(Math.max(0, clipped, px(String(cs.borderBottomLeftRadius).split(' ')[0]) - Math.max(px(cs.borderTopWidth), px(cs.borderLeftWidth)))),
      above: bar == null ? null : round(bar),
      top: bar != null && el.offsetTop <= 0.5,
    };
  }

  destroy() {
    for (const off of this.listeners) off();
    this.listeners = [];
    if (this.block) this.block.remove();
    this.block = null;
    const target = this.container;
    target.adoptedStyleSheets = target.adoptedStyleSheets.filter((s) => !this.sheets.includes(s));
  }
}

// A layout is new when the page's insets or radius changed, or the
// container's size did (the window resized: the page's box with it).
const sameLayout = (a: Layout, b: Layout | null) => b && (['left', 'top', 'right', 'bottom'] as const).every((k) => a.insets[k] === b.insets[k]) && a.radius === b.radius
  && a.radii.every((r, i) => r === b.radii[i]) && a.outer.radius === b.outer.radius
  && a.container.width === b.container.width && a.container.height === b.container.height
  && a.split === b.split && JSON.stringify(a.panes ?? null) === JSON.stringify(b.panes ?? null);

const bases: WeakMap<Document, CSSStyleSheet> = new WeakMap();
export function baseSheet(doc: Document) {
  let sheet = bases.get(doc);
  if (!sheet) {
    sheet = new doc.defaultView!.CSSStyleSheet(); // (a shown document's)
    sheet.replaceSync(BASE_CSS);
    bases.set(doc, sheet);
  }
  return sheet;
}
/** The base sheet as it is in one light or dark, whatever the page's own is (next-space.ts). */
export function baseSheetIn(doc: Document, scheme: Scheme) {
  const sheet = new doc.defaultView!.CSSStyleSheet();
  sheet.replaceSync(cssIn(BASE_CSS, scheme));
  return sheet;
}
