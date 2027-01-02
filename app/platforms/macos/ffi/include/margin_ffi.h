// margin-core's hosting core behind a C interface (app/platforms/macos/ffi/src/lib.rs, Rust): what Margin.app's Swift calls
// through `import MarginCore`. Every function takes null or bad input without harm; nothing here keeps global state.
#ifndef MARGIN_FFI_H
#define MARGIN_FFI_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

typedef struct MarginRect {
    double x;
    double y;
    double width;
    double height;
} MarginRect;

typedef struct MarginPlacement {
    MarginRect page;
    MarginRect area;
    MarginRect display;
} MarginPlacement;

typedef struct MarginHostCore MarginHostCore;

// A hosting core, freed with margin_host_free.
MarginHostCore *margin_host_new(void);
void margin_host_free(MarginHostCore *core);

// One request (UTF-8 JSON, host/api.rs `Request`) → its answer (UTF-8 JSON, *out_len bytes, not NUL-terminated),
// freed with margin_buffer_free. Null: a null core, request or out_len. One thread at a time per core.
uint8_t *margin_host_call(MarginHostCore *core, const uint8_t *request, size_t len, size_t *out_len);
void margin_buffer_free(uint8_t *ptr, size_t len);

// Whether a running app is the launch known (host/exits.rs): launch times in seconds, NaN not known.
bool margin_exits_same_launch(double then, double now);

// Margin's own window's page (core/page/, passthrough.rs PagePointer, ffi page.rs; docs/CORE-REFACTOR.md step 3 parts
// 11-12): one object per Margin window, the main thread's. Its pointer: the slot and catch region (placed from its own
// holes, margin_page_place_hole), the theme's window buttons, the positions its page wants, the cut panes, each pointer
// event's way; typed, nothing allocated. The views' rects are the page's own until its next placing. margin_pass_*:
// the same rules (CGRect's edges) over a slot the caller holds, no object, any thread (the pane click tap's).
typedef struct MarginPoint {
    double x;
    double y;
} MarginPoint;

typedef struct MarginInsets {
    double left;
    double top;
    double right;
    double bottom;
    double radius;
} MarginInsets;

typedef struct MarginSlotView {
    MarginRect rect;
    double radius;
    const MarginRect *hits;
    size_t hits_len;
    bool capture_all;
    bool has_holes; // several visible hosts: the pointer through these only
    const MarginRect *holes;
    size_t holes_len;
} MarginSlotView;

typedef struct MarginCatchView {
    bool all;
    bool has_hole;
    MarginRect hole;
    double radius;
    const MarginRect *hits;
    size_t hits_len;
    bool has_holes;
    const MarginRect *holes;
    size_t holes_len;
} MarginCatchView;

typedef struct MarginPointer {
    bool pass;       // the panel lets the pointer through (ignores the mouse)
    bool inside;     // over the content
    uint8_t push;    // 0 nothing, 1 the position (pointer), 2 it left (pointerLeft), at x, y in the content
    double x;
    double y;
} MarginPointer;

typedef struct MarginPage MarginPage;
MarginPage *margin_page_new(void);
void margin_page_free(MarginPage *page);
void margin_page_set_pointer_every(MarginPage *page, double every);
bool margin_page_slot(const MarginPage *page, MarginSlotView *out); // false: none
void margin_page_catch(const MarginPage *page, MarginCatchView *out);
void margin_page_set_buttons(MarginPage *page, const MarginRect *controls, bool full_screen); // controls in the content, NULL: none
void margin_page_pointer(MarginPage *page, MarginPoint at, MarginRect content, bool buttons_down, double now, MarginPointer *out);
void margin_page_pointer_look(MarginPage *page, MarginPoint at, MarginRect content, bool buttons_down, double now, MarginPointer *out); // with no event: `push` when it isn't where it was last told
bool margin_page_pointer_gone(MarginPage *page); // over it no more, wherever it is: whether the page is told
bool margin_page_pointer_follows(const MarginPage *page); // a sidebar is out over its page
bool margin_page_pointer_again(MarginPage *page, MarginPoint at, MarginRect content);
bool margin_page_gets(const MarginPage *page, MarginPoint at);
uint8_t margin_page_press_route(const MarginPage *page, MarginPoint at, bool on_hits, const MarginRect *page_rect, const MarginRect *card, bool here); // 0 none, 1 caught, 2 tap or host, 3 host
bool margin_page_press_outside(const MarginPage *page, MarginPoint at, bool in_content);
bool margin_page_ignoring(const MarginPage *page);
bool margin_pass_page_gets(MarginPoint at, const MarginSlotView *slot); // slot NULL: none
// A press on Margin's UI and the keyboard (core/page/press.rs, docs/SIDEBAR-PRESS.md): a field of Margin's wants the
// keys (the page's `focus`, kept as read); a press on Margin's UI leaves the keyboard where it is (an app shown, no field);
// a press's way: 0 outside the content, 1 through to what it hosts (or the window's buttons, windowed), 2 Margin's UI
// with the keyboard staying, 3 Margin's UI as before. controls NULL: none.
bool margin_page_field_keys(const MarginPage *page);
bool margin_page_keys_stay(const MarginPage *page);
uint8_t margin_press_way(MarginPoint at, MarginRect content, const MarginSlotView *slot, const MarginRect *controls, bool full_screen, bool keys_stay);
MarginRect margin_pass_slot(MarginRect frame, MarginInsets layout, const MarginRect *hits, size_t hits_len, MarginRect *hits_out);
void margin_pass_catch(MarginRect frame, const MarginSlotView *slot, MarginRect *hits_out, MarginRect *holes_out, MarginCatchView *out); // room for the slot's counts
bool margin_pass_catch_contains(const MarginCatchView *region, MarginPoint p, double width, double height);

