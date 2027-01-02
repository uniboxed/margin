. trial/helpers.sh
. trial/steps.sh
echo "##### Safari $(defaults read /Applications/Safari.app/Contents/Info CFBundleShortVersionString)"; for n in 3 4; do echo "-- menu $n"; ./probe menu $n | cut -c1-150; done
echo "-- its saved words"; defaults read com.apple.Safari 2>/dev/null | grep -iE "toolbar|tabbar|compact|standalone" | cut -c1-160 | head -30
ps -axo command | grep "[S]afari.app/Contents/MacOS/Safari" | tr ' ' '\n' | grep -E "^-" | cut -c1-120 | head -20
bar() { echo "== $1: $(./probe tree Safari | grep -c AXToolbar) toolbars"; ./probe order Safari 30 | grep "Safari #"; shot "$1"; }
bar 1-as-is
./probe menuof com.apple.Safari 1 "Settings" press; sleep 3; ./probe settings | cut -c1-150 | head -60
for n in 1 2; do ./probe pane $n; sleep 2; ./probe settings | grep -iE "compact|separate|tab" | cut -c1-170 | head -20; done; shot 2-settings
./probe press Safari AXCheckBox CompactTabBarLayoutCheckBox; sleep 2; bar 3-compact-pressed
./probe press Safari AXCheckBox CompactTabBarLayoutCheckBox; sleep 2; bar 4-pressed-back
./probe closesettings; sleep 2; bar 5-closed
defaults read com.apple.Safari 2>/dev/null | grep -iE "toolbar|tabbar|compact|standalone" | cut -c1-160 | head -30
whole bar
