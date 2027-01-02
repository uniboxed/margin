clang -fobjc-arc -framework Cocoa -framework CoreGraphics trial/vd.m -o vd && swiftc -swift-version 5 -O trial/two.swift -o two && swiftc -swift-version 5 trial/win.swift -o win || exit 1
./vd > vd.txt 2>&1 & sleep 4; cat vd.txt
defaults read com.apple.spaces spans-displays 2>/dev/null
pkill -x "System Settings"; osascript -e 'tell application "TextEdit" to make new document' > /dev/null 2>&1
perl -e 'alarm 300; exec @ARGV' ./two