// Margin's keys (shortcuts.rs, ffi keys.rs): combinations as the Mac's Carbon key code and modifier bits. The JSON
// answers are freed with margin_buffer_free; a press, a release and a repeat's tick are typed.
typedef struct {
    bool ok;
    uint16_t key_code;
    uint32_t modifiers;
} MarginKeyCombo;

typedef struct {
    uint8_t kind;  // 0 nothing, 1 one of Margin's keys, 2 the quit guard, 3 a hosted app's key
    uint8_t index; // into the constants' commands; the quit guard: 1 keeps the windows; into appKeys
    bool repeat;   // a held key's repeat
} MarginKeyHit;

typedef struct MarginKeys MarginKeys;
typedef bool (*MarginKeyRegister)(void *ctx, uint32_t id, uint16_t key_code, uint32_t modifiers);
typedef void (*MarginKeyUnregister)(void *ctx, uint32_t id);

MarginKeyCombo margin_keys_parse(const uint8_t *text, size_t len);
uint8_t *margin_keys_describe(uint16_t key_code, uint32_t modifiers, size_t *out_len);
uint8_t *margin_keys_bindings(const uint8_t *keys_json, size_t len, size_t *out_len);
uint8_t *margin_keys_settings_bindings(const uint8_t *settings_json, size_t len, size_t *out_len);
uint8_t *margin_keys_held(const uint8_t *bindings_json, size_t len, bool margin_in_front, bool browser, bool private_window, int32_t spaces, int32_t items, size_t *out_len);
uint8_t margin_keys_gate(int64_t front_pid, int64_t own_pid, bool front_hosted, bool window_open, bool on_current_space, bool asks, bool quitting);
// Whether Open in ⟨space⟩'s key (⌘O) is Margin's: a quick window of Margin's has the keys.
bool margin_keys_quick_gate(bool front_quick, bool quitting);
bool margin_keys_is_browser_app(const uint8_t *bundle, size_t len, const uint8_t *linked_json, size_t linked_len);
bool margin_keys_is_chromium(const uint8_t *bundle, size_t len);
uint8_t *margin_keys_constants(size_t *out_len);
MarginKeys *margin_keys_new(void *ctx, MarginKeyRegister reg, MarginKeyUnregister unreg);
void margin_keys_free(MarginKeys *keys);
uint8_t *margin_keys_rebind(MarginKeys *keys, const uint8_t *bindings_json, size_t len, size_t *out_len);
uint8_t *margin_keys_set_active(MarginKeys *keys, bool active, size_t *out_len);
uint8_t *margin_keys_set_quit_guard(MarginKeys *keys, bool active, size_t *out_len);
uint8_t *margin_keys_set_app_key_guard(MarginKeys *keys, bool active, bool private_window, size_t *out_len);
// The keyboard layout's letters for the guards' keys ({ "KeyW": key code, … }): { taken }.
uint8_t *margin_keys_set_letters(MarginKeys *keys, const uint8_t *letters_json, size_t len, size_t *out_len);
// Open in ⟨space⟩'s key in a quick window held or let go: { taken }.
uint8_t *margin_keys_set_quick_key_guard(MarginKeys *keys, bool active, size_t *out_len);
MarginKeyHit margin_keys_press(MarginKeys *keys, uint32_t id, double now, double delay, double interval);
void margin_keys_release(MarginKeys *keys, uint32_t id);
double margin_keys_next_tick(MarginKeys *keys);
MarginKeyHit margin_keys_tick(MarginKeys *keys, double now, uint32_t modifiers_down);
uint8_t *margin_keys_state(MarginKeys *keys, size_t *out_len);

// The lasting data (data/, ffi data.rs): the profiles' sets the copies kept before (read only: the import and the
// settings' seed) and the app's library, each one JSON call; the library's store writes on a thread of its own and
// calls `wake` there after each save (hop to the main thread).
typedef struct MarginData MarginData;
typedef struct MarginLibrary MarginLibrary;
typedef void (*MarginDataWake)(void *ctx);

