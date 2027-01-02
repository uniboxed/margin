. trial/helpers.sh
ditto -x -k dl/Margin-0.2.1-macOS.zip /Applications
# (Both used before, as on a person's Mac.)
for b in "Google Chrome" "Microsoft Edge"; do open -g -a "$b" --args --no-first-run --no-default-browser-check; done; sleep 12; for b in "Google Chrome" "Microsoft Edge"; do pkill -x "$b"; done; sleep 4
ls ~/Library/Application\ Support/Google/Chrome | head -3; ls ~/Library/Application\ Support/Microsoft\ Edge | head -3
browsers() { ./probe menuof com.unibox.margin 1 "Settings" press; sleep 4; ./probe words Margin >/dev/null; till 10 ./probe press Margin AXButton "Browsers"; sleep 2; ./probe words Margin | cut -c1-330 | grep -iE "chrome|edge|set up|browser" | head -20; }
setup() { # setup <picture> <browser>
  for b in "Hide" "Set Up… $2"; do ./probe press Margin AXButton "$b"; sleep 2; done; ./probe words Margin | cut -c1-460 | grep -iE "developer|store|folder|open both|press|add margin" | head -12; shot "$1"; }
echo "##### 1 the very first start: the feed's word as it is today (the store has 0.1.0: the folder)"
open /Applications/Margin.app; till 40 ./probe press Margin AXButton "Get Started"; till 20 ./probe press Margin AXButton "Start Empty"; till 20 ./probe press Margin AXButton "Continue"; sleep 2; till 10 ./probe press Margin AXButton "Do This Later"; sleep 2
browsers; setup a-folder "Google Chrome"; setup a-folder-edge "Microsoft Edge"; defaults read com.unibox.margin MarginUpdates
echo "##### 2 the store has one that works"
pkill -x Margin; sleep 4; pgrep -x Margin && echo "STILL RUNS"
defaults write com.unibox.margin MarginUpdates -string "{\"channel\":\"stable\",\"byItself\":true,\"ran\":\"0.2.1\",\"readAt\":$(date +%s)000,\"store\":\"0.2.0\"}"; defaults read com.unibox.margin MarginUpdates
open /Applications/Margin.app; sleep 14; ./probe words Margin | head -12
browsers; setup b-chrome "Google Chrome"
till 10 ./probe press Margin AXButton "Open Chrome Web Store"; sleep 15; look b-store 10; ./probe words "Google Chrome" | cut -c1-200 | head -40; ./probe words Margin | cut -c1-460 | grep -iE "waiting|store" | head -6
echo "##### 3 Edge"; open -a Margin; sleep 3; ./probe words Margin >/dev/null; setup c-edge "Microsoft Edge"
till 10 ./probe press Margin AXButton "Open Chrome Web Store"; sleep 15; look c-store 10; ./probe words "Microsoft Edge" | cut -c1-200 | head -30
hear 2m 400 | grep -iE "browser|update|store|warn" | tail -30; whole store
ls ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -i margin
