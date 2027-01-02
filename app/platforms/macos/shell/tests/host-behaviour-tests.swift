// Every behaviour class of an app (docs/HOSTING-CORE.md, "Behaviour classes") hosted by the engine, part of tests.swift's
// run: windows it restores, closes, replaces, orders out or opens beside its main one, a quit of its own, a busy start.
//
// The scenarios aren't stated here: they're the real-screen suite's own list (tools/screen-tests/apps/Chameleon/
// BehaviourScenarios.swift `behaviourScenarios`), played step by step by the stand-in's apps (behaviour-world.swift) with the
// kit of windowed-engine-tests.swift. What's wanted is what a person sees (`wrong` below): the app over the page with the
// keys, nothing of it anywhere else but the windows it opened beside that one, in front of it.
import AppKit
import Foundation

private extension HostRig {
    func rests(_ seconds: Double) { let world = world; hostRun { await world.sleep(seconds) } }
    // What isn't so of an app that's shown: "" when all is. (`beside`: windows of its own may be in front of it, the ones a
    // person asked for or could: its settings.)
    func wrong(_ name: String, _ b: BehaviourWorld, beside: Bool = false) -> String {
        let pid = pid(name), n = window(name), seen = world.order().prefix { $0 != FakeHostWorld.marginWindow }.filter { $0 != FakeHostWorld.marginPanel && world.attachments[$0] == nil }
        let over = seen.prefix { $0 != n }, under = seen.drop { $0 != n }.dropFirst(), at = frame(name) ?? .zero
        var all: [String] = []
        if !world.processRuns(pid: pid) { all.append("it doesn't run") }
        if engine.shown != id(name) || engine.visible.count != 1 { all.append("the engine shows \(engine.shown.map(self.name) ?? "none")") }
        if !seen.contains(n) || !fits(name) { all.append("its window at \(self.at(name))\(seen.contains(n) ? "" : ", not in view")") }
        if over.contains(where: { world.wins[$0]?.pid != pid || !beside || !b.kept.contains($0) }) { all.append("in front of it: \(over.map(self.name(ofWindow:)))") }
        let round = under.filter { w in world.bounds(window: w).map { !at.contains($0) } ?? true }
        if !round.isEmpty { all.append("seen round it: \(round.map { "\(self.name(ofWindow: $0)) \(engine.r(world.bounds(window: $0)))" })") }
        if world.front != pid || world.keys.flatMap({ world.wins[$0]?.pid }) != pid { all.append("\(front) in front, the keys with \(keys)") }
        if world.frozen { all.append("the screen held still") }
        return all.joined(separator: "; ")
    }
}

// Seen in a full screen of their own alone, and no app Margin has is in one.
private let inFullScreenOnly: Set<String> = ["strip", "clipped-strip", "attached-strip", "launchFullScreen", "implicitFullScreen"]
// A window its app takes off the screen while it's shown: it isn't asked for again, as one it closes isn't (`takesItAway`).
private let takenAway: Set<String> = ["ordersOut-after"]
// The app's own change, and how long it may take to be answered: a window closed for its next one.
private let answered: [String: (said: String, within: Double)] = ["replacesWindow-every": ("replaced ", 0.3)]

func hostBehaviourTests() {
    let names = Set(behaviourScenarios.map(\.name))
    check("behaviours: each of those left out, or with a wait of its own, is in the list", inFullScreenOnly.union(takenAway).isSubset(of: names) && names.isSuperset(of: answered.keys), "\(names.sorted())")
    for s in behaviourScenarios where !inFullScreenOnly.contains(s.name) && !takenAway.contains(s.name) { plays(s) }
    for s in behaviourScenarios where takenAway.contains(s.name) { takesItAway(s) }
    choosers()
}

