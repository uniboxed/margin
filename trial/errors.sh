. trial/helpers.sh
. trial/steps22.sh
d() { defaults read com.unibox.margin 2>/dev/null | grep -E "MarginErr|MarginCrash" -A6 | head -40; }
mark "what waits"; d
mark "warnings alone ask nothing"; osascript -e 'quit app "Margin"'; sleep 4; defaults write com.unibox.margin MarginErrorsSince -date "2026-12-30 12:00:00 +0000"; open /Applications/Margin.app; sleep 75; ./probe words Margin | grep -i "Something went wrong" && echo "ASKED (it shouldn't)" || echo "not asked"; d
mark "a crash"; kill -SEGV "$(osascript -e 'tell application "System Events" to unix id of process "Margin"')"; sleep 20; ls ~/Library/Logs/DiagnosticReports | grep -i margin
defaults write com.unibox.margin MarginErrorsSince -date "2026-12-30 12:00:00 +0000"; pkill -x UserNotificationCenter; open /Applications/Margin.app; sleep 20; d
mark "the question"; asked() { ./probe words Margin | grep -i "Something went wrong"; }; till 90 asked; look q1-question 10; ./probe words Margin | grep -iE "send|nothing about" | head
./probe press Margin AXButton "Send"; sleep 6; d; shot q2-sent
hear 4m 200 | grep -iE "error|report|sent" | tail
mark "Settings"; ./probe hot 43 cmd; sleep 5; shot q3-settings; ./probe words Margin | grep -iE "error" | head
whole errors
