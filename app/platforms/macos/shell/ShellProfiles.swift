// The shell's side of a browser's profiles (BrowserProfiles.swift): each profile's name, Safari's own names
// for its profiles kept in step (SafariProfiles.swift), and a profile's window asked of Safari when the host needs one and its copy isn't running.

import AppKit

extension Shell {
    // ---- the profiles of a browser ----

    func profilesOf(_ browser: String) -> BrowserProfiles {
        if let p = browserProfiles[browser] { return p }
        let p = BrowserProfiles(browser: browser, root: data.root)
        browserProfiles[browser] = p
        return p
    }

    // Safari's own names for its profiles, kept in step (SafariProfiles.swift),
    // with Full Disk Access; without it the typed names stay.
    func startSafariNames() {
        guard let folder = options.safariData, safariNames == nil else { return }
        let watcher = SafariProfileWatcher(folder: folder, options: options.safariWatch)
        watcher.onChange = { [weak self] outcome in
            guard let self else { return }
            let profiles = self.profilesOf("safari")
            switch outcome {
            case .read(let list): _ = profiles.useBrowserNames(list)
            case .noAccess, .noSafari, .failed: _ = profiles.dropBrowserNames()
            case .busy: break
            }
            // (Safari's own names read, or gone: a profile Margin couldn't open by name may open now.)
            self.hosted?.profileNamesChanged()
            self.profilesSoon()
            self.marginWindows?.tellProfiles()
        }
        // Each read (changed or not): the linked copies checked against it.
        watcher.onRead = { [weak self] outcome in
            guard let self, case .read = outcome else { return }
            self.profilesOf("safari").checkMapped(self.linkedProfiles("safari"))
        }
        // The copies Margin knows (from their hellos): an entry of theirs is preferred over another live one.
        watcher.known = { [weak self] in
            guard let self else { return [] }
            return Set(self.profilesOf("safari").profiles).union(self.linkedProfiles("safari"))
        }
        safariNames = watcher
        // (The person's one-time pick of Safari's folder, kept: its scope started before the first read. A pick made now
        // is read at once, not at the next retry.)
        let allowed = options.harness || SafariFolderGrant.restore()
        NotificationCenter.default.addObserver(forName: SafariFolderGrant.granted, object: nil, queue: .main) { [weak watcher] _ in
            MainActor.assumeIsolated { watcher?.start(); watcher?.readNow() }
        }
        if allowed { watcher.start() }
    }

    // A Safari copy said hello: Safari's profiles read again soon, and the copy checked against that read.
    func safariCopyLinked() {
        safariNames?.soon(after: 0.3)
    }


    // Each profile's spaces in its own order (its set's, or its copy's state while linked).
    private func ownSpaces(_ browser: String) -> [String: [String]] {
        var ids: [String: [String]] = [:]
        var profiles = Set(data.profiles(browser: browser).map(\.profile))
        for entry in links.values where entry.connection.hello.browser == browser { profiles.insert(entry.connection.hello.profile) }
        for p in profiles {
            var list: [String: JSONObject] = [:]
            if let entry = links["\(browser):\(p)"], entry.mirror.hasState, let spaces = entry.mirror.value("spaces") as? [Any] {
                for (n, s) in spaces.enumerated() {
                    guard let s = s as? JSONObject, let id = s["id"] as? String else { continue }
                    var v = s
                    v["order"] = num(s["order"]) ?? Double(n)
                    list[id] = v
                }
            } else {
                for (id, v) in data.values("spaces", of: DataProfile(browser: browser, profile: p)) { if let v = v as? JSONObject { list[id] = v } }
            }
            guard !list.isEmpty else { continue }
            ids[p] = list.keys.sorted { (num(list[$0]?["order"]) ?? 0, $0) < (num(list[$1]?["order"]) ?? 0, $1) }
        }
        return ids
    }

    // Each browser's profiles and the order of their spaces brought up to date (data/<browser>/browser.json: the
    // library's import reads it, a profile's set is carried over by it), on the next turn.
    func profilesSoon() {
        guard !profilesQueued else { return }
        profilesQueued = true
        DispatchQueue.main.async { MainActor.assumeIsolated {
            self.profilesQueued = false
            for browser in Set(self.links.values.map(\.connection.hello.browser)) {
                self.profilesOf(browser).refresh(spaces: self.ownSpaces(browser), linked: self.linkedProfiles(browser))
            }
            self.marginWindows?.tellProfiles()
        } }
    }

    // The profiles' names for Margin's pages (M2.10: a space's tooltip shows its profile, as Arc's does): each browser's
    // known profiles by id, named as Margin names them (Safari's own names when it can read them; else "Default",
    // "Profile N", BrowserProfiles), and the profile a space with none of its own opens in.
    func profilesJSON() -> String {
        var names: [String: [String: String]] = [:]
        for browser in Set(browserProfiles.keys).union(["safari"]).sorted() {
            let p = profilesOf(browser)
            var list: [String: String] = [:]
            for id in p.profiles { let n = p.name(id); if !n.isEmpty { list[id] = n } }
            names[browser] = list
        }
        let fallback = ["safari": hosted?.resolve(nil) ?? BrowserProfiles.defaultProfile]
        return jsonString(["names": names, "fallback": fallback]) ?? "null"
    }

    func linkedProfiles(_ browser: String) -> Set<String> {
        Set(links.values.filter { $0.connection.hello.browser == browser && $0.connection.isUp }.map(\.connection.hello.profile))
    }

    // A profile with no window (its copy not running): Safari's own menu opens one, through Accessibility. Its
    // copy starts with it and links (the host waits for it: HostedSession.requestSafariWindow).
    func openProfileWindow(_ profile: String, pressed done: @escaping @MainActor (Bool) -> Void = { _ in }) -> Bool {
        guard options.safariAX, SafariAX.trusted, profile.hasPrefix("safari:"),
              let pid = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.Safari").first?.processIdentifier,
              case let name = profilesOf("safari").browserNames[String(profile.dropFirst("safari:".count))]?.name ?? profileName(profile), !name.isEmpty else { return false }
        safariAX.newWindow(pid: pid, profileName: name) { pressed in
            Diagnostics.note(pressed ? "asked Safari for a new window of \(profile) (File › New Window)" : "Safari's File › New Window has no item for \(profile)")
            done(pressed)
        }
        return true
    }

    func isLinked(_ profile: String) -> Bool {
        guard let entry = links[profile] else { return false }
        return entry.connection.isUp && entry.mirror.hasState
    }

    func windows(of profile: String) -> [(id: Int, state: String)] {
        guard let entry = links[profile] else { return [] }
        return ExtWindow.parse(entry.mirror.windows).map { ($0.id, $0.state) }
    }

    private func profileName(_ link: String) -> String {
        let parts = link.split(separator: ":", maxSplits: 1).map(String.init)
        guard parts.count == 2 else { return link }
        return profilesOf(parts[0]).name(parts[1])
    }
}