private func plays(_ s: BehaviourScenario) {
    let r = HostRig(), b = BehaviourWorld(r.world), bundle = chameleonBundle(s.copy), name = "\(s.copy)", plain = "\(plainCopy)", label = "behaviour \(s.name)", beside = s.outcome.auxiliary
    b.add(chameleonBundle(plainCopy), ChameleonSwitches())
    b.add(bundle, s.parsed)
    r.open(plain)
    r.rests(1)
    var calls = 0
    for step in s.steps {
        switch step {
        case .setSwitches, .prime: break // (set before it started: BehaviourWorld has its windows restored by the switch itself)
        case .switchesRead: check("\(label): its switches read", s.parsed.errors.isEmpty && !s.parsed.on.isEmpty, "\(s.parsed.errors)")
        case .host:
            let got = r.open(name)
            check("\(label): shown as it's opened", got == .shown(r.id(name), placed: true), "\(got) \(b.said)")
            r.rests(1)
            calls = r.world.acts.count
        case .restored(let count): check("\(label): it restored \(count) windows", b.said.contains { $0.contains(" restored \(count) ") }, "\(b.said)")
        case .expectDesired:
            let wrong = r.wrong(name, b, beside: beside)
            check("\(label): over the page, with the keys", wrong.isEmpty, wrong)
        case .expectDocument:
            let wrong = r.wrong(name, b)
            check("\(label): its document in its place, over the whole page",
                  wrong.isEmpty && b.replacedAt[r.pid(name)] != nil && r.frame(name) == CGRect(x: 286, y: 70, width: 1420, height: 1033) && !r.told.contains("window closed \(name)"),
                  "\(wrong) \(r.at(name)) \(r.told)")
        case .showPlain:
            r.open(plain)
            r.shows("\(label): another shown, nothing of it seen", plain)
        case .wait(let seconds, _): r.rests(seconds)
        case .expectRunning: check("\(label): out of sight it runs on", r.world.processRuns(pid: r.pid(name)) && r.engine.isHosted(r.id(name)), "\(b.said) \(r.told)")
        case .showAgain(let most):
            let t0 = r.world.clock, got = r.open(name), ms = (r.world.clock - t0 - HostRig.moment) * 1000
            check("\(label): there again at a switch, at once", got == .shown(r.id(name), placed: true) && ms <= Double(most ?? 99), "\(got) after \(Int(ms)) ms")
        case .askExtraWindow: check("\(label): asked for another window", b.openExtra(bundle: bundle) != nil)
        case .holdDesired(let seconds):
            // (30 s on the real screen. Longer than ten only where something of the app's own goes on.)
            var first = ""
            for _ in 0..<Int((answered[s.name] == nil ? min(seconds, 10) : seconds) / 0.25) {
                r.rests(0.25)
                if let a = answered[s.name], let at = b.lastSaid(bundle, a.said), r.world.clock - at < a.within { continue }
                if first.isEmpty, case let wrong = r.wrong(name, b, beside: beside), !wrong.isEmpty { first = String(format: "%.2f s: ", r.world.clock) + wrong }
            }
            check("\(label): ...and it stays so", first.isEmpty, "\(first) \(b.said.suffix(4))")
        case .expectItemClosed:
            r.rests(3) // (its next window is waited for so long just after it was opened: a chooser's project)
            r.shows("\(label): it closed its only window: the keys Margin's")
            check("\(label): ...its row told, and it isn't asked for another",
                  r.told.last == "window closed \(name)" && !r.engine.isHosted(r.id(name)) && !r.world.acts.dropFirst(calls).contains { $0.hasPrefix("reopen") }, "\(r.told)")
        case .forget:
            let pid = r.world.pid(bundle)
            r.close(name)
            r.rests(1)
            check("\(label): its row closed: it quits", !r.world.processRuns(pid: pid), "\(r.world.acts.suffix(4))")
            r.shows("\(label): ...nothing of it left")
        }
    }
}

// Its shown window taken off the screen by its app, 3 s after it came: its next one waited for a moment, then its row rests, the
// keys are Margin's and nothing is asked of it. (Its Dock icon clicked, it'd be back, and so would a chooser that has just gone
// for its project.) There again at its next pick.
private func takesItAway(_ s: BehaviourScenario) {
    let r = HostRig(), b = BehaviourWorld(r.world), name = "\(s.copy)", label = "behaviour \(s.name)"
    b.add(chameleonBundle(s.copy), s.parsed)
    check("\(label): shown as it's opened", r.open(name) == .shown(r.id(name), placed: true), "\(b.said)")
    let calls = r.world.acts.count
    r.rests(10)
    r.shows("\(label): its window taken away by its app: the keys Margin's")
    check("\(label): ...its row told, it runs on, and it isn't asked for its window",
          r.told.last == "window closed \(name)" && r.world.processRuns(pid: r.world.pid(chameleonBundle(s.copy))) && !r.world.acts.dropFirst(calls).contains { $0.hasPrefix("reopen") }, "\(r.told) \(b.said)")
    check("\(label): ...there again at its next pick", r.open(name) == .shown(r.id(name), placed: true) && r.wrong(name, b).isEmpty, "\(r.wrong(name, b)) \(b.said)")
}

// A chooser that goes as its project comes, at once or a while after (Xcode's): the project in its place, over the whole page,
// on the same row; and the person elsewhere in Margin meanwhile stays where they are.
private func choosers() {
    for (after, away) in [(0.2, false), (2.5, false), (0.2, true)] {
        let r = HostRig(), what = "\(after) s after\(away ? ", another shown by then" : "")"
        r.world.fixedSize["test.Studio"] = CGSize(width: 480, height: 632)
        r.open("Studio")
        r.rests(1)
        if away { r.open("Notes") }
        let chooser = r.window("Studio"), pid = r.pid("Studio"), told = r.told.count
        r.world.fixedSize["test.Studio"] = nil
        r.world.closeWindow(chooser)
        r.world.after(after) { r.world.newWindow(of: pid, CGRect(x: 160, y: 120, width: 900, height: 620)) }
        r.rests(after + 1)
        r.shows("behaviour chooser: its project \(what): \(away ? "that one stays" : "there in its place, with the keys")", away ? "Notes" : "Studio")
        if away { r.open("Studio"); r.shows("behaviour chooser: ...there at its next pick", "Studio") }
        check("behaviour chooser: ...\(what): over the whole page, its row as it was",
              r.at("Studio") == "286,70 1420×1033" && !r.told.dropFirst(told).contains { $0.hasPrefix("window closed") }, "\(r.at("Studio")) \(r.told)")
    }
}
