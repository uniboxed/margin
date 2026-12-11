// Imported first so the clock includes initialization of the other background modules.
// Wall time lines up with the app's log. Durations use the monotonic clock.
export const startup = { at: Date.now(), from: performance.now(), owner: 0, loaded: 0, synced: 0 };