MarginData *margin_data_new(const uint8_t *root, size_t len);
void margin_data_free(MarginData *data);
uint8_t *margin_data_file_name(const uint8_t *name, size_t len, size_t *out_len);
uint8_t *margin_data_call(MarginData *data, const uint8_t *request, size_t len, size_t *out_len);
// The library (margin-core's library object, ffi data.rs: its store and its rules, the person's sorter: libicucore's
// collation for JSC's default locale). Its callbacks, called during a call and free to call back in: `env` (an action's
// time in ms, answered, and its ids, each given through margin_library_env_id), `now` (its changes' time), `changed`
// (the collections an edit changed, a JSON array); each NULL: the wall clock, 4 random ids, no observer. `call`:
// values (a `collection`'s, or all), apply, written, rev; perform (its requests to the session made over it, its sink,
// inside the call), snapshot, actions, item, requests, imported (each with `log`); Margin's own settings and site
// icons (core session/app_settings.rs): settings.drawn, settings.tail, settings.perform, icons.merge, settings.seeded.
// `import`: the import once over the data object's sets (read first). `seed_settings`: Margin's own settings seeded
// once (`{ picked, ui, uiThemes, at }`: the picked profile's set read from the data object; not read: tried later). `rules`: library.js's `marginLibrary.call(name, argsJSON)` answered by the core (the
// library's sorter; NULL: the person's), for the tests: the shared vectors with the Mac's sorter.
typedef struct MarginLibraryEnvOut MarginLibraryEnvOut;
typedef double (*MarginLibraryEnv)(void *ctx, MarginLibraryEnvOut *out);
typedef double (*MarginLibraryNow)(void *ctx);
typedef void (*MarginLibraryChanged)(void *ctx, const uint8_t *collections, size_t len);
// Margin's own updates (core/updates/, ffi updates.rs): which version may come next, when to look, what's said. One
// object, the main thread's. `fixed`: 0 it can be updated, 1 built on this Mac, 2 not where it is. Null: no version.
typedef struct MarginUpdates MarginUpdates;
MarginUpdates *margin_updates_new(const uint8_t *version, size_t len, uint8_t fixed, const uint8_t *kept, size_t kept_len);
void margin_updates_free(MarginUpdates *updates);
uint8_t *margin_updates_happened(MarginUpdates *updates, const uint8_t *event, size_t len, double now, size_t *out_len);
typedef struct MarginReading MarginReading;
MarginReading *margin_reading_new(void);
void margin_reading_free(MarginReading *);
bool margin_reading_add(MarginReading *, const uint8_t *path, size_t path_len, const uint8_t *bytes, size_t len, double at);
uint8_t *margin_reading_plan(MarginReading *, const uint8_t *source, size_t len, bool html, size_t *out_len);
uint8_t *margin_bring(MarginLibrary *, MarginReading *, const uint8_t *request, size_t len, size_t *out_len);
MarginLibrary *margin_library_new(const uint8_t *root, size_t len, bool background, void *ctx, MarginDataWake wake, MarginLibraryEnv env, MarginLibraryNow now, MarginLibraryChanged changed);
void margin_library_free(MarginLibrary *library);
void margin_library_env_id(MarginLibraryEnvOut *out, const uint8_t *id, size_t len);
uint8_t *margin_library_call(MarginLibrary *library, const uint8_t *request, size_t len, size_t *out_len);
uint8_t *margin_library_import(MarginLibrary *library, MarginData *data, size_t *out_len);
uint8_t *margin_library_seed_settings(MarginLibrary *library, MarginData *data, const uint8_t *request, size_t len, size_t *out_len);
uint8_t *margin_library_rules(MarginLibrary *library, const uint8_t *name, size_t name_len, const uint8_t *args, size_t args_len, size_t *out_len);
// The theme of the space a Margin window shows (its own space's, else the first's), typed (a draw's): its length (over
// `cap`: ask again), -1: none (the profile's).
ptrdiff_t margin_library_space_theme(const MarginLibrary *library, int64_t window, uint8_t *buf, size_t cap);
// The theme `id` is drawn with (one made here: the built-in one it was made of; any other: itself), the same way.
ptrdiff_t margin_library_theme_base(const MarginLibrary *library, const uint8_t *id, size_t len, uint8_t *buf, size_t cap);
// The appearance of the space a Margin window shows (its background's, the space found as its theme is): 1 light,
// 2 dark, 0 none (the system's).
int32_t margin_library_space_appearance(const MarginLibrary *library, int64_t window);

// A browser's profiles (data/profiles.rs, ffi profiles.rs; the hosted file's shape): one object per browser over its
// browser.json in `root` (NULL: in memory), one JSON call (`now` passed in, the log lines in each answer), and the
// slots rule on its own. Answers freed with margin_buffer_free.
typedef struct MarginProfiles MarginProfiles;

MarginProfiles *margin_profiles_new(const uint8_t *browser, size_t browser_len, const uint8_t *root, size_t root_len);
void margin_profiles_free(MarginProfiles *profiles);
uint8_t *margin_profiles_call(MarginProfiles *profiles, const uint8_t *request, size_t len, size_t *out_len);
uint8_t *margin_profiles_resolve(const uint8_t *request, size_t len, size_t *out_len);

// The link (link_hub.rs, ffi link.rs): the copies' WebSockets, Chrome's and Edge's relays, Safari's way in. The Swift
// side owns the sockets, Safari's dispatch, the notification, the note's file and one timer, and carries out each
// answer's `do` list in order. Bytes in are typed; bytes out come through `write` during the call (which 0: a copy's
// TCP connection, 1: a relay's; copied before it returns). Answers (JSON) freed with margin_buffer_free. Each link's
// state is mirrored in the core.
typedef struct MarginLink MarginLink;
typedef void (*MarginLinkWrite)(void *ctx, uint8_t which, uint64_t conn, const uint8_t *bytes, size_t len);

MarginLink *margin_link_new(const uint8_t *config, size_t len, void *ctx, MarginLinkWrite write);
void margin_link_free(MarginLink *link);
uint8_t *margin_link_call(MarginLink *link, const uint8_t *request, size_t len, size_t *out_len);
uint8_t *margin_link_bytes(MarginLink *link, uint8_t which, uint64_t conn, const uint8_t *bytes, size_t len, double now, double wall, size_t *out_len);
// One stored key of a link's state (the core mirrors each link's snapshot and deltas: the bytes' answer says only what
// changed), its JSON's bytes as kept; NULL: no such link or key.
uint8_t *margin_link_state_value(MarginLink *link, uint64_t conn, const uint8_t *key, size_t len, size_t *out_len);
// Which of a connection's copy's windows Margin draws (session/route.rs `drawn`): `hosted` the session's, `windows`
// the copy's as listed; each change told the copy, what it was told kept per connection. NULL when nothing was sent,
// else the answer as `send`'s (its `do` list, `refused`).
uint8_t *margin_link_drawn(MarginLink *link, uint64_t conn, const uint8_t *epoch, size_t epoch_len, const int64_t *hosted, size_t hosted_len, const int64_t *windows, size_t windows_len, double now, double wall, size_t *out_len);
uint8_t *margin_link_protocol(const uint8_t *request, size_t len, size_t *out_len);

