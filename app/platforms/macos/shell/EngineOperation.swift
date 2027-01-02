// The window engine's operations as the core asks them (margin-core session/engine_op.rs, the list; the arguments and
// answers of each are there), each carried out by HostedSession.swift `start`, which matches them all.

nonisolated enum EngineOperation: String, CaseIterable {
    case open, show, parkShown, close, setLayout, pageRectChanged, focus, focusPages, activateShown, releaseScreen, start, prepare
    case restore, rename, ownWindow, turn, leave, forget
}
