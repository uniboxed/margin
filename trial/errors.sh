. trial/helpers.sh
. trial/steps22.sh
d() { defaults read com.unibox.margin 2>/dev/null | grep -E "MarginErr|MarginCrash" -A8 | grep -vE "Dock|DefaultBrowser" | head -40; }
pid() { osascript -e 'tell application "System Events" to unix id of process "Margin"'; }
mark "what waits"; d; P1=$(pid); echo "Margin is $P1"
mark "warnings alone ask nothing"; pkill -x Margin; sleep 4; defaults write com.unibox.margin MarginErrorsSince -date "2026-12-30 12:00:00 +0000"; open /Applications/Margin.app; sleep 78; P2=$(pid); echo "Margin is $P2 by now"; ./probe words Margin | grep -i "Something went wrong" && echo "ASKED (it shouldn't)" || echo "not asked"; d
mark "a crash"; kill -SEGV "$P2"; R=; for i in $(seq 1 80); do R=$(ls ~/Library/Logs/DiagnosticReports /Library/Logs/DiagnosticReports 2>/dev/null | grep -i "^margin"); [ -n "$R" ] && break; sleep 1; done; echo "after $i s: $R"; ls -la ~/Library/Logs/DiagnosticReports /Library/Logs/DiagnosticReports | tail -12
F=$(ls -t ~/Library/Logs/DiagnosticReports/Margin-* 2>/dev/null | head -1); [ -n "$F" ] && head -1 "$F" | cut -c1-500
sleep 3; open /Applications/Margin.app; sleep 20; echo "Margin is $(pid)"; d
mark "the question"; asked() { ./probe words Margin | grep -i "Something went wrong"; }; till 80 asked; look q1-question 10
./probe press Margin AXButton "Send"; sleep 7; d; shot q2-sent; hear 4m 200 | grep -iE "error|report|sent" | tail
mark "Settings"; ./probe hot 43 cmd; sleep 5; shot q3-settings; ./probe words Margin | grep -iE "error" | head