// Pictures as space backgrounds (data/backgrounds.rs, ffi backgrounds.rs; M2.9 step 7): one object over its folder.
// A picture the platform made (JPEG or PNG) kept by its bytes (`add`: { id, type, width, height, bytes } or
// { refused }); one JSON call for the rest (constants, path by id, ids); the cleanup as Margin opens by the library's rule
// (`prune_unused`: { removed }, { left } nothing removed, or { refused }). Freed with margin_buffer_free.
typedef struct MarginBackgrounds MarginBackgrounds;

MarginBackgrounds *margin_backgrounds_new(const uint8_t *root, size_t len);
void margin_backgrounds_free(MarginBackgrounds *store);
uint8_t *margin_backgrounds_add(MarginBackgrounds *store, const uint8_t *bytes, size_t len, size_t *out_len);
uint8_t *margin_backgrounds_call(MarginBackgrounds *store, const uint8_t *request, size_t len, size_t *out_len);
uint8_t *margin_backgrounds_prune_unused(MarginBackgrounds *store, const MarginLibrary *library, size_t *out_len);
// A long side brought within `max`, never larger (the core's `backgrounds::fitted`): pure, any thread.
void margin_backgrounds_fitted(uint32_t width, uint32_t height, uint32_t max, uint32_t *out_width, uint32_t *out_height);

// The themes a person imported, the built-ins' packages, what the picker chose (data/themes.rs, ffi themes.rs). The
// store: one object over its folder, one JSON call (list, has, save, remove), the package a window draws typed (its
// UTF-8 JSON's bytes, NULL: none). The built-ins: one object over the app's folder (NULL: none), the package typed.
// No object: the id rule, the limits, the picker's choice read within its caps. Freed with margin_buffer_free.
typedef struct MarginThemes MarginThemes;
typedef struct MarginBuiltinThemes MarginBuiltinThemes;

MarginThemes *margin_themes_new(const uint8_t *root, size_t len);
void margin_themes_free(MarginThemes *themes);
uint8_t *margin_themes_call(MarginThemes *themes, const uint8_t *request, size_t len, size_t *out_len);
uint8_t *margin_themes_message(MarginThemes *themes, const uint8_t *id, size_t len, size_t *out_len);
MarginBuiltinThemes *margin_builtin_themes_new(const uint8_t *root, size_t len);
void margin_builtin_themes_free(MarginBuiltinThemes *builtins);
uint8_t *margin_builtin_themes_message(MarginBuiltinThemes *builtins, const uint8_t *chosen, size_t len, size_t *out_len);
uint8_t *margin_themes_protocol(const uint8_t *request, size_t len, size_t *out_len);

// The theme store's client (data/theme_store.rs, ffi theme_store.rs): one object for the run (where the store is, the
// install's key under `root`, the last index that checked out), one JSON call making the requests the shell sends and
// reading their answers; the proof of work with no object (off the main thread). `over`: NULL, or `{ base, key }` (a
// test's local store). Freed with margin_buffer_free.
typedef struct MarginThemeStore MarginThemeStore;

MarginThemeStore *margin_theme_store_new(const uint8_t *root, size_t root_len, const uint8_t *over, size_t over_len);
void margin_theme_store_free(MarginThemeStore *client);
uint8_t *margin_theme_store_call(MarginThemeStore *client, const uint8_t *request, size_t len, size_t *out_len);
uint8_t *margin_theme_store_solve(const uint8_t *request, size_t len, size_t *out_len);

// The Brief's AI (brief/ai/, ffi brief_ai.rs): one object for the run (the AI settings' store under `root`, the app's
// data folder), one JSON call making each call the shell sends (HTTP with the key from the Keychain, a CLI run, the
// on-device model) and reading what came back. A key never crosses. Freed with margin_buffer_free.
typedef struct MarginBriefAi MarginBriefAi;

MarginBriefAi *margin_brief_ai_new(const uint8_t *root, size_t root_len);
void margin_brief_ai_free(MarginBriefAi *client);
uint8_t *margin_brief_ai_call(MarginBriefAi *client, const uint8_t *request, size_t len, size_t *out_len);

// Ask Margin (margin-core's chat/, ffi chat.rs): one object for the run (`about`: `{ root, now, home, user, version,
// versions, folders? }`), one JSON call. `take` hands it what happened (`events`) with what the machine can't know (the
// window, its open rows, the time, the theme worn) and answers `{ out }`: what to start, send, carry out and show, in
// that order (chat/turn.rs lists both). `library` (from margin_library_new) is only read. A key never crosses. Freed
// with margin_buffer_free.
typedef struct MarginChat MarginChat;

MarginChat *margin_chat_new(const uint8_t *about, size_t len);
void margin_chat_free(MarginChat *chat);
uint8_t *margin_chat_call(MarginChat *chat, const MarginLibrary *library, const uint8_t *request, size_t len,
                          size_t *out_len);

