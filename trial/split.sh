. trial/helpers.sh
. trial/steps22.sh
B='example|iana|internet|pane|split'
butt() { ./probe words Margin | grep -iE "$B" | sed 's/^/   /' | head -40; }
mark "a second page beside it"; for m in 1 2 3 4 5 6; do ./probe menuof com.unibox.margin $m "Add Split View" press | grep . && break; done; sleep 3; shot p0-add; ./probe type "www.iana.org"; sleep 2; ./probe key 36; sleep 10; look p1-split 14; butt
mark "its row in the sidebar"; ./probe tree Margin | grep -iE "$B" | head -40
mark "the cross"; ./probe tree Margin | grep AXButton | grep -iE "close|remove" | head
read X Y <<< "$(./probe tree Margin | grep -iE "AX(Row|Link|Button|Group|RadioButton|StaticText)" | grep -iE "iana|internet" | grep -vE "AXWebArea" | awk 'match($0,/ [0-9]+,[0-9]+ [0-9]+x[0-9]+$/){print substr($0,RSTART+1)}' | awk -F'[, x]' '$1<300{printf "%d %d\n",$1+$3/2,$2+$4/2; exit}')"; echo "row at $X $Y"
./probe point ${X:-80} ${Y:-200}; sleep 1; shot p2-hover; ./probe tree Margin | grep AXButton | grep -iE "close|remove|$B" | head
mark "pressed"; ./probe mouse Margin AXButton "Close Split Pane"; sleep 0.3; ./probe point 600 600; sleep 3; look p3-after 14; butt
mark "the other tab is still there"; ./probe press Margin AXButton "Example Domain"; sleep 4; look p4-example 10; ./probe press Margin AXButton "Internet Assigned"; sleep 4; look p5-iana 10
whole split; grep -E "line|above its page|covered|once more|pulled|split" out/log-split.txt | cut -c12-23,70-400 | tail -40
