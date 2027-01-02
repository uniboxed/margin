. trial/helpers.sh
ID=njeebbcmlenfopaecfbphgcfihbdmkec; D=~/Library/Application\ Support/Google/Chrome
gh release download v0.2.1 --repo "$GITHUB_REPOSITORY" -p 'Margin-0.2.1-macOS.zip' -D new; ditto -x -k new/Margin-0.2.1-macOS.zip /Applications
xattr -dr com.apple.quarantine "/Applications/Google Chrome.app" 2>/dev/null
("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --no-first-run --no-default-browser-check > chrome.log 2>&1 &)
sleep 25; osascript -e 'quit app "Google Chrome"' & sleep 6; pkill -x "Google Chrome"; sleep 2; ls "$D" | grep -cE "Default|Local State"
echo "##### 1 Margin's first start, the store's word from the feed"
open /Applications/Margin.app; till 40 ./probe press Margin AXButton "Get Started"; till 20 ./probe press Margin AXButton "Start Empty"; till 20 ./probe press Margin AXButton "Continue"; sleep 2; till 10 ./probe press Margin AXButton "Do This Later"; sleep 2
allow; sleep 8; pkill -x Margin; sleep 3; open /Applications/Margin.app; sleep 14; ./probe words Margin >/dev/null; defaults read com.unibox.margin MarginUpdates
settings() { ./probe menuof com.unibox.margin 1 "Settings" press; sleep 4; ./probe words Margin > /dev/null; till 10 ./probe press Margin AXButton "Browsers"; sleep 2; }
settings; ./probe press Margin AXButton "Set Up… Google Chrome"; sleep 2
echo "##### 2 its button, and the store's"
till 5 ./probe press Margin AXButton "Open Chrome Web Store"; sleep 16; look a-store 10; ./probe words "Google Chrome" | grep -iE "add to chrome|margin|add extension" | cut -c1-200 | head -10
till 20 ./probe press "Google Chrome" AXButton "Add to Chrome"; sleep 5; shot b-asked; ./probe words "Google Chrome" | grep -iE "add extension|read and change|cancel" | cut -c1-200 | head; till 15 ./probe press "Google Chrome" AXButton "Add extension"
for t in $(seq 1 20); do ls "$D/Default/Extensions/$ID" 2>/dev/null | grep . && { echo "in Chrome after $((t * 2)) s"; break; }; sleep 2; done
sleep 8; look c-added 10; ./probe words "Google Chrome" | grep -iE "margin|new tab|keep" | cut -c1-200 | head; log show --last 3m --info --style compact --predicate 'process == "Margin" AND subsystem == "com.unibox.margin"' | cut -c12-23,70-330 | grep -iE "hello|chrome|link|extension" | tail -14
echo "##### 3 Margin with it"; open -a Margin; sleep 4; ./probe words Margin | cut -c1-260 | grep -iE "chrome|edge" | head -12; shot d-margin
for b in "Quit Chrome" "Quit Google Chrome"; do ./probe press Margin AXButton "$b"; done; sleep 9; ./probe words Margin | cut -c1-260 | grep -iE "chrome" | head -12
./probe press Margin AXButton "Show Google Chrome"; sleep 2; till 5 ./probe press Margin AXButton "Open Web Pages in Chrome"; sleep 4; ./probe words Margin | cut -c1-200 | grep -iE "pages open|chrome" | head
./probe hot 17 cmd; sleep 2; ./probe type "example.com"; sleep 2; ./probe key 36; sleep 18; look e-page 10
log show --last 2m --info --style compact --predicate 'process == "Margin" AND subsystem == "com.unibox.margin"' | cut -c12-23,70-330 | grep -iE "chrome|hosted: t-|warn|hello" | tail -24; whole chrome
