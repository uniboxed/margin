. trial/helpers.sh
ls -d /Applications/*.app | grep -iE "chrome|edge|brave"
[ -d "/Applications/Google Chrome.app" ] || brew install --cask google-chrome 2>&1 | tail -2
ditto -x -k dl/Margin-0.2.1-macOS.zip /Applications
ext() { ./probe words Margin | grep -vE "AXWebArea|AXWindow" | grep -iE "pages open|margin|developer|store|folder|press|open both|step|allow|instead" | cut -c1-420 | head -14; }
echo "##### 1 the very first start: the feed's word as it is today (the store has 0.1.0: the folder)"
open /Applications/Margin.app; till 40 ./probe press Margin AXButton "Get Started"; hear 1m 60 | grep -i "update"; till 20 ./probe press Margin AXButton "Start Empty"; sleep 3
./probe popups Margin; ./probe pick Margin "Pages open in" "Chrome"; sleep 1; shot a-picked; till 20 ./probe press Margin AXButton "Continue"; sleep 3; ext; shot a-steps
defaults read com.unibox.margin MarginUpdates
echo "##### 2 the store has one that works"
osascript -e 'quit app "Margin"'; sleep 4; pkill -x Margin; sleep 1
defaults write com.unibox.margin MarginUpdates "{\"channel\":\"stable\",\"byItself\":true,\"ran\":\"0.2.1\",\"readAt\":$(date +%s)000,\"store\":\"0.2.0\"}"; defaults read com.unibox.margin MarginUpdates
open /Applications/Margin.app; sleep 12; ./probe words Margin | head -30
./probe press Margin AXButton "Get Started" && { till 20 ./probe press Margin AXButton "Start Empty"; sleep 2; ./probe pick Margin "Pages open in" "Chrome"; till 10 ./probe press Margin AXButton "Continue"; sleep 3; }
ext; shot b-steps
till 10 ./probe press Margin AXButton "Open Chrome Web Store"; sleep 14; look b-store 8; ./probe words "Google Chrome" | cut -c1-200 | head -40; sleep 2; ext; hear 1m 40; whole store
ls ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -i margin