// The session (session/, ffi session.rs: HostedSession's flows as async steps): one object per app over the library
// object (the library's requests' sink from `new` on, or from `take_requests`, of several over one library: they reach
// it inside a perform; a perform Swift makes itself is followed by the `edited` input, which answers what they left),
// with the Swift side's ports, called during a call and free to call back in: `now` (the monotonic clock) and
// `port` (JSON in, JSON out allocated with malloc or NULL, freed by the session with free). `input`, `answer` (a
// command's, by its id) and `tick` (the commands handed out are started, the deadlines up to `due` over) each answer
// `{ start?, deadline, log?, reply?, error? }`: start each command at once, in order, then call `tick`. Answers freed
// with margin_buffer_free. `rev`: a field's revision (session/state.rs `Field`: 0 shown, 1 open, 2 safariWindows,
// 3 done, 4 requested ... 17 made, 18 cards … 23 revealHeld, 24 elsewhere, 25 resume, 26 resuming, 27 start). Typed, nothing allocated: `link_wanted` (a show waiting on a profile's link still
// wanted: the Safari waker's look) and `open_wanted` (a new app's open for an item in a Margin window still wanted:
// the engine's); `prepare_wanted` (the waker's look for the launch's preparation) and `start_screen` (the start
// screen up: read per key press); `ready`: tasks ready to run (a field's edit woke one). `settle`: hosting settled (HostedSession `settleHosting`), answered as `input`.
// The typed ports (`call`, by their number: ffi session.rs `PortKind`, SessionCore.swift's) answer a number
// (INT64_MIN: none) and give their texts and lists back through margin_port_out_text / _int during the call. Given a
// MarginSessionStatus, `input`, `answer` and `tick` write their readiness and deadline (NaN: none) there and answer
// JSON only when there's more (else NULL). The facade's fields typed: `rows` (each to a sink, its texts valid during
// the call) and `edit_row`.
typedef struct MarginSession MarginSession;
// Like margin_chat_call, with the window's rows and library read straight from its session.
uint8_t *margin_chat_window(MarginChat *chat, const MarginSession *session, const uint8_t *request, size_t len, size_t *out_len);
typedef struct MarginPortOut MarginPortOut;
typedef struct MarginBytes { const uint8_t *ptr; size_t len; } MarginBytes;
typedef struct MarginPortArgs { int64_t window; bool has_window; bool flag; MarginBytes a; MarginBytes b; MarginBytes c; } MarginPortArgs;
typedef struct MarginSessionStatus { bool ready; double deadline; } MarginSessionStatus;
typedef struct MarginRow { int64_t i0; double f; bool b0; bool b1; MarginBytes s0; MarginBytes s1; MarginBytes s2; } MarginRow;
typedef double (*MarginSessionNow)(void *ctx);
typedef uint8_t *(*MarginSessionPort)(void *ctx, const uint8_t *ask, size_t len, size_t *out_len);
typedef int64_t (*MarginSessionCall)(void *ctx, uint32_t kind, const MarginPortArgs *args, MarginPortOut *out);
typedef void (*MarginRowSink)(void *ctx, const MarginRow *row);

MarginSession *margin_session_new(MarginLibrary *library, const uint8_t *options, size_t len, void *ctx, MarginSessionNow now, MarginSessionPort port, MarginSessionCall call);
void margin_session_free(MarginSession *session);
void margin_session_take_requests(MarginSession *session);
void margin_port_out_text(MarginPortOut *out, const uint8_t *ptr, size_t len);
void margin_port_out_int(MarginPortOut *out, int64_t n);
void margin_port_out_float(MarginPortOut *out, double n);
// Layouts and the page area moving (step 3 commit 6): `drag` (the Margin window whose sidebar's edge is dragged, -1
// none, and whether the one shown follows it). The hot path, `page_rect`: each change of a Margin window's page area
// (every frame of a drag), its page read in the core (NULL: through the ports), where it draws the preview card's page
// (NULL: none): 0 nothing, 1 a drag's frame followed (through `follow`, set with `set_follow`: the page area
// and the other visible hosts' rects, their ids the session's for the call's length), 2 a placing queued (tick in the
// next turn). Nothing allocated, no JSON. Field 18: layouts (read as JSON, `state`).
typedef struct MarginHostRect {
    const uint8_t *host;
    size_t len;
    MarginRect rect;
} MarginHostRect;
typedef void (*MarginSessionFollow)(void *ctx, const MarginPlacement *placement, const MarginHostRect *rects, size_t n);
void margin_session_set_follow(const MarginSession *session, MarginSessionFollow follow);
uint8_t margin_session_page_rect(const MarginSession *session, int64_t window, const MarginPage *page, MarginRect content, const MarginRect *display, const MarginRect *card);
void margin_session_drag(const MarginSession *session, int64_t *window, bool *following);
uint8_t *margin_session_input(const MarginSession *session, const uint8_t *input, size_t len, MarginSessionStatus *status, size_t *out_len);
uint8_t *margin_session_answer(const MarginSession *session, uint64_t id, const uint8_t *reply, size_t len, MarginSessionStatus *status, size_t *out_len);
uint8_t *margin_session_tick(const MarginSession *session, double due, MarginSessionStatus *status, size_t *out_len);
void margin_session_rows(const MarginSession *session, uint32_t field, void *ctx, MarginRowSink sink);
bool margin_session_edit_row(const MarginSession *session, uint32_t field, bool del, const MarginRow *row, uint64_t *rev);
uint8_t *margin_session_done(const MarginSession *session, size_t *out_len);
bool margin_session_idle(const MarginSession *session);
uint64_t margin_session_rev(const MarginSession *session, uint32_t field);
bool margin_session_link_wanted(const MarginSession *session, const uint8_t *profile, size_t len);
// Whether a profile's copy will link again by itself (a window Margin made of it still hosted): the waker's look.
bool margin_session_relink_expected(const MarginSession *session, const uint8_t *profile, size_t len);
bool margin_session_open_wanted(const MarginSession *session, int64_t window, const uint8_t *item, size_t len);
// Whether an item is a pin's or a favourite's tab (the card's auto-preview, told with each hostShow): typed, no JSON
// (Swift's applyLayout asks it for each web pane).
bool margin_session_pinned(const MarginSession *session, const uint8_t *item, size_t len);
// A private Margin window, and whether a window's page may ask `name` (true for every normal one): typed, no JSON.
bool margin_session_private_window(const MarginSession *session, int64_t window);
bool margin_session_may(const MarginSession *session, int64_t window, const uint8_t *name, size_t len);
// A page's click for a preview (the copy's `peekOpen`), typed: its id and address (null: none), its time (0: none).
uint8_t *margin_session_peek_open(const MarginSession *session, MarginBytes profile, int64_t window, bool has_window,
                                  MarginBytes id, MarginBytes url, double not_after, MarginSessionStatus *status,
                                  size_t *out_len);
