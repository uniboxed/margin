. trial/helpers.sh
ID=njeebbcmlenfopaecfbphgcfihbdmkec; D=~/Library/Application\ Support/Google/Chrome
gh release download v0.2.1 --repo "$GITHUB_REPOSITORY" -p 'Margin-0.2.1-macOS.zip' -D new; ditto -x -k new/Margin-0.2.1-macOS.zip /Applications
mkdir -p "$D"; touch "$D/First Run"
xattr -dr com.apple.quarantine "/Applications/Google Chrome.app" 2>/dev/null
for n in 1 2; do ("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --no-first-run --no-default-browser-check > chrome.log 2>&1 &)
sleep $((28 - n * 8)); shot "0-chrome-$n"; osascript -e 'quit app "Google Chrome"' & sleep 5; pkill -x "Google Chrome"; sleep 2; done; ls "$D" | grep -cE "Default|Local State"
echo "##### 1 Margin's first start, the store's word from the feed"
open /Applications/Margin.app; till 40 ./probe press Margin AXButton "Get Started"; till 20 ./probe press Margin AXButton "Start Empty"; till 20 ./probe press Margin AXButton "Continue"; sleep 2; till 10 ./probe press Margin AXButton "Do This Later"; sleep 2
allow; sleep 8; pkill -x Margin; sleep 3; open /Applications/Margin.app; sleep 14; ./probe words Margin >/dev/null; defaults read com.unibox.margin MarginUpdates
settings() { ./probe menuof com.unibox.margin 1 "Settings" press; sleep 4; ./probe words Margin > /dev/null; till 10 ./probe press Margin AXButton "Browsers"; sleep 2; }
settings; ./probe press Margin AXButton "Set Up… Google Chrome"; sleep 2
echo "##### 2 its button, and the store's"
till 5 ./probe press Margin AXButton "Open Chrome Web Store"; sleep 16; look a-store 10; ./probe words "Google Chrome" | grep -iE "add to chrome|margin|add extension" | cut -c1-200 | head -10
asks() { ./probe words "Google Chrome" | grep -q "AXButton: Add extension"; }
./probe press "Google Chrome" AXRadioButton "Margin - Chrome Web Store"; sleep 3; till 20 sh -c './probe words "Google Chrome" | grep "AXHeading: Margin"'; top tab 5; shot a-tab
./probe words "Google Chrome" | grep -iE "add to|sign in" | cut -c1-160 | head -8
for t in 1 2 3; do ./probe mouse "Google Chrome" AXButton "Add to Chrome" || ./probe at 897 294; till 8 asks && break; done; sleep 2; shot b-asked
./probe words "Google Chrome" | grep -iE "add |read and change|replace|cancel|new tab" | cut -c1-200 | head; till 8 ./probe press "Google Chrome" AXButton "Add extension"
for t in $(seq 1 20); do ls "$D/Default/Extensions/$ID" 2>/dev/null | grep . && { echo "in Chrome after $((t * 2)) s"; break; }; sleep 2; done
sleep 8; look c-added 10; ./probe words "Google Chrome" | grep -iE "margin|new tab|keep" | cut -c1-200 | head; log show --last 3m --info --style compact --predicate 'process == "Margin" AND subsystem == "com.unibox.margin"' | cut -c12-23,70-330 | grep -iE "hello|chrome|link|extension" | tail -14
echo "##### 3 Margin with it"; open -a Margin; sleep 4; ./probe words Margin | cut -c1-260 | grep -iE "chrome|edge" | head -12; shot d-margin
buttons() { ./probe words Margin | grep -E "AXButton" | grep -iE "chrome|quit|web pages|done|continue" | cut -c1-160 | head -12; }
buttons; for b in "Quit Chrome" "Quit Google Chrome"; do ./probe press Margin AXButton "$b"; done; sleep 10; shot d-quit; ./probe words Margin | cut -c1-260 | grep -iE "chrome" | head -12
till 4 ./probe press Margin AXButton "Open Web Pages in Chrome" || { ./probe press Margin AXButton "Show Google Chrome"; sleep 2; till 5 ./probe press Margin AXButton "Open Web Pages in Chrome"; }; sleep 4; buttons; ./probe words Margin | cut -c1-200 | grep -iE "pages open|chrome" | head; shot d-chosen
./probe hot 17 cmd; sleep 2; ./probe type "example.com"; sleep 2; ./probe key 36; sleep 18; look e-page 10
log show --last 2m --info --style compact --predicate 'process == "Margin" AND subsystem == "com.unibox.margin"' | cut -c12-23,70-330 | grep -iE "chrome|hosted: t-|warn|hello" | tail -24; whole chrome
