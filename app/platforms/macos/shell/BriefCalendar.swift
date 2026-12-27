// Calendar is a separate, on-demand section. No event or identifier enters the library or a prompt.
import EventKit
import Foundation

enum BriefCalendar {
    static func upcoming() async -> JSONObject {
        let store = EKEventStore()
        if EKEventStore.authorizationStatus(for: .event) == .notDetermined {
            do { _ = try await store.requestFullAccessToEvents() }
            catch { return ["status": "unavailable"] }
        }
        guard EKEventStore.authorizationStatus(for: .event) == .fullAccess else { return ["status": "denied"] }
        let events = await Task.detached(priority: .userInitiated) { () -> [Entry] in
            let now = Date(), calendar = Calendar.current
            guard let end = calendar.date(byAdding: .day, value: 2, to: calendar.startOfDay(for: now)) else { return [] }
            let reader = EKEventStore()
            let predicate = reader.predicateForEvents(withStart: now, end: end, calendars: nil)
            return reader.events(matching: predicate)
                .filter { $0.status != .canceled && $0.endDate > now && $0.startDate < end }
                .sorted { $0.startDate < $1.startDate }.prefix(8)
                .map { Entry(title: String(($0.title ?? "").prefix(100)), start: $0.startDate, allDay: $0.isAllDay) }
        }.value
        let rows: [JSONObject] = events.map { ["title": $0.title, "start": $0.start.timeIntervalSince1970 * 1000, "allDay": $0.allDay] }
        return ["status": "ready", "events": rows]
    }

    private struct Entry: Sendable {
        let title: String
        let start: Date
        let allDay: Bool
    }
}
