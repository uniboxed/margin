// Whether a new Margin is from who made this one. The updates' own key says who wrote the archive, but a key can leak; so
// the app in it must also satisfy this app's designated requirement: its identifier, signed with the same Apple
// developer's certificate. It's the same question macOS asks before it lets an app keep its permissions, so one that
// passes keeps Accessibility, and Safari takes its extension for the same one.

import Foundation
import Security

enum UpdateSigner {
    // Where the updater leaves a new version until Margin quits: …/Installation/<name>/<name>/Margin.app.
    nonisolated static func waiting(_ version: String, bundle: String, caches: URL? = nil) -> [URL] {
        guard let caches = caches ?? FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else { return [] }
        let root = caches.appendingPathComponent("\(bundle)/org.sparkle-project.Sparkle/Installation", isDirectory: true)
        guard let all = FileManager.default.enumerator(at: root, includingPropertiesForKeys: nil, options: [.skipsPackageDescendants]) else { return [] }
        return all.compactMap { $0 as? URL }.filter { url in
            guard url.pathExtension == "app",
                  let info = NSDictionary(contentsOf: url.appendingPathComponent("Contents/Info.plist")) else { return false }
            return info["CFBundleVersion"] as? String == version && info["CFBundleIdentifier"] as? String == bundle
        }
    }

    // (Every part of it read and checked: a moment for an app of Margin's size. Never on the main thread.)
    nonisolated static func isOurs(_ app: URL, requirement: SecRequirement? = own) -> Bool {
        guard let requirement else { return false }
        var code: SecStaticCode?
        guard SecStaticCodeCreateWithPath(app as CFURL, [], &code) == errSecSuccess, let code else { return false }
        let all = SecCSFlags(rawValue: kSecCSCheckAllArchitectures | kSecCSStrictValidate | kSecCSCheckNestedCode)
        return SecStaticCodeCheckValidity(code, all, requirement) == errSecSuccess
    }

    // This app's own requirement (nil: not signed, so nothing can be the same).
    nonisolated static var own: SecRequirement? {
        var me: SecCode?, code: SecStaticCode?, requirement: SecRequirement?
        guard SecCodeCopySelf([], &me) == errSecSuccess, let me,
              SecCodeCopyStaticCode(me, [], &code) == errSecSuccess, let code,
              SecCodeCopyDesignatedRequirement(code, [], &requirement) == errSecSuccess else { return nil }
        return requirement
    }
}
