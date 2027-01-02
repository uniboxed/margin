# the released 0.2.1 through its first steps in Safari, as a person goes
gh release download v0.2.1 --repo "$GITHUB_REPOSITORY" -p 'Margin-0.2.1-macOS.zip' -D new; ditto -x -k new/Margin-0.2.1-macOS.zip /Applications
mark() { echo "@@ $(($(date +%s) - T0)) s: $*"; }
T0=$(date +%s); mark start
open /Applications/Margin.app; till 40 ./probe press Margin AXButton "Get Started"; till 20 ./probe press Margin AXButton "Start Empty"; till 20 ./probe press Margin AXButton "Continue"; sleep 3
mark "to Safari's extensions"; till 20 ./probe press Margin AXButton "Open Safari’s Extensions"
till 60 ./probe press Safari AXCheckBox "com.unibox.margin.Extension (VSNN5UW99X)-checkbox"
till 30 ./probe press Safari AXButton action-button-2; sleep 2
till 20 ./probe press Safari AXButton "Always Allow on Every Website"; sleep 2; till 5 ./probe press Safari AXButton action-button-1; sleep 6
mark "the permission"; row "Let Margin place windows" "Open System Settings"; sleep 5; allow; sleep 8; top perm 14
mark "Margin again, allowed"; pkill -x Margin; pkill -x "System Settings"; sleep 3; open /Applications/Margin.app; sleep 12; ./probe words Margin >/dev/null; top again 14
mark "Safari quit once"; row "Quit Safari once" "Quit Safari"; sleep 9; till 5 ./probe press Margin AXButton "Skip These" || till 5 ./probe press Margin AXButton "Do This Later"; sleep 5; top quit 14
mark "a page"; ./probe hot 17 cmd; sleep 2; ./probe type "example.com"; sleep 2; ./probe key 36; sleep 12; look a-page 14
