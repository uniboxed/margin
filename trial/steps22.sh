# 0.2.2, as the release will have it, through its first steps in Safari, as a person goes
ditto -x -k new/Margin-0.2.2-macOS.zip /Applications; defaults read /Applications/Margin.app/Contents/Info CFBundleShortVersionString; spctl --assess --type execute -vv /Applications/Margin.app 2>&1 | head -3
mark() { echo "@@ $(($(date +%s) - T0)) s: $*"; }
vis() { osascript -e 'tell application "System Events" to get name of every process whose visible is true and background only is false' 2>/dev/null | sed 's/^/   visible: /'; }
T0=$(date +%s); mark start
open /Applications/Margin.app; till 40 ./probe press Margin AXButton "Get Started"; till 20 ./probe press Margin AXButton "Start Empty"; till 20 ./probe press Margin AXButton "Continue"; sleep 3; look s0-steps 12; vis
mark "to Safari's extensions"; till 20 ./probe press Margin AXButton "Open Safari’s Extensions"
till 60 ./probe press Safari AXCheckBox "com.unibox.margin.Extension (VSNN5UW99X)-checkbox"; shot s1-safari
till 30 ./probe press Safari AXButton action-button-2; sleep 2
till 20 ./probe press Safari AXButton "Always Allow on Every Website"; sleep 2; till 5 ./probe press Safari AXButton action-button-1
for n in 1 2 3; do sleep 2; top "after Safari's step, $((n * 2)) s" 8; done; vis; shot s2-after-safari
mark "the permission"; row "Let Margin place windows" "Open System Settings"; sleep 5; top "System Settings asked for" 8; shot s3-settings; allow; ./probe notify com.apple.accessibility.api
for n in 1 2 3 4; do sleep 2; top "allowed, $((n * 2)) s" 8; done; vis; shot s4-after-permission
mark "Margin again, allowed"; pkill -x Margin; pkill -x "System Settings"; sleep 3; open /Applications/Margin.app; sleep 12; ./probe words Margin >/dev/null; look s5-again 14
mark "Safari quit once"; row "Quit Safari once" "Quit Safari"; sleep 9; till 5 ./probe press Margin AXButton "Skip These" || till 5 ./probe press Margin AXButton "Do This Later"; sleep 5; look s6-quit 14
go() { ./probe hot 17 cmd; sleep 2; ./probe type "$1"; sleep 2; ./probe key 36; sleep "${2:-10}"; }
mark "a page"; go example.com 12; look a-page 14
