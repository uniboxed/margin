clang -fobjc-arc -framework Cocoa -framework CoreGraphics trial/vd.m -o vd && swiftc -swift-version 5 -O trial/screens.swift -o screens || exit 1
./vd > vd.txt 2>&1 & sleep 4; cat vd.txt
. trial/helpers.sh
. trial/steps22.sh
mark "the Desktop to the other display"; perl -e 'alarm 150; exec @ARGV' ./screens
mark "a page there"; go "www.iana.org" 9; top there 14; screencapture -x out/x-1.png out/x-2.png
hear 6m 400 | grep -iE "desktop|display|cover" | tail -60; whole screens; grep " E  " out/log-screens.txt | cut -c12-23,70-330 | tail; ls ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -i margin
