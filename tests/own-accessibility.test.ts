// Margin never asks Accessibility about its own windows off the main thread. macOS answers a process that asks about itself on
// the thread that asks, out of AppKit, and ends it there when a page's window has something to catch up on: Margin quit in the
// person's hands (2026-12-27, HostSystem.swift `free`). So an app's element is made in one place, which refuses Margin's own
// off the main thread (PublicOnly.swift `axApp`), and the whole system's is never made: it asks whichever app has the keys.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "app/*.swift"], { encoding: "utf8" }).split("\n").filter((f) => f && !f.includes("/tests/"));
const code = (f: string) => readFileSync(f, "utf8").split("\n").map((l, i) => ({ at: `${f}:${i + 1}`, l: l.replace(/^\s*\/\/.*/, "").replace(/\s\/\/ .*/, "") }));
const uses = (what: string) => files.flatMap(code).filter(({ l }) => l.includes(what));

test("an app's Accessibility element is made in one place, which never gives Margin's own off the main thread", () => {
  const made = uses("AXUIElementCreateApplication(");
  assert.deepEqual(made.map(({ at }) => at.replace(/:\d+$/, "")), ["app/platforms/macos/shell/PublicOnly.swift"], made.map(({ at }) => at).join("\n"));
  assert.match(made[0]!.l, /func axApp\(_ pid: pid_t\).*pid == getpid\(\) && !Thread\.isMainThread \? 0 : pid/);
  assert.ok(uses("axApp(").length > 20);
});

test("the whole system is never asked who has the keys: it asks Margin too", () => {
  assert.deepEqual(uses("AXUIElementCreateSystemWide").map(({ at }) => at), []);
});
