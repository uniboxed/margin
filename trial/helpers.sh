DB="/Library/Application Support/com.apple.TCC/TCC.db"
shot() { screencapture -x "out/$1.png"; }
till() { n=$1; shift; for i in $(seq 1 "$n"); do "$@" > .o 2>&1 && { cat .o; echo "   (after ${i} tries)"; return 0; }; sleep 1; done; cat .o | head -3; echo "   NOT in ${n} s"; return 1; }
steps() { ./probe tree Margin | grep -E "AXButton|AXCheckBox|AXStaticText" | grep -iE "Margin in Safari|every website|place windows|quit safari|compact|tabs with|things? to allow|all set|start browsing|skip|later|done|setup" | cut -c1-170 | sort -u | head -30; }
top() { ./probe order "$1" ${2:-14} | grep -vE "Notification|Backstop"; }
look() { echo "=== $1"; top "$1"; shot "$1"; }
row() { ./probe press Margin AXButton "$2" >/dev/null 2>&1 && { echo "--- pressed “$2”"; return 0; }; ./probe press Margin AXButton "$1"; sleep 1; echo "--- press “$2”"; ./probe press Margin AXButton "$2" || ./probe tree Margin | grep AXButton | cut -c1-110 | head -24; }
hear() { log show --last "$1" --info --style compact --predicate 'process == "Margin" AND subsystem == "com.unibox.margin"' | cut -c12-23,70-330 | tail -${2:-24}; }
whole() { log show --last 15m --info --debug --style compact --predicate 'process == "Margin" AND subsystem == "com.unibox.margin"' > "out/log-$1.txt"; }
allow() { sudo sqlite3 "$DB" "CREATE TEMP TABLE t AS SELECT * FROM access WHERE service='kTCCServiceAccessibility' AND client LIKE '%bash' LIMIT 1; UPDATE t SET client='com.unibox.margin', client_type=0, csreq=NULL; INSERT OR REPLACE INTO access SELECT * FROM t;"; sudo pkill tccd; }
spaces() { defaults read com.apple.spaces SpacesDisplayConfiguration 2>/dev/null | grep -cE "^ *uuid = " ; }
bars() { # the menu bar down at the top edge, and away
  ./probe point 960 500; sleep 1; echo "--- away"; ./probe pixel 30 4 960 4 1000 4 30 28 960 28 960 34; shot "$1-bar-away"
  ./probe point 960 0; sleep 1.5; echo "--- at the top edge"; ./probe pixel 30 4 960 4 1000 4 30 28 960 28 960 34; shot "$1-bar-down"
  ./probe point 960 500; sleep 1.2; echo "--- away again"; ./probe pixel 30 4 960 4 1000 4; }
