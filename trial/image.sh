. trial/helpers.sh
./probe screens; top "before"

echo "##### 1 the download"; sudo spctl --global-enable; spctl --status
xattr -w com.apple.quarantine "0083;$(printf %x $(date +%s));Safari;$(uuidgen)" dl/Margin.dmg; open dl/Margin.dmg; sleep 8; look a-finder 6
ls -la /Volumes/Margin
open /Volumes/Margin/Margin.app & sleep 7; look a-gate 8; ./probe words CoreServicesUIAgent | head; till 10 ./probe press CoreServicesUIAgent AXButton "Open" || { ./probe tree CoreServicesUIAgent | head -20; ps -axo command | grep -iE "gatekeeper|syspolicy|CoreServicesUI|XProtect" | grep -v grep | head; }; sleep 6; shot a-gate-2
ps -axo command | grep "Margin.app/Contents/MacOS/Margin$" | grep -v grep; look a-move-in 6; ./probe words Margin | head -12; hear 1m 8
W=$(./probe order x 30 | grep " Margin #" | grep 720x | head -1 | sed -E 's/.*#[0-9]+ (-?[0-9]+),(-?[0-9]+) .*/\1 \2/'); set -- $W; echo "its window at $1,$2"
./probe drag $(($1+116)) $(($2+160)) $(($1+300)) $(($2+190)); sleep 1; shot a-let-go-early; ./probe drag $(($1+116)) $(($2+160)) $(($1+468)) $(($2+200)); sleep 1; shot a-dropped; sleep 9
ps -axo command | grep "Margin.app/Contents/MacOS/Margin$" | grep -v grep; ls /Volumes; ls -d /Applications/Margin.app; pluginkit -mADv -i com.unibox.margin.Extension; hear 1m 16

echo "##### 2 the first start, no permission"; till 20 ./probe tree Margin > /dev/null; look b-first; echo "Desktops: $(spaces)"; ./probe words Margin | head -8; hear 1m 30
F=$(./probe order x 30 | grep " Margin #" | grep -vE " 24 | 25 " | head -1 | sed -E 's/.*#[0-9]+ (-?[0-9]+),(-?[0-9]+) .*/\1 \2/'); set -- $F; ./probe drag $(($1+700)) $(($2+14)) $(($1+760)) $(($2+54)); sleep 1; look b-moved 8

till 20 ./probe press Margin AXButton "Get Started"; till 20 ./probe press Margin AXButton "Start Empty"; till 20 ./probe press Margin AXButton "Continue"; sleep 3; steps; shot b-steps
echo "##### 3 the extension"; till 20 ./probe press Margin AXButton "Open Safari’s Extensions"
till 60 ./probe press Safari AXCheckBox "com.unibox.margin.Extension (VSNN5UW99X)-checkbox"; top "ticked"; shot c-ticked
till 30 ./probe press Safari AXButton action-button-2; sleep 2; steps
till 20 ./probe press Safari AXButton "Always Allow on Every Website"; sleep 2; till 5 ./probe press Safari AXButton action-button-1; sleep 6; look c-allowed 8; steps
echo "##### 4 the permission"; row "Let Margin place windows" "Open System Settings"; sleep 6; look d-settings 8
allow; sleep 10; steps
./probe tree Margin | grep -E "AXButton" | grep -iE "system settings" && { echo "not noticed: Margin again"; pkill -x Margin; sleep 3; open /Applications/Margin.app; sleep 12; ./probe words Margin >/dev/null; steps; }
look d-allowed; row "Quit Safari once" "Quit Safari"; sleep 9; steps; look d-quit 8
echo "##### 5 the end"; till 5 ./probe press Margin AXButton "Start Browsing" || till 5 ./probe press Margin AXButton "Do This Later"; for t in 1 2 3 4 5 6; do sleep 0.7; top "end, ${t}" 7; done; sleep 4; look e-end

echo "Desktops: $(spaces)"; hear 3m 60; whole 1
echo "##### 6 the menu bar"; bars f
echo "##### 7 a click in the first 30 points"; ./probe tree Margin | grep -E "AXButton" | awk '{print}' | grep -E " [0-9]+,([0-9]|1[0-9]|2[0-5]) " | head -12
B=$(./probe tree Margin | grep -E "AXButton|AXCheckBox" | grep -iE "sidebar" | grep -E " [0-9]+,([0-9]|1[0-9]|2[0-5]) " | head -1); echo "its button: $B"
P=$(echo "$B" | sed -E 's/.* ([0-9]+),([0-9]+) ([0-9]+)x([0-9]+)$/\1 \2 \3 \4/'); set -- $P; ./probe at $(($1+$3/2)) $(($2+$4/2 > 27 ? 27 : $2+$4/2)); sleep 1.5; shot g-clicked; ./probe tree Margin | grep -ciE "AXButton"; ./probe at $(($1+$3/2)) $(($2+$4/2 > 27 ? 27 : $2+$4/2)); sleep 1.5; shot g-clicked-again
echo "##### 8 an app, and a page"; ./probe point 960 600; ./probe hot 17 cmd; sleep 2; ./probe type "TextEdit"; sleep 2; shot h-palette; ./probe key 36; sleep 9; look h-app; ./probe words TextEdit | head -5; ./probe press TextEdit AXButton "New Document"; sleep 4; look h-doc
bars h
./probe hot 17 cmd; sleep 2; ./probe type "example.com"; sleep 2; ./probe key 36; sleep 9; look h-page; bars i
echo "##### 9 to the other Desktop and back"; ./probe hot 123 ctrl; sleep 0.25; shot j-between; sleep 2; look j-away 8; ./probe pixel 30 4 960 4 1000 4; ./probe hot 124 ctrl; sleep 2.5; look j-back 8; ./probe pixel 30 4 960 4 1000 4
open -a "Mission Control"; sleep 2; shot k-mission; ./probe key 53; sleep 2; shot k-after
echo "##### 10 ended by force"; whole 2; pkill -9 -x Margin; sleep 2; look l-killed 8; ./probe pixel 30 4 960 4 1000 4; sleep 6; hear 20s 6