// Step 3's commit 9 (the loading bar, the copies' messages, the UI's numbers and rows), typed; the ones that answer
// as `input` does take a status. `copy_message`: a copy's push as its JSON's bytes, routed by the core (the loading
// bar's, the preview card's, the UI's, a hosted item's sound). `number` gives an item its UI number if it has none; `open_row` INT64_MIN: none; `item_of_tab` its length (-1: none; over `cap`: ask again).
// `state`: what a Margin window draws, one call a draw (the library's kept snapshot with the session's open items as
// tabs, `tail`, the profile's `"settings":…,"favicons":…`, before the last brace; `null` with no library), its own item in front (`window` 0: the hosting one's).
uint8_t *margin_session_loading(const MarginSession *session, const uint8_t *host, size_t len, MarginSessionStatus *status, size_t *out_len);
uint8_t *margin_session_refresh_loading(const MarginSession *session, MarginSessionStatus *status, size_t *out_len);
uint8_t *margin_session_copy_message(const MarginSession *session, MarginBytes browser, MarginBytes profile, bool has_window, int64_t window, const uint8_t *msg, size_t len, MarginSessionStatus *status, size_t *out_len);
int64_t margin_session_number(const MarginSession *session, const uint8_t *item, size_t len);
int64_t margin_session_open_row(const MarginSession *session, const uint8_t *item, size_t len);
ptrdiff_t margin_session_item_of_tab(const MarginSession *session, int64_t n, uint8_t *buf, size_t cap);
uint8_t *margin_session_state(const MarginSession *session, int64_t window, const uint8_t *tail, size_t tail_len, size_t *out_len);
size_t margin_session_drawn_windows(const MarginSession *session, MarginBytes browser, MarginBytes profile, int64_t *out, size_t cap);
bool margin_session_prepare_wanted(const MarginSession *session);
bool margin_session_start_screen(const MarginSession *session);
bool margin_session_ready(const MarginSession *session);
uint8_t *margin_session_settle(const MarginSession *session, MarginSessionStatus *status, size_t *out_len);

// The session's pure rules (margin-core's session: ffi session_rules.rs), no object: the rare ones by one JSON call
// (`{ rule, … }`: constants, resolve, loaderApp, lastItem, searchUrl, pushEmpty), the card's
// rect and a web address typed (a web address: 0 no, 1 yes, 2 yes if the OS's IDNA makes a valid name of its host,
// those bytes), a push for the page (the UI's numbers asked through `tab`, negative: none), the page's layout report
// (typed, its texts in the caller's buffer). Answers freed with margin_buffer_free.
typedef int64_t (*MarginPushTab)(void *ctx, const uint8_t *entry, size_t len);
typedef struct MarginText {
    size_t at; // its bytes in the caller's buffer
    size_t len;
} MarginText;
typedef struct MarginPageLayout {
    double left, top, right, bottom, radius;
    double radii[4];
    double width, height;
    bool outside, hosted;
    MarginText mode;
    uint8_t fill_count; // 0 or 4
    MarginText fills[4];
    bool has_split;
    MarginText split;
    uint8_t pane_count; // 0, or 2 to 16 (margin-core's protocol.rs MAX_PANES)
    MarginText pane_items[16];
    MarginRect pane_rects[16];
} MarginPageLayout;

uint8_t *margin_session_rule(const uint8_t *request, size_t len, size_t *out_len);
MarginRect margin_card_default_rect(MarginRect page);
uint8_t margin_web_address(const uint8_t *s, size_t len, size_t *host_at, size_t *host_len);
uint8_t *margin_push_page(const uint8_t *msg, size_t len, void *ctx, MarginPushTab tab, size_t *out_len);
// The layout report read: the bytes its texts take (more than cap: nothing written), -1: not one.
ptrdiff_t margin_page_layout_read(const uint8_t *geometry, size_t len, MarginPageLayout *out, uint8_t *text, size_t cap);

