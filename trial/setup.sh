. trial/helpers.sh
(screencapture -v -V 300 -x out/film.mov > film.log 2>&1 &) ; sleep 2
. trial/steps22.sh
at() { sleep "$1"; echo "   $2: $(./probe order x 20 | grep -E 'Safari #' | head -1)"; }
mark "a search"; go "weather tomorrow" 3; at 0 "3 s on"; at 5 "8 s on"; look b-search 9
n=0; for q in "best pizza in rome" "www.iana.org" "how tall is mont blanc" "www.wikipedia.org" "train times" "www.apple.com"; do n=$((n+1)); mark "$q"; go "$q" 2; at 0 "2 s on"; at 4 "6 s on"; done; shot c-last
mark "its tabs closed again"; for k in 1 2 3 4 5 6 7; do ./probe hot 13 cmd; sleep 1.5; done; at 1 "one left"; go "www.iana.org" 3; at 0 "a second again, 3 s on"; at 5 "8 s on"; shot d-page
mark "the menu bar"; bars e
mark over; whole setup; grep -E "line|above its page|covered|once more|pulled" out/log-setup.txt | cut -c12-23,70-400
for i in $(seq 1 30); do pgrep -x screencapture >/dev/null || break; sleep 3; done; cat film.log; grep " E  " out/log-setup.txt | cut -c12-23,70-330 | tail; ls out
