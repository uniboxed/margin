. trial/helpers.sh
v() { defaults read /Applications/Margin.app/Contents/Info CFBundleShortVersionString; }
echo "##### 1 the released one, through its first steps"
ditto -x -k old/Margin-0.2.0-macOS.zip /Applications; v
open /Applications/Margin.app; till 40 ./probe press Margin AXButton "Get Started"; till 20 ./probe press Margin AXButton "Start Empty"; till 20 ./probe press Margin AXButton "Continue"; sleep 3
till 20 ./probe press Margin AXButton "Open Safari’s Extensions"
till 60 ./probe press Safari AXCheckBox "com.unibox.margin.Extension (VSNN5UW99X)-checkbox"
till 30 ./probe press Safari AXButton action-button-2; sleep 2
till 20 ./probe press Safari AXButton "Always Allow on Every Website"; sleep 2; till 5 ./probe press Safari AXButton action-button-1; sleep 6
row "Let Margin place windows" "Open System Settings"; sleep 5; allow; sleep 8; pkill -x Margin; pkill -x "System Settings"; sleep 3; open /Applications/Margin.app; sleep 12; ./probe words Margin >/dev/null; steps
row "Quit Safari once" "Quit Safari"; sleep 9; steps
till 5 ./probe press Margin AXButton "Skip These" || till 5 ./probe press Margin AXButton "Do This Later"; sleep 5
./probe hot 17 cmd; sleep 2; ./probe type "example.com"; sleep 2; ./probe key 36; sleep 10; look a-page 10
defaults read com.unibox.margin MarginUpdates; whole old
echo "##### 2 quit as a person does, the new one in its place, started again"
osascript -e 'quit app "Margin"' & sleep 2; ./probe words Margin | grep -iE "quit|cancel" | head; ./probe press Margin AXButton "Quit"; wait; for i in 1 2 3 4 5 6 7 8 9 10; do pgrep -x Margin >/dev/null || break; sleep 1; done; pgrep -x Margin && echo "STILL RUNS"; sleep 2; look b-quit 6
mkdir -p new old-app && ditto -x -k dl/Margin-0.2.1-macOS.zip new && mv /Applications/Margin.app old-app/ && mv new/Margin.app /Applications/ && v
open /Applications/Margin.app; sleep 22; look b-started 10; ./probe words Margin | head -24
pluginkit -mADv -i com.unibox.margin.Extension; defaults read com.unibox.margin MarginUpdates; hear 1m 200 | grep -iE "update|hello|link|hosted|acked|warn"
echo "##### 3 another page"
./probe hot 17 cmd; sleep 2; ./probe type "example.org"; sleep 2; ./probe key 36; sleep 10; look c-page 10; ./probe words Margin | grep -i "example" | head
echo "##### 4 the other Desktop and back"
./probe hot 123 ctrl; sleep 2.5; look d-away 6; ./probe hot 124 ctrl; sleep 2.5; look d-back 8
echo "##### 5 what it said"; whole new; grep " E  " out/log-new.txt | cut -c12-23,70-330 | tail -20; ls ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -i margin