// The page (core/page/): its page card's state (0 empty, 1 loading, 2 shown, 3 elsewhere, 4 minimized, 5 outside)
// and the loader's grace (a deadline: the caller's timer calls margin_page_grace_over then), the holes and the
// ground, in front of what it hosts, the page area from its layout report, the placements. The window server's reads
// are the caller's, made where it made them and handed in first; the outs carried out by the caller in their order.
// Typed; nothing allocated but a layout report's parse (its one JSON). Texts: has false is none; a text's length
// back (more than cap: not written).
typedef struct MarginRgba {
    double r, g, b, a; // sRGB, 0…1
} MarginRgba;
typedef struct MarginGroundHole {
    MarginRect rect; // in the content
    double radii[4]; // top-left, top-right, bottom-right, bottom-left
    bool has_radii;  // false: square
} MarginGroundHole;
typedef struct MarginShown {
    int64_t window;
    MarginRect rect;
    int64_t z;
    uint8_t role; // 0 main, 1 a pane, 2 the card
    bool focused;
} MarginShown;
typedef struct MarginFrame {
    int64_t window;
    MarginRect rect;
} MarginFrame;
typedef struct MarginPaneHole {
    MarginRect rect;
    int64_t window;
    bool card;
} MarginPaneHole;
typedef struct MarginHolePlaced {
    bool slot, region; // changed: the pointer looked at again, the catch fill drawn again
    uint8_t ground;    // 0 no hole (the panel's background the fill), 1 around hole, 2 around holes
    bool has_fill;     // false: the window's own background
    MarginRgba fill;
    MarginGroundHole hole;
    const MarginGroundHole *holes; // the page's own, until its next placing
    size_t holes_len;
} MarginHolePlaced;
typedef struct MarginSettled {
    bool grace, hole_again; // the grace began (until deadline), its hole placed again meanwhile
    double deadline;
    bool changed, shown;    // else applied: its page told, shown
} MarginSettled;
typedef struct MarginPageRead {
    uint8_t state;
    bool hosting;
    bool has_hosted;
    int64_t hosted;
    bool has_frame;
    MarginRect frame; // the hosted window's bounds as read
    bool has_hole;
    MarginRect hole;
    size_t holes, visible;
    bool following, starting, has_loading, has_showing;
    bool has_ground;
    MarginRgba ground;
    uint8_t mechanism; // 0 its level, 1 its order
    bool has_yielding;
    int64_t yielding;
    bool has_covering;
    int64_t covering;
    bool has_grace;
    double grace_until;
} MarginPageRead;
typedef struct MarginKeepFront {
    uint8_t level; // 0 none, 1 normal, 2 raised; then ordered above, then below (in this order)
    bool has_above;
    int64_t above;
    bool has_below;
    int64_t below;
} MarginKeepFront;
typedef struct MarginPagePanes {
    MarginText split; // texts in the caller's buffer
    uint8_t count;
    MarginText items[16]; // margin-core's protocol.rs MAX_PANES
    MarginRect rects[16];
} MarginPagePanes;
void margin_page_configure(MarginPage *page, double grace, double switch_grace, const uint8_t *label, size_t len, bool order, int64_t raised, int64_t normal); // graces in seconds, negative: the core's own
uint8_t margin_page_set_layout(MarginPage *page, const uint8_t *bytes, size_t len); // bits: 1 taken, 2 a split's panes changed
ptrdiff_t margin_page_layout_get(const MarginPage *page, MarginPageLayout *out, uint8_t *text, size_t cap); // -1: none
void margin_page_set_hits(MarginPage *page, const MarginRect *hits, size_t len, bool capture_all);
void margin_page_set_full_screen(MarginPage *page, bool on);
uint8_t margin_page_update(MarginPage *page, MarginRect content, const MarginRect *display, MarginRect *out, double *radius); // 0 as it is, 1 none, 2 out
bool margin_page_hosted_placement(const MarginPage *page, MarginRect content, const MarginRect *display, MarginPlacement *out);
bool margin_page_idle_placement(const MarginPage *page, MarginRect content, MarginPlacement *out);
ptrdiff_t margin_page_panes(const MarginPage *page, MarginRect content, MarginPagePanes *out, uint8_t *text, size_t cap); // -1: none
void margin_page_set_hosts_windowed(MarginPage *page, bool on);
uint8_t margin_page_set_hosting(MarginPage *page, bool on); // 0 no change; bits 1 changed, 2 several were visible
uint8_t margin_page_slides_change(MarginPage *page); // pageSlides: 0 no change, 1 now no, 2 now yes
bool margin_page_set_loading(MarginPage *page, const uint8_t *label, size_t label_len, bool has_label, const uint8_t *app, size_t app_len, bool has_app);
bool margin_page_set_showing(MarginPage *page, const uint8_t *label, size_t label_len, bool has_label, const uint8_t *app, size_t app_len, bool has_app, uint8_t pace); // pace: 0 usual, 1 a quick switch, 2 slow
bool margin_page_set_elsewhere(MarginPage *page, const uint8_t *label, size_t label_len, bool has_label, const uint8_t *app, size_t app_len, bool has_app);
bool margin_page_set_minimized(MarginPage *page, const uint8_t *label, size_t label_len, bool has_label, const uint8_t *app, size_t app_len, bool has_app, bool restorable);
bool margin_page_set_outside(MarginPage *page, const uint8_t *label, size_t label_len, bool has_label, const uint8_t *app, size_t app_len, bool has_app, const uint8_t *why, size_t why_len, bool has_why);
bool margin_page_set_failed(MarginPage *page, const uint8_t *label, size_t label_len, bool has_label, const uint8_t *app, size_t app_len, bool has_app, const uint8_t *why, size_t why_len, bool has_why);
bool margin_page_set_stuck(MarginPage *page, const uint8_t *why, size_t len, bool has);
bool margin_page_set_copy_slow(MarginPage *page, bool on); // the browser's copy slow for the item shown, or no longer
uint8_t margin_page_set_hosted(MarginPage *page, bool has, int64_t number); // 0 the same none, 1 the same window, 2 another
bool margin_page_hosted_closed(MarginPage *page, int64_t number); // its row's close took it out of sight: no hole of it; true: place the holes again
bool margin_page_set_panes_cover(MarginPage *page, const uint8_t *json, size_t len); // a split's panes covered by their own loaders ([{ item, label, app, hold }]; []: over); true: changed
uint8_t *margin_page_panes_cover_message(const MarginPage *page, size_t *out_len); // {"type":"panesCover","panes":[…]}: the panes still loading; freed with margin_buffer_free
void margin_page_set_hosted_frame(MarginPage *page, const MarginRect *frame); // NULL: unread
void margin_page_set_hosted_corners(MarginPage *page, const double *corners); // four: top-left, top-right, bottom-right, bottom-left; NULL: unread (square)
bool margin_page_backdrop_ground(const MarginPage *page); // the one hole short of the page area: the backdrop in the ground colour
uint8_t *margin_page_ground_holes_message(const MarginPage *page, size_t *out_len); // {"type":"groundHoles","holes":[{rect, radii}…]}: the holes the last placing cut; freed with margin_buffer_free
bool margin_page_set_visible(MarginPage *page, const MarginShown *list, size_t len); // true: more than their rects changed
void margin_page_set_frames(MarginPage *page, const MarginFrame *list, size_t len);
bool margin_page_set_following(MarginPage *page, bool on);
void margin_page_set_follow_frame(MarginPage *page, const MarginRect *frame); // its window's bounds read in the follow; NULL: unread (the page area)
void margin_page_settle(MarginPage *page, double now, MarginSettled *out);
void margin_page_grace_over(MarginPage *page, MarginSettled *out);
void margin_page_place_hole(MarginPage *page, MarginRect content, MarginHolePlaced *out);
void margin_page_read(const MarginPage *page, MarginPageRead *out);
ptrdiff_t margin_page_text(const MarginPage *page, uint8_t which, uint8_t *buf, size_t cap); // 0 loader, 1 loader's app, 2 slow step, 3 show, 4 stuck; -1: none
// What the page said (core/page/said.rs): an op and its body's JSON (a layout's: its report) → its route (`kind`: 0
// nothing, 1 ready, 2 layout (flag taken, flag2 panes changed), 3 the card's rect (has_rect, rect; a: its corners' radius, b: what's Margin's right above it, hundredths of a point, -1: not said), 4 hits (flag all;
// `rects` of them), 5 chrome (has_rect: controls; drags as rects), 6 focus (flag; flag2: one wanted the keys before), 7 counts (a, b; flag: a toolbar to show or hide, flag2: it's shown), 8 the pointer's
// wants, 9 full screen, 10 resizing (flag on, flag2 divider), 11 haptic (flag: a level's change), 12 unused (was a cut pane's slide), 13 ask (text
// `{ name, arg }`), 14 log (flag warn; text), 15 drawn (a: the last layout push it drew)); `text` freed with margin_buffer_free. `said_rects`: the rects it read.
// Whether the app has a feature, by its name (page/features.rs): what its page is told in the hello, asked by the Swift.
bool margin_has_feature(const uint8_t *name, size_t len);
// What Margin knows about itself (dist/app/facts.json, chat/facts.rs), handed over once at the start; any thread. False:
// it couldn't be read, and nothing changed.
bool margin_facts_set(const uint8_t *file, size_t len);
// The hello: its JSON text (freed with margin_buffer_free).
typedef struct MarginSaid { uint8_t kind; bool flag; bool flag2; bool has_rect; int64_t a; int64_t b; MarginRect rect; size_t rects; uint8_t *text; size_t text_len; } MarginSaid;
typedef struct MarginHelloFacts {
    int64_t window_id; double page_minimum;
    MarginBytes browser; MarginBytes mode; MarginBytes state; MarginBytes windows; MarginBytes themes; MarginBytes apps;
    MarginBytes margin_page; MarginBytes pane_min; MarginBytes app_min; MarginBytes pane_loading;
    MarginBytes picture; MarginBytes hosted_frame; MarginBytes hosted_frames; MarginBytes theme; MarginBytes pane_unopened;
    bool outside_activates; bool pane_tiles; bool covers_title; bool window_look;
} MarginHelloFacts;
uint8_t margin_page_said(MarginPage *page, const uint8_t *op, size_t op_len, const uint8_t *body, size_t body_len, MarginRect content, MarginSaid *out);
size_t margin_page_said_rects(const MarginPage *page, MarginRect *out, size_t cap);
uint8_t *margin_page_hello(const MarginPage *page, const MarginHelloFacts *facts, size_t *out_len);
uint8_t *margin_page_state_message(const MarginPage *page, size_t *out_len); // freed with margin_buffer_free
// A layout push numbered (`{"seq":n,...}`, page/drawn.rs), freed with margin_buffer_free; null: sent as it is. The last
// number given, and whether its page said it drew up to a number.
uint8_t *margin_page_tag_push(MarginPage *page, const uint8_t *json, size_t len, size_t *out_len);
uint64_t margin_page_drawn_tag(MarginPage *page); // a number taken for a push written with it by the caller
uint64_t margin_page_drawn_mark(const MarginPage *page);
bool margin_page_drawn_through(const MarginPage *page, uint64_t mark);
uint8_t *margin_page_margin_page_message(const uint8_t *page, size_t len, size_t *out_len); // page null: the launcher
uint8_t *margin_page_windows_list(int64_t window, bool full_screen, bool focused, size_t *out_len); // freed with margin_buffer_free
uint8_t *margin_page_push_message(uint8_t kind, bool on, double x, double y, size_t *out_len); // 0 pageHosted, 1 pageSlides, 2 pointer (on: a button held), 3 pointerLeft (x NaN: gone), 4 hoverAt (x NaN: none), 5 pressOutside
uint8_t *margin_page_hosted_frames_text(const MarginPage *page, uint8_t which, MarginRect content, size_t *out_len); // 0 hostedFrame's rect, 1 hostedFrames' list
size_t margin_page_holes(const MarginPage *page, MarginRect *out, size_t cap);
size_t margin_page_pane_holes(const MarginPage *page, MarginPaneHole *out, size_t cap);
bool margin_page_frame(const MarginPage *page, int64_t window, MarginRect *out);
bool margin_page_set_yielding(MarginPage *page, bool has, int64_t number);
bool margin_page_set_covering(MarginPage *page, bool has, int64_t number);
void margin_page_keep_front(MarginPage *page, int64_t level, MarginKeepFront *out);
bool margin_page_rect(MarginInsets insets, double width, double height, MarginRect content, MarginRect *out);
bool margin_page_measured_at(double width, double height, MarginRect content);
bool margin_page_fill_color(const uint8_t *css, size_t len, MarginRgba *out);
bool margin_page_fill_common(const MarginRgba *list, size_t len, MarginRgba *out);
size_t margin_page_subtract(MarginRect r, MarginRect cut, MarginRect *out); // room for 4
typedef struct MarginPiece {
    MarginRect rect;
    size_t from; // the hole it's of
    bool whole;
} MarginPiece;
size_t margin_page_ground_holes(const MarginRect *list, size_t len, MarginPiece *out, size_t cap); // more than cap: none written

#endif
