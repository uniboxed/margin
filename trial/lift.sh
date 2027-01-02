git clone -q --depth 1 -b fix/chrome-wakes-margin "https://github.com/$GITHUB_REPOSITORY" code; cp code/app/platforms/macos/shell/PageLift.swift trial/PageLift.swift; cp trial/lift.swift trial/main.swift
swiftc -swift-version 5 -O trial/PageLift.swift trial/main.swift -o lift || exit 1
ps -Ao pcpu,comm | sort -rn | head -5
perl -e 'alarm 200; exec @ARGV' ./lift; pkill -x Safari; sleep 3; perl -e 'alarm 200; exec @ARGV' ./lift patient; screencapture -x out/end.png
