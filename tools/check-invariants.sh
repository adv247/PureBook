#!/usr/bin/env bash
# PureBook's own features that an upstream (Faceboost) merge must never remove: the link privacy rules
# (tracking and affiliate parameters of Lazada, Shopee, TikTok, Facebook...; short links opened at their
# real address), the update source and the PureBook icon. Prints ok / FAIL per item, exits 1 on any FAIL.
# It catches rules or scripts that disappeared; it does not prove that every way of opening a link still
# goes through LinkResolver.kt (the unit tests LinkCleanTest and tests/js/link_privacy.test.js cover the rules).
# Searches are fixed strings written the way the sources spell them (a dot is written \. in the regexes).
set -u
fail=0

check() {
    local desc="$1"; shift
    if "$@" >/dev/null 2>&1; then echo "ok   $desc"; else echo "FAIL $desc"; fail=1; fi
}
has() { grep -qF -- "$1" "$2"; }

RAW=app/src/main/res/raw
LR=$(find app/src/main -name LinkResolver.kt | head -n 1)
VM=$(find app/src/main -name MainViewModel.kt | head -n 1)

check "link_privacy.js exists" test -f "$RAW/link_privacy.js"
for token in 'smtt' 'sp_atk' 'laz_trackid' 'shope\.ee' 'lzd\.co' 'facebook\.com'; do
    check "link_privacy.js knows $token" has "$token" "$RAW/link_privacy.js"
done

check "LinkResolver.kt exists" test -n "$LR"
if [ -n "$LR" ]; then
    for token in 'smtt' 'laz_trackid' 'shope\.ee' 'lzd\.co' 'vt\.tiktok\.com'; do
        check "LinkResolver.kt knows $token" has "$token" "$LR"
    done
fi

check "MainViewModel.kt exists" test -n "$VM"
if [ -n "$VM" ]; then
    check "MainViewModel.kt loads link_privacy.js" has "R.raw.link_privacy" "$VM"
fi

check "update check reads adv247/PureBook releases" grep -rqF "repos/adv247/PureBook/releases/latest" app/src/main
check "launcher icon is the PureBook logo" has "ic_purebook_foreground" app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml

check "JS link test exists" test -f tests/js/link_privacy.test.js
check "Kotlin link test exists" test -n "$(find app/src/test -name LinkCleanTest.kt | head -n 1)"

exit "$fail"
