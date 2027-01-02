/** What gets the focus back as one of Margin's own surfaces closes (the command bar, a menu): what the keyboard
 *  had put it on, or a field. A button only pressed got it back with a ring round it, and so did the one macOS picks by
 *  itself as a window first has the keys: its close button, after ⌘T and Escape (2026-12-28). */
export const focusToReturn = (el: Element | null | undefined) => (el?.matches(':focus-visible') ? el as HTMLElement : null);
