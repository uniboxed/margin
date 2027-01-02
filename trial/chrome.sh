. trial/helpers.sh
ID=njeebbcmlenfopaecfbphgcfihbdmkec; D=~/Library/Application\ Support/Google/Chrome
# (The store's own copy, put in by a policy: what "Add to Chrome" puts in, without the press.)
sudo mkdir -p "/Library/Managed Preferences"; sudo defaults write "/Library/Managed Preferences/com.google.Chrome" ExtensionInstallForcelist -array "$ID;https://clients2.google.com/service/update2/crx"; sudo chmod 644 "/Library/Managed Preferences/com.google.Chrome.plist"; sudo killall cfprefsd
mkdir -p "$D"; gh release download v0.2.1 --repo "$GITHUB_REPOSITORY" -p 'Margin-0.2.1-macOS.zip' -D new; ditto -x -k new/Margin-0.2.1-macOS.zip /Applications
echo "##### 1 Margin's first start, the store's word from the feed"
open /Applications/Margin.app; till 40 ./probe press Margin AXButton "Get Started"; till 20 ./probe press Margin AXButton "Start Empty"; till 20 ./probe press Margin AXButton "Continue"; sleep 2; till 10 ./probe press Margin AXButton "Do This Later"; sleep 2
allow; sleep 8; pkill -x Margin; sleep 3; open /Applications/Margin.app; sleep 12; ./probe words Margin >/dev/null; defaults read com.unibox.margin MarginUpdates
./probe menuof com.unibox.margin 1 "Settings" press; sleep 4; ./probe words Margin > /dev/null; till 10 ./probe press Margin AXButton "Browsers"; sleep 2; ./probe press Margin AXButton "Set Up… Google Chrome"; sleep 2; ./probe words Margin | cut -c1-300 | grep -iE "store|folder|add to" | head -4; ls "$D/NativeMessagingHosts"
echo "##### 2 Chrome with the store's copy"
xattr -dr com.apple.quarantine "/Applications/Google Chrome.app" 2>/dev/null
("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --no-first-run --no-default-browser-check > chrome.log 2>&1 &)
for t in $(seq 1 40); do ls "$D/Default/Extensions/$ID" 2>/dev/null | grep . && { echo "in Chrome after $((t * 3)) s"; break; }; sleep 3; done
sleep 10; ./probe order "Chrome" 10; shot a-chrome; hear 2m 300 | grep -iE "hello|chrome|link" | tail -12
./probe words Margin | cut -c1-260 | grep -iE "chrome" | head -12
echo "##### 3 a page of Chrome's in Margin"
for b in "Quit Chrome" "Open Web Pages in Chrome"; do till 6 ./probe press Margin AXButton "$b"; sleep 7; done; ./probe words Margin | cut -c1-260 | grep -iE "chrome" | head -12; shot b-settings
./probe press Margin AXButton "Show Google Chrome"; sleep 2; till 5 ./probe press Margin AXButton "Open Web Pages in Chrome"; sleep 3
./probe hot 17 cmd; sleep 2; ./probe type "example.com"; sleep 2; ./probe key 36; sleep 16; look c-page 10
hear 3m 400 | grep -iE "chrome|hosted|warn" | tail -30; whole chrome; tail -5 chrome.log
