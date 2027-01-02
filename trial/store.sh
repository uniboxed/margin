. trial/helpers.sh
ditto -x -k dl/Margin-0.2.1-macOS.zip /Applications
browsers() { ./probe menuof com.unibox.margin 1 "Settings" press; sleep 4; ./probe words Margin >/dev/null; till 10 ./probe press Margin AXButton "Browsers"; sleep 2; ./probe words Margin | cut -c1-330 | grep -iE "chrome|edge|set up|browser" | head -20; }
setup() { # setup <picture> : the first browser that isn't set up
  till 10 ./probe press Margin AXButton "Set Up…"; sleep 2; ./probe words Margin | cut -c1-460 | grep -iE "developer|store|folder|open both|edge|press|add" | head -12; shot "$1"; }
echo "##### 1 the very first start: the feed's word as it is today (the store has 0.1.0: the folder)"
open /Applications/Margin.app; till 40 ./probe press Margin AXButton "Get Started"; till 20 ./probe press Margin AXButton "Start Empty"; till 20 ./probe press Margin AXButton "Continue"; sleep 2; till 10 ./probe press Margin AXButton "Do This Later"; sleep 2
browsers; setup a-folder; defaults read com.unibox.margin MarginUpdates
echo "##### 2 the store has one that works"
pkill -x Margin; sleep 4; pgrep -x Margin && echo "STILL RUNS"
defaults write com.unibox.margin MarginUpdates -string "{\"channel\":\"stable\",\"byItself\":true,\"ran\":\"0.2.1\",\"readAt\":$(date +%s)000,\"store\":\"0.2.0\"}"; defaults read com.unibox.margin MarginUpdates
open /Applications/Margin.app; sleep 14; ./probe words Margin | head -12
browsers; setup b-chrome
till 10 ./probe press Margin AXButton "Open Chrome Web Store"; sleep 15; look b-store 10; ./probe words "Google Chrome" | cut -c1-200 | head -40; ./probe words Margin | cut -c1-460 | grep -iE "waiting|store" | head -6
echo "##### 3 Edge"; open -a Margin; sleep 3; ./probe words Margin >/dev/null; till 10 ./probe press Margin AXButton "Hide"; sleep 1; ./probe tree Margin | grep "Set Up" | head; ./probe words Margin | grep -c "Set Up…"
P=$(./probe tree Margin | grep -E "AXButton" | grep "Set Up…" | tail -1 | sed -E 's/.* (-?[0-9]+),(-?[0-9]+) ([0-9]+)x([0-9]+)$/\1 \2 \3 \4/'); set -- $P; ./probe at $(($1+$3/2)) $(($2+$4/2)); sleep 2; ./probe words Margin | cut -c1-460 | grep -iE "store|edge|press" | head -12; shot c-edge
hear 2m 400 | grep -iE "browser|update|store|warn" | tail -30; whole store
ls ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -i margin
