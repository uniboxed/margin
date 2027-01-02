. trial/helpers.sh
(screencapture -v -V 240 -x out/film.mov > film.log 2>&1 &) ; sleep 2
. trial/steps22.sh
mark "the page's own windows"; ./probe tree Safari | grep -E "AXWindow|AXToolbar|AXTabGroup" | head; 
mark "a search"; go "weather tomorrow" 10; look b-search 14; go "best pizza in rome" 10; look c-search 14; go "www.iana.org" 8; look d-page 14
./probe tree Safari | grep -E "AXWindow|AXToolbar|AXTabGroup" | head
mark "the menu bar"; bars e
mark over; hear 6m 300 | grep -iE "toolbar|lift|top|strip|out of sight|hides|setup" | tail -40
for i in $(seq 1 30); do pgrep -x screencapture >/dev/null || break; sleep 3; done; cat film.log; whole setup; grep " E  " out/log-setup.txt | cut -c12-23,70-330 | tail; ls -la out
