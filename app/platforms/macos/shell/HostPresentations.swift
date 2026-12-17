// Optional observer of the existing native app path. The host remains the
// only writer. No observers, AX reads, timers or work on the live resize path.
import Foundation
import MarginCore

// Windows share one core. A window may be released off the main actor, so
// serialize its cleanup with synchronous calls. Never hold a lock over an await.
nonisolated final class HostPresentations: @unchecked Sendable {
    static let shared = HostPresentations()
    private let core = margin_presentations_new()
    private let lock = NSLock()

    deinit { margin_presentations_free(core) }

    final class Window {
        let owner: HostPresentations
        let lifetime: UInt64

        init(_ owner: HostPresentations = .shared) {
            self.owner = owner
            lifetime = owner.lock.withLock { margin_presentations_open(owner.core) }
        }

        deinit {
            owner.lock.withLock { margin_presentations_close(owner.core, lifetime) }
        }

        func claim(_ guest: MarginGuest, pane: UInt32) -> Resident? {
            let at = MarginDestination(lifetime: lifetime, pane: pane)
            let generation = owner.lock.withLock { margin_presentations_claim(owner.core, at, guest) }
            guard generation != 0 else { return nil }
            return Resident(owner: owner, destination: at, guest: guest, generation: generation)
        }

        func reserve(_ guest: MarginGuest, pane: UInt32) -> Request? {
            let at = MarginDestination(lifetime: lifetime, pane: pane)
            let ticket = owner.lock.withLock { margin_presentations_reserve(owner.core, at, guest) }
            guard ticket.request != 0 else { return nil }
            return Request(owner: owner, destination: at, ticket: ticket)
        }
    }

    // Keep the token with the hosted document across selections. Release only
    // after a verified return. Closing the window invalidates outstanding tokens.
    struct Resident {
        fileprivate let owner: HostPresentations
        fileprivate let destination: MarginDestination
        fileprivate let guest: MarginGuest
        fileprivate let generation: UInt64

        @discardableResult func release() -> Bool {
            owner.lock.withLock { margin_presentations_release(owner.core, destination, guest, generation) }
        }
    }

    // A request deliberately doesn't keep its window alive.
    struct Request {
        let owner: HostPresentations
        let destination: MarginDestination
        private(set) var ticket: MarginTicket

        mutating func resize() -> Bool {
            let next = owner.lock.withLock { margin_presentations_resize(owner.core, destination, ticket) }
            guard next.request != 0 else { return false }
            ticket = next
            return true
        }

        // Different coordinators can issue identical numbers. Compare the
        // coordinator and destination before forwarding a generation.
        private func sharesPane(with resident: Resident) -> Bool {
            owner === resident.owner && destination.lifetime == resident.destination.lifetime &&
                destination.pane == resident.destination.pane
        }

        mutating func resizeShown(_ resident: Resident) -> Bool {
            guard sharesPane(with: resident) else { return false }
            let next = owner.lock.withLock {
                margin_presentations_resize_shown(owner.core, destination, ticket, resident.guest, resident.generation)
            }
            guard next.request != 0 else { return false }
            ticket = next
            return true
        }

        func canDetach(_ resident: Resident) -> Bool {
            guard sharesPane(with: resident) else { return false }
            return owner.lock.withLock {
                margin_presentations_can_detach(owner.core, destination, resident.guest, resident.generation, ticket)
            }
        }

        func confirm(_ guest: MarginGuest) -> Bool {
            owner.lock.withLock { margin_presentations_confirm(owner.core, destination, ticket, guest) }
        }

        @discardableResult func retire() -> Bool {
            owner.lock.withLock { margin_presentations_retire(owner.core, destination, ticket) }
        }
    }
}
