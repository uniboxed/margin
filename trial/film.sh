. trial/helpers.sh
(screencapture -v -V 210 -x out/film.mov > film.log 2>&1 &) ; sleep 2
. trial/steps.sh
mark "a search"; ./probe hot 17 cmd; sleep 2; ./probe type "weather tomorrow"; sleep 2; ./probe key 36; sleep 12; look b-search 14
mark "another"; ./probe hot 17 cmd; sleep 2; ./probe type "www.iana.org"; sleep 2; ./probe key 36; sleep 10; look c-page 14
for p in "512 0" "512 400"; do ./probe point $p; sleep 2; done; shot d-after
mark over; sleep 30; for i in $(seq 1 20); do pgrep -x screencapture >/dev/null || break; sleep 3; done; cat film.log; ls -la out; whole film
