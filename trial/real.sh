. trial/helpers.sh
v() { defaults read /Applications/Margin.app/Contents/Info CFBundleShortVersionString; }
echo "##### 1 the released 0.2.0, through its first steps"
ditto -x -k old/Margin-0.2.0-macOS.zip /Applications; v
open /Applications/Margin.app; till 40 ./probe press Margin AXButton "Get Started"; till 20 ./probe press Margin AXButton "Start Empty"; till 20 ./probe press Margin AXButton "Continue"; sleep 3
till 20 ./probe press Margin AXButton "Open Safari’s Extensions"
till 60 ./probe press Safari AXCheckBox "com.unibox.margin.Extension (VSNN5UW99X)-checkbox"
till 30 ./probe press Safari AXButton action-button-2; sleep 2
till 20 ./probe press Safari AXButton "Always Allow on Every Website"; sleep 2; till 5 ./probe press Safari AXButton action-button-1; sleep 6
row "Let Margin place windows" "Open System Settings"; sleep 5; allow; sleep 8; pkill -x Margin; pkill -x "System Settings"; sleep 3; open /Applications/Margin.app; sleep 12; ./probe words Margin >/dev/null
row "Quit Safari once" "Quit Safari"; sleep 9; till 5 ./probe press Margin AXButton "Skip These" || till 5 ./probe press Margin AXButton "Do This Later"; sleep 5
./probe hot 17 cmd; sleep 2; ./probe type "example.com"; sleep 2; ./probe key 36; sleep 10; look a-page 10
echo "##### 2 it finds the new one by itself"; defaults read com.unibox.margin MarginUpdates
ready() { ./probe menuof com.unibox.margin 1 "Restart to Update"  | grep -q "Restart"; }
found=; for t in $(seq 1 15); do ready && { found=1; echo "ready after ${t} tries"; break; }; sleep 4; done
[ -n "$found" ] || { echo "not by itself yet: asked"; ./probe menuof com.unibox.margin 1 "Check for Updates" press; for t in $(seq 1 30); do ready && { found=1; echo "ready after ${t} tries"; break; }; sleep 3; done; }
hear 6m 400 | grep -i "update"; ./probe words Margin | grep -iE "0\.2\.1|restart|new in|ready" | head; shot b-card; v
echo "##### 3 restarted into it"; T0=$(date +%s); pgrep -x Margin | tr '\n' ' '; if [ "$MODE" = quit ]; then osascript -e 'quit app "Margin"' & sleep 2; ./probe key 36; wait; else ./probe menuof com.unibox.margin 1 "Restart to Update" press; fi
for t in $(seq 1 40); do [ "$(v 2>/dev/null)" = 0.2.1 ] && { echo "0.2.1 in place after $(($(date +%s) - T0)) s"; break; }; sleep 1; done
if [ "$MODE" = quit ]; then sleep 6; pgrep -x Margin && echo "runs (after a quit it shouldn't)"; open /Applications/Margin.app; fi
sleep 24; pgrep -x Margin | tr '\n' ' '; echo; look c-after 10; ./probe words Margin | grep -vE "AXWebArea" | head -24
pluginkit -mADv -i com.unibox.margin.Extension; defaults read com.unibox.margin MarginUpdates; hear 2m 300 | grep -iE "update|hello|linked|shown in|warn|sparkle"
codesign --verify --deep --strict /Applications/Margin.app && echo "signature whole"; spctl --assess --type execute -vv /Applications/Margin.app
echo "##### 4 in use"; ./probe hot 17 cmd; sleep 2; ./probe type "www.iana.org"; sleep 2; ./probe key 36; sleep 10; look d-page 10; ./probe words Margin | grep -iE "example|iana|internet" | head -6
whole real; grep " E  " out/log-real.txt | cut -c12-23,70-330 | tail; ls ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -i margin
