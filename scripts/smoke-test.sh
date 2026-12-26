#!/usr/bin/env bash
# Drives the real APK on an emulator: bank SMS while the app is closed -> notification -> add the
# expense -> restart -> update in place -> still there. Usage: smoke-test.sh app.apk   (CI: build.yml)
set -uo pipefail
APK=$1 PKG=com.splittrip.app OUT=smoke
mkdir -p $OUT

step() { echo "== $*"; }
shot() { adb exec-out screencap -p > "$OUT/$1.png"; }
fail() { echo "::error::$*"; shot failed; adb logcat -d > $OUT/logcat.txt; adb shell dumpsys notification --noredact > $OUT/notifications.txt; exit 1; }
dump() { adb exec-out uiautomator dump /dev/tty 2>/dev/null > $OUT/ui.xml; }
# see "text" [seconds]: wait until it is on screen
see() { local end=$((SECONDS + ${2:-60})); while ((SECONDS < end)); do dump; grep -qF -- "$1" $OUT/ui.xml && return 0; sleep 2; done; fail "'$1' is not on screen"; }
# tap "text": the last element with exactly this text or description
tap() { see "$1"; local xy; xy=$(python3 - "$1" $OUT/ui.xml <<'PY'
import re, sys, html
hit = None
for node in re.findall(r"<node [^>]*>", open(sys.argv[2], encoding="utf8").read()):
    a = {k: html.unescape(v) for k, v in re.findall(r'([\w-]+)="([^"]*)"', node)}
    if sys.argv[1] in (a.get("text"), a.get("content-desc")):
        x1, y1, x2, y2 = map(int, re.findall(r"\d+", a["bounds"]))
        if x2 > x1 and y2 > y1: hit = ((x1 + x2) // 2, (y1 + y2) // 2)
print(*hit if hit else ())
PY
); [ -n "$xy" ] || fail "can't tap '$1'"; adb shell input tap $xy; sleep 2; }
front() { adb shell dumpsys activity activities | grep -E "(topResumedActivity|mResumedActivity)" | grep -q $PKG; }
open() { adb shell am start -W -n $PKG/.MainActivity >/dev/null; }

step "let the emulator settle"
adb shell settings put global hide_error_dialogs 1 # about other apps; a crash of ours is caught at the end
for _ in $(seq 30); do adb shell uptime | awk -F'load average: ' '{split($2,l,","); exit !(l[1]<4)}' && break; sleep 3; done

step "install and first start"
adb install "$APK" || fail "install"
adb shell pm grant $PKG android.permission.RECEIVE_SMS
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS
adb shell cmd notification allow_listener $PKG/$PKG.PaymentNotificationListener
adb logcat -c
open; see "Personal" 90; shot 1-first-start

step "back button: other tab -> dashboard -> leaves the app"
tap "Lending"; adb shell input keyevent BACK; sleep 2; front || fail "Back left the app instead of going back a screen"
adb shell input keyevent BACK; sleep 2; front && fail "Back on the first screen did not leave the app"

step "bank SMS while the app is closed"
adb shell am kill $PKG; sleep 2
adb emu sms send 567676 "Sent Rs.250.00 From HDFC Bank A/C *1234 To SWIGGY On 26/12/26 Ref 123456789012 Not You? Call 18002586161/SMS BLOCK UPI to 7308080808"
adb emu sms send 567676 "123456 is your OTP for payment of Rs.999. Do not share."
for _ in $(seq 20); do adb shell dumpsys notification --noredact | grep -q "250 paid to SWIGGY" && break; sleep 2; done
adb shell dumpsys notification --noredact | grep "250 paid to SWIGGY" || fail "no notification for the bank SMS"
adb shell dumpsys notification --noredact | grep -q "999 paid" && fail "the OTP was taken for a payment"
adb shell cmd statusbar expand-notifications; sleep 2; shot 2-notification; adb shell cmd statusbar collapse

step "add it from the prompt"
open; see "Add ₹250"; grep -q "more waiting" $OUT/ui.xml && fail "one payment was queued twice"; shot 3-prompt
tap "Add expense"; see "SWIGGY"; shot 4-added

step "prompt appears while the app is open; Back keeps the payment for later"
adb emu sms send 567676 "Rs.450 spent on HDFC Bank Card x1234 at BIG BAZAAR on 2026-12-26:10:11:12. Not You? Call 18002586161"
see "Add ₹450"; adb shell input keyevent BACK; sleep 2; front || fail "Back closed the app instead of the prompt"

step "restart, then update over the top: data is still there"
adb shell am force-stop $PKG; open; see "Add ₹450"; tap "Not an expense"; see "SWIGGY"
adb install -r "$APK" || fail "update in place"
open; see "SWIGGY"; shot 5-after-update
adb logcat -d | grep -E "FATAL EXCEPTION|StoreDb" -A5 && fail "crash or database error in the log"
echo "== all passed"
