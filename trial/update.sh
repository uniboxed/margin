. trial/helpers.sh
v() { defaults read /Applications/Margin.app/Contents/Info CFBundleShortVersionString; }
echo "##### 1 the released one, with its first steps"
ditto -x -k old/Margin-0.2.0-macOS.zip /Applications; v; allow; sleep 2
open /Applications/Margin.app; till 40 ./probe press Margin AXButton "Get Started"; till 20 ./probe press Margin AXButton "Start Empty"; till 20 ./probe press Margin AXButton "Continue"; sleep 3; steps
till 20 ./probe press Margin AXButton "Open Safari’s Extensions"
till 60 ./probe press Safari AXCheckBox "com.unibox.margin.Extension (VSNN5UW99X)-checkbox"
till 30 ./probe press Safari AXButton action-button-2; sleep 2
till 20 ./probe press Safari AXButton "Always Allow on Every Website"; sleep 2; till 5 ./probe press Safari AXButton action-button-1; sleep 6; steps
row "Quit Safari once" "Quit Safari"; sleep 9; steps
till 5 ./probe press Margin AXButton "Start Browsing" || till 5 ./probe press Margin AXButton "Skip These" || till 5 ./probe press Margin AXButton "Do This Later"; sleep 8; look a-start 8
./probe hot 17 cmd; sleep 2; ./probe type "example.com"; sleep 2; ./probe key 36; sleep 10; look a-page 8; ./probe words Safari | grep -i "example" | head -4
hear 2m 30; defaults read com.unibox.margin MarginUpdates; whole old
echo "##### 2 quit, the new one in its place, started again"
osascript -e 'quit app "Margin"'; for i in 1 2 3 4 5 6 7 8 9 10; do pgrep -x Margin >/dev/null || break; sleep 1; done; pgrep -x Margin && echo "STILL RUNS"; sleep 2; look b-quit 6
mkdir -p new old-app && ditto -x -k dl/Margin-0.2.1-macOS.zip new && mv /Applications/Margin.app old-app/ && mv new/Margin.app /Applications/ && v
open /Applications/Margin.app; sleep 20; look b-started 10; ./probe words Margin | head -40
pluginkit -mADv -i com.unibox.margin.Extension; defaults read com.unibox.margin MarginUpdates; hear 1m 60
echo "##### 3 pages as before"
./probe hot 17 cmd; sleep 2; ./probe type "example.org"; sleep 2; ./probe key 36; sleep 10; look c-page 8; ./probe words Safari | grep -i "example" | head -4; ./probe words Margin | grep -i "example" | head
bars c
echo "##### 4 hidden and out again, the other Desktop and back"
./probe hot 123 ctrl; sleep 2.5; look d-away 6; ./probe hot 124 ctrl; sleep 2.5; look d-back 8
echo "##### 5 what it said"; log show --last 6m --info --style compact --predicate 'process == "Margin" AND subsystem == "com.unibox.margin"' | grep -iE "warn|error|fail|couldn|refus|linked|link:|theme" | cut -c12-23,70-330 | tail -40; ls ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -i margin; whole new
