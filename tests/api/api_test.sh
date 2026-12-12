#!/bin/sh
set -eu
B=${BASE_URL:-http://127.0.0.1:8080}
J=/tmp/jar
TODAY=$(date -u +%F)
OLD=$(date -u -d "@$(( $(date +%s) - 5*86400 ))" +%F)
fail() { echo "FAIL: $*"; exit 1; }
post() { curl -sS -b $J -c $J -H 'Content-Type: application/json' -o /tmp/out -w '%{http_code}' -X POST "$B/api/progress-tree" -d "$1"; }

code=$(curl -sS -o /dev/null -w '%{http_code} %{redirect_url}' $B/); echo "GET / signed out: $code"; case "$code" in "302 "*/welcome) ;; *) fail "home redirect";; esac
# The intro is only for the first visit: the redirect above sets a cookie, and
# with it a signed-out home page visit goes straight to sign-in.
curl -sS -D - -o /dev/null $B/ | grep -qi '^set-cookie: osiris_intro_seen=1' || fail "intro cookie"
code=$(curl -sS -o /dev/null -w '%{http_code} %{redirect_url}' -b 'osiris_intro_seen=1' $B/); case "$code" in "302 "*/login) ;; *) fail "returning visitor redirect $code";; esac
code=$(curl -sS -o /dev/null -w '%{http_code} %{redirect_url}' $B/other.html); case "$code" in "302 "*/login) ;; *) fail "other redirect $code";; esac
[ "$(curl -sS -o /dev/null -w '%{http_code}' $B/welcome)" = 200 ] || fail welcome
[ "$(curl -sS -o /dev/null -w "%{http_code}" $B/login)" = 200 ] || fail login
[ "$(curl -sS -o /dev/null -w '%{http_code}' $B/sw.js)" = 200 ] || fail sw
[ "$(curl -sS -o /dev/null -w '%{http_code}' $B/icons/icon-192.png)" = 200 ] || fail icon
[ "$(curl -sS -o /dev/null -w '%{http_code}' $B/offline.html)" = 200 ] || fail "offline screen must load without a session"
[ "$(curl -sS -o /dev/null -w "%{http_code}" $B/js/main.js)" = 200 ] || fail "scripts"
[ "$(curl -sS -o /dev/null -w "%{http_code}" $B/css/base.css)" = 200 ] || fail "styles"
curl -sS -I $B/manifest.webmanifest | grep -qi 'content-type: application/manifest+json' || fail manifest
# Browsers refuse styles and service workers sent with the wrong type.
for check in "/css/base.css text/css" "/js/main.js application/javascript" "/sw.js application/javascript" "/icons/icon-192.png image/png" "/welcome text/html"; do
    set -- $check
    curl -sS -I "$B$1" | grep -qi "^content-type: $2" || fail "content type of $1 should be $2"
done
echo "public pages ok"

# Password rules for new accounts: 8 to 50 characters and at least one number.
signup() { curl -sS -o /tmp/out -w '%{http_code}' -H 'Content-Type: application/json' -X POST $B/api/auth/signup -d "{\"email\":\"$1\",\"password\":\"$2\",\"birthYear\":2000,\"birthMonth\":1,\"acceptTerms\":true}"; }
[ "$(signup short@test.se abcdef1)" = 400 ] || fail "7 characters should be refused"
[ "$(signup nonum@test.se abcdefgh)" = 400 ] || fail "a password without a number should be refused"
[ "$(signup long@test.se "$(printf 'a%.0s' $(seq 50))1")" = 400 ] || fail "51 characters should be refused"
# 20 emoji are 20 characters but 80 bytes, more than bcrypt can use.
[ "$(signup emoji@test.se "1$(printf '\360\237\214\261%.0s' $(seq 20))")" = 400 ] || fail "over 72 bytes should be refused"
[ "$(signup eight@test.se abcdefg1)" = 201 ] || { cat /tmp/out; fail "8 characters with a number should work"; }
[ "$(signup fifty@test.se "$(printf 'a%.0s' $(seq 49))1")" = 201 ] || { cat /tmp/out; fail "50 characters should work"; }
# Someone who signed up under older rules (no number) can still sign in.
psql -q -v ON_ERROR_STOP=1 -c "INSERT INTO auth_users (email, password_hash) VALUES ('old@test.se', crypt('an old password without digits', gen_salt('bf', 4)))"
code=$(curl -sS -o /tmp/out -w '%{http_code}' -H 'Content-Type: application/json' -X POST $B/api/auth/login -d '{"email":"old@test.se","password":"an old password without digits"}')
[ "$code" = 200 ] || { cat /tmp/out; fail "old password should still sign in ($code)"; }
echo "password rules ok"

# A brand-new account starts the goal interview: the first question must be
# saved and sent back (an empty "[]" history once failed to match here).
NJ=/tmp/newjar
curl -sS -c $NJ -o /dev/null -H 'Content-Type: application/json' -X POST $B/api/auth/signup -d '{"email":"first@test.se","password":"firstgoal123","birthYear":2000,"birthMonth":1,"acceptTerms":true}'
# These tests use the AI coach, which needs the user's OK (lua/osiris/consent.lua).
psql -q -c "UPDATE auth_users SET ai_consent_at = now() WHERE ai_consent_at IS NULL"
code=$(curl -sS -b $NJ -o /tmp/out -w '%{http_code}' -H 'Content-Type: application/json' -X POST $B/api/progress-tree -d '{"action":"begin"}')
[ "$code" = 200 ] || { cat /tmp/out; fail "begin $code"; }
jq -e '(.tree.conversation | length) == 1 and (.tree.conversation[0].choices | length) == 6' /tmp/out >/dev/null || { cat /tmp/out; fail "first interview question missing for a new account"; }
# Later checks count unfinished interviews across all accounts.
psql -q -c "DELETE FROM user_progress_trees WHERE user_id = (SELECT id FROM auth_users WHERE email='first@test.se')"
echo "first goal interview ok"

code=$(curl -sS -c $J -o /tmp/out -w '%{http_code}' -H 'Content-Type: application/json' -X POST $B/api/auth/signup -d '{"email":"t@test.se","password":"averylongpassword1","birthYear":2000,"birthMonth":1,"acceptTerms":true}')
# These tests use the AI coach, which needs the user's OK (lua/osiris/consent.lua).
psql -q -c "UPDATE auth_users SET ai_consent_at = now() WHERE ai_consent_at IS NULL"
[ "$code" = 201 ] || { cat /tmp/out; fail "signup $code"; }
psql -q -v ON_ERROR_STOP=1 -c "INSERT INTO user_progress_trees (user_id, tree_data, completed_count, is_active) SELECT id, '{\"goal\":\"G\",\"area\":\"Health\",\"summary\":\"s\",\"steps\":[{\"title\":\"s1\",\"description\":\"d\",\"why\":\"w\"},{\"title\":\"s2\",\"description\":\"d\",\"why\":\"w\",\"how\":[\"a\",\"b\"]},{\"title\":\"s3\",\"description\":\"d\",\"why\":\"w\"}]}', 0, true FROM auth_users WHERE email='t@test.se'"

curl -sS -b $J -o /tmp/out $B/api/progress-tree
jq -e '.reminders_key | startswith("B") and length == 87' /tmp/out >/dev/null || fail "reminders_key"
jq -e '.tree.exists and (.tree.checkins | length == 0)' /tmp/out >/dev/null || fail "initial tree"
echo "GET tree ok"

[ "$(post "{\"action\":\"checkin\",\"day\":\"$OLD\",\"note\":\"late\"}")" = 400 ] || fail "old day accepted"
[ "$(post "{\"action\":\"checkin\",\"day\":\"$TODAY\",\"note\":\"   \"}")" = 400 ] || fail "blank note accepted"
[ "$(post "{\"action\":\"checkin\",\"day\":\"2026-02-31\",\"note\":\"x\"}")" = 400 ] || fail "impossible date accepted"
[ "$(post "{\"action\":\"checkin\",\"day\":\"$TODAY\",\"note\":\"ran 2 km\"}")" = 200 ] || { cat /tmp/out; fail checkin; }
jq -e --arg d "$TODAY" '.tree.checkins[0] == {"day":$d,"note":"ran 2 km"}' /tmp/out >/dev/null || { cat /tmp/out; fail "checkin saved"; }
echo "checkin ok"

# "What did you do?": a step needs a line about what was done. A missing
# or vague line is turned away before the AI is asked; here the AI isn't
# configured, so any real line passes (the coach never blocks on an outage).
[ "$(post "{\"action\":\"complete\",\"expectedStep\":0,\"day\":\"$TODAY\"}")" = 400 ] || { cat /tmp/out; fail "complete without proof"; }
jq -e '.proof_required == true' /tmp/out >/dev/null || { cat /tmp/out; fail "proof_required"; }
[ "$(post "{\"action\":\"complete\",\"expectedStep\":0,\"day\":\"$TODAY\",\"proof\":\"Done!\"}")" = 422 ] || { cat /tmp/out; fail "vague proof accepted"; }
jq -e '.proof_rejected == true and (.error | length > 0)' /tmp/out >/dev/null || { cat /tmp/out; fail "proof_rejected"; }
[ "$(post "{\"action\":\"complete\",\"expectedStep\":0,\"day\":\"$TODAY\",\"proof\":\"  ran  around the park \"}")" = 200 ] || { cat /tmp/out; fail complete; }
jq -e '.tree.completed_count == 1 and (.tree.completed[0].completed_at | test("Z$")) and .tree.checkins[0].note == "ran 2 km"' /tmp/out >/dev/null || { cat /tmp/out; fail "complete payload"; }
jq -e '.tree.completed[0].proof == "ran around the park" and .tree.goals[0].completed[0].proof == "ran around the park"' /tmp/out >/dev/null || { cat /tmp/out; fail "proof saved"; }
echo "complete ok (date saved, own check-in kept)"

[ "$(post '{"action":"step_guide","expectedStep":1}')" = 200 ] || { cat /tmp/out; fail "guide cached"; }
jq -e '.tree.current_step.how == ["a","b"]' /tmp/out >/dev/null || fail "guide how"
echo "step guide (saved how-to) ok"

[ "$(post "{\"action\":\"undo_step\",\"expectedStep\":5,\"day\":\"$TODAY\"}")" = 409 ] || fail "stale undo"
[ "$(post "{\"action\":\"undo_step\",\"expectedStep\":1,\"day\":\"$TODAY\"}")" = 200 ] || { cat /tmp/out; fail undo; }
jq -e '.tree.completed_count == 0 and .tree.checkins[0].note == "ran 2 km"' /tmp/out >/dev/null || { cat /tmp/out; fail "undo payload"; }
[ "$(psql -tAc 'SELECT count(*) FROM step_completions')" = 0 ] || fail "undo date"
echo "undo ok"

# ---- Topaz orbs: one per daily task, opened for 20-100 topaz, spent on streak freezes ----
# Check-in, finish a step, undo it, check in again: still only one orb today.
[ "$(post "{\"action\":\"checkin\",\"day\":\"$TODAY\",\"note\":\"ran 2 km\"}")" = 200 ] || fail "check in again"
jq -e '.tree.topaz.balance == 0 and .tree.topaz.freeze_price == 400 and (.tree.topaz.purchases | length == 0) and (.tree.topaz.orbs | length == 1) and (.tree.topaz.orbs[0] | has("amount") | not)' /tmp/out >/dev/null || { cat /tmp/out; fail "one closed orb a day, amount hidden"; }
ORB=$(jq -r '.tree.topaz.orbs[0].id' /tmp/out)
INSIDE=$(psql -tAc "SELECT amount FROM topaz_orbs WHERE id = $ORB")
[ "$INSIDE" -ge 20 ] && [ "$INSIDE" -le 100 ] && [ $((INSIDE % 5)) = 0 ] || fail "orb amount $INSIDE"
[ "$(psql -tAc "SELECT count(*) FROM topaz_orbs WHERE amount < 20 OR amount > 100 OR amount % 5 <> 0")" = 0 ] || fail "orb amounts"
[ "$(post '{"action":"open_orb","orbId":"nope"}')" = 400 ] || fail "open needs an orb id"
[ "$(post "{\"action\":\"open_orb\",\"orbId\":\"$ORB\"}")" = 200 ] || { cat /tmp/out; fail "open orb"; }
jq -e --argjson a "$INSIDE" '.amount == $a and .topaz.balance == $a and (.topaz.orbs | length == 0) and .topaz.recent_orbs[0].opened == true and .topaz.recent_orbs[0].amount == $a' /tmp/out >/dev/null || { cat /tmp/out; fail "orb paid its amount"; }
[ "$(post "{\"action\":\"open_orb\",\"orbId\":\"$ORB\"}")" = 409 ] || { cat /tmp/out; fail "an orb opens once"; }
[ "$(psql -tAc "SELECT balance FROM topaz_wallets")" = "$INSIDE" ] || fail "paid once"
# The orb system can't be re-rolled: amounts never change once drawn.
[ "$(psql -tAc "SELECT amount FROM topaz_orbs WHERE id = $ORB")" = "$INSIDE" ] || fail "amount kept"
[ "$(post "{\"action\":\"buy_freeze\",\"day\":\"$TODAY\"}")" = 409 ] || { cat /tmp/out; fail "can't buy without topaz"; }
[ "$(post '{"action":"buy_freeze","day":"nope"}')" = 400 ] || fail "buy needs a date"
psql -q -c "UPDATE topaz_wallets SET balance = 1300"
[ "$(post "{\"action\":\"buy_freeze\",\"day\":\"$OLD\"}")" = 409 ] || { cat /tmp/out; fail "old day purchase"; }
[ "$(post "{\"action\":\"buy_freeze\",\"day\":\"$TODAY\"}")" = 200 ] || { cat /tmp/out; fail "buy freeze"; }
jq -e --arg d "$TODAY" '.tree.topaz.balance == 900 and .tree.topaz.purchases == [$d]' /tmp/out >/dev/null || { cat /tmp/out; fail "freeze bought"; }
post "{\"action\":\"buy_freeze\",\"day\":\"$TODAY\"}" >/dev/null
[ "$(post "{\"action\":\"buy_freeze\",\"day\":\"$TODAY\"}")" = 200 ] || { cat /tmp/out; fail "third freeze"; }
[ "$(post "{\"action\":\"buy_freeze\",\"day\":\"$TODAY\"}")" = 409 ] || { cat /tmp/out; fail "only 3 bought freezes"; }
[ "$(psql -tAc "SELECT balance FROM topaz_wallets") $(psql -tAc "SELECT count(*) FROM freeze_purchases")" = "100 3" ] || fail "full slots cost nothing"
echo "topaz orbs and freezes ok"

[ "$(post '{"action":"step_guide","expectedStep":0}')" = 502 ] || { cat /tmp/out; fail "guide without AI should be 502/503"; }
echo "step guide without AI fails cleanly: $(jq -r .error /tmp/out)"

SUB='{"endpoint":"https://fcm.googleapis.com/fcm/send/abc","keys":{"p256dh":"BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM","auth":"tBHItJI5svbpez7KI4CCXg"}}'
[ "$(post "{\"action\":\"reminder_subscribe\",\"subscription\":$SUB,\"timezone\":\"Europe/Stockholm\",\"hour\":20}")" = 200 ] || { cat /tmp/out; fail subscribe; }
[ "$(post "{\"action\":\"reminder_subscribe\",\"subscription\":$SUB,\"timezone\":\"Nowhere/Land\",\"hour\":20}")" = 400 ] || fail "bad tz"
[ "$(post "{\"action\":\"reminder_subscribe\",\"subscription\":$SUB,\"timezone\":\"UTC\",\"hour\":24}")" = 400 ] || fail "bad hour"
EVIL='{"endpoint":"https://evil.example.com/fcm.googleapis.com/","keys":{"p256dh":"BNcR","auth":"tBHI"}}'
[ "$(post "{\"action\":\"reminder_subscribe\",\"subscription\":$EVIL,\"timezone\":\"UTC\",\"hour\":20}")" = 400 ] || fail "evil endpoint"
[ "$(psql -tAc "SELECT timezone || ' ' || remind_hour FROM push_subscriptions")" = "Europe/Stockholm 20" ] || fail "sub row"
[ "$(post '{"action":"reminder_unsubscribe","endpoint":"https://fcm.googleapis.com/fcm/send/abc"}')" = 200 ] || fail unsubscribe
[ "$(psql -tAc 'SELECT count(*) FROM push_subscriptions')" = 0 ] || fail "unsub row"
echo "reminders ok"

# ---- Osiris Plus: free accounts get the core, Plus unlocks the rest ----
# Every lock is checked on the server (lua/osiris/plus.lua).
curl -sS -b $J -o /tmp/out $B/api/progress-tree
jq -e '.tree.plus.active == false and .tree.plus.max_goals == 3 and .tree.max_goals == 3 and .tree.plus.coach_left == 5 and .tree.plus.coach_limit == 5' /tmp/out >/dev/null || { cat /tmp/out; fail "free plan in payload"; }
WEEKDAY=$(date -u +%u)
MONDAY=$(date -u -d "@$(( $(date +%s) - (WEEKDAY - 1) * 86400 ))" +%F)
[ "$(post "{\"action\":\"weekly_review\",\"weekStart\":\"$MONDAY\",\"day\":\"$TODAY\"}")" = 403 ] || { cat /tmp/out; fail "free weekly review"; }
jq -e '.plus_required == "review"' /tmp/out >/dev/null || fail "review lock reason"
# Keep evolving: lock checked after "finish your goal first".
psql -q -c "UPDATE user_progress_trees SET completed_count = 3 WHERE user_id = (SELECT id FROM auth_users WHERE email='t@test.se')"
[ "$(post '{"action":"evolve","dream":"Run a marathon"}')" = 403 ] || { cat /tmp/out; fail "free evolve"; }
jq -e '.plus_required == "evolve"' /tmp/out >/dev/null || fail "evolve lock reason"
psql -q -c "UPDATE user_progress_trees SET completed_count = 0 WHERE user_id = (SELECT id FROM auth_users WHERE email='t@test.se')"
# Coach messages: 5 a day. A failed AI answer gives the message back.
[ "$(post '{"action":"chat","message":"hi"}')" != 403 ] || { cat /tmp/out; fail "first coach message locked"; }
[ "$(psql -tAc 'SELECT coalesce(sum(messages), 0) FROM coach_message_usage')" = 0 ] || fail "failed AI answer should not use a message"
psql -q -c "INSERT INTO coach_message_usage (user_id, day, messages) SELECT id, (now() AT TIME ZONE 'UTC')::date, 5 FROM auth_users WHERE email='t@test.se' ON CONFLICT (user_id, day) DO UPDATE SET messages = 5"
[ "$(post '{"action":"chat","message":"hi"}')" = 403 ] || { cat /tmp/out; fail "sixth coach message"; }
jq -e '.plus_required == "coach"' /tmp/out >/dev/null || fail "coach lock reason"
[ "$(post '{"action":"adjust","message":"change it"}')" = 403 ] || fail "adjust counts as a coach message"
curl -sS -b $J -o /tmp/out $B/api/progress-tree
jq -e '.tree.plus.coach_left == 0' /tmp/out >/dev/null || { cat /tmp/out; fail "coach_left 0"; }
# Goals: 3 for free. Extra goals made before the limit are kept.
psql -q -c "INSERT INTO user_progress_trees (user_id, tree_data, completed_count, is_active) SELECT id, '{\"goal\":\"Extra\",\"area\":\"Mind\",\"summary\":\"s\",\"steps\":[{\"title\":\"a\",\"description\":\"d\",\"why\":\"w\"}]}', 0, false FROM auth_users, generate_series(1, 2) WHERE email='t@test.se'"
[ "$(post '{"action":"start_new"}')" = 403 ] || { cat /tmp/out; fail "fourth goal for free"; }
jq -e '.plus_required == "goals"' /tmp/out >/dev/null || fail "goals lock reason"
[ "$(psql -tAc "SELECT count(*) FROM user_progress_trees WHERE tree_data IS NULL")" = 0 ] || fail "locked start_new left an interview row"
# "I want Plus" is remembered once.
[ "$(post '{"action":"plus_wish"}')" = 200 ] || { cat /tmp/out; fail "plus wish"; }
[ "$(post '{"action":"plus_wish"}')" = 200 ] || fail "plus wish twice"
jq -e '.plus.wished == true' /tmp/out >/dev/null || fail "wished in answer"
[ "$(psql -tAc 'SELECT count(*) FROM plus_wishes')" = 1 ] || fail "one wish row"
# With Plus everything opens up.
psql -q -c "INSERT INTO plus_members (user_id, source) SELECT id, 'gift' FROM auth_users WHERE email='t@test.se'"
curl -sS -b $J -o /tmp/out $B/api/progress-tree
jq -e '.tree.plus.active == true and .tree.max_goals == 8 and (.tree.plus | has("coach_left") | not)' /tmp/out >/dev/null || { cat /tmp/out; fail "plus payload"; }
[ "$(post '{"action":"chat","message":"hi"}')" != 403 ] || { cat /tmp/out; fail "plus coach locked"; }
psql -q -c "DELETE FROM user_progress_trees WHERE tree_data->>'goal' = 'Extra'"
echo "osiris plus ok"

# ---- Weekly review ----
WEEKDAY=$(date -u +%u)
MONDAY=$(date -u -d "@$(( $(date +%s) - (WEEKDAY - 1) * 86400 ))" +%F)
TUESDAY_OR_SUNDAY=$(date -u -d "@$(( $(date +%s) - (WEEKDAY - 1) * 86400 + 86400 ))" +%F)
[ "$(post "{\"action\":\"weekly_review\",\"weekStart\":\"$TUESDAY_OR_SUNDAY\",\"day\":\"$TODAY\"}")" = 400 ] || { cat /tmp/out; fail "review accepted a week that doesn't start on Monday"; }
[ "$(post "{\"action\":\"weekly_review\",\"weekStart\":\"$MONDAY\",\"day\":\"$TODAY\"}")" = 502 ] || { cat /tmp/out; fail "review without AI should fail cleanly"; }
psql -q -v ON_ERROR_STOP=1 -c "INSERT INTO weekly_reviews (user_id, week_start, review) SELECT id, '$MONDAY', '{\"headline\":\"Solid week\",\"went_well\":\"a\",\"watch_out\":\"b\",\"next_week\":\"c\",\"suggest_adjust\":true}' FROM auth_users WHERE email='t@test.se'"
[ "$(post "{\"action\":\"weekly_review\",\"weekStart\":\"$MONDAY\",\"day\":\"$TODAY\"}")" = 200 ] || { cat /tmp/out; fail "saved review"; }
jq -e --arg m "$MONDAY" '.tree.weekly_review.week_start == $m and .tree.weekly_review.review.headline == "Solid week" and .tree.weekly_review.review.suggest_adjust == true' /tmp/out >/dev/null || { cat /tmp/out; fail "review payload"; }
echo "weekly review ok"

# ---- Community: two users, privacy, friends, follows, feed, reactions ----
J2=/tmp/jar2
cpost() { curl -sS -b "$1" -c "$1" -H 'Content-Type: application/json' -o /tmp/out -w '%{http_code}' -X POST "$B/api/community" -d "$2"; }
cget() { curl -sS -b "$1" -o /tmp/out -w '%{http_code}' "$B/api/community?$2"; }
code=$(curl -sS -c $J2 -o /tmp/out -w '%{http_code}' -H 'Content-Type: application/json' -X POST $B/api/auth/signup -d '{"email":"friend@test.se","password":"averylongpassword2","birthYear":2000,"birthMonth":1,"acceptTerms":true}')
# These tests use the AI coach, which needs the user's OK (lua/osiris/consent.lua).
psql -q -c "UPDATE auth_users SET ai_consent_at = now() WHERE ai_consent_at IS NULL"
[ "$code" = 201 ] || { cat /tmp/out; fail "second signup $code"; }
A_ID=$(psql -tAc "SELECT id FROM auth_users WHERE email='t@test.se'")
B_ID=$(psql -tAc "SELECT id FROM auth_users WHERE email='friend@test.se'")

# Like TikTok: a private profile shows only its name and counts, and a
# follow to it is a request until the owner accepts it.
[ "$(cget $J2 "action=profile&userId=$A_ID")" = 200 ] || { cat /tmp/out; fail "private profile header"; }
jq -e '.profile.private == true and .profile.bio == "" and .profile.network == null and .profile.i_follow == "none"' /tmp/out >/dev/null || { cat /tmp/out; fail "private profile hides details"; }
[ "$(cpost $J2 "{\"action\":\"follow\",\"userId\":\"$A_ID\"}")" = 200 ] || { cat /tmp/out; fail "follow request"; }
jq -e '.i_follow == "pending" and .friends == false' /tmp/out >/dev/null || { cat /tmp/out; fail "follow to a private profile is a request"; }
[ "$(cget $J action=summary)" = 200 ] || fail "summary"
jq -e --argjson b "$B_ID" '(.requests | length == 1) and .requests[0].id == $b and (.followers | length == 0)' /tmp/out >/dev/null || { cat /tmp/out; fail "request in summary"; }
[ "$(cpost $J "{\"action\":\"accept\",\"userId\":\"$B_ID\"}")" = 200 ] || { cat /tmp/out; fail "accept"; }
[ "$(cget $J2 "action=profile&userId=$A_ID")" = 200 ] || { cat /tmp/out; fail "profile after accept"; }
jq -e '.profile.private == false and .profile.i_follow == "accepted" and .profile.follower_count == 1' /tmp/out >/dev/null || { cat /tmp/out; fail "accepted follower sees the profile"; }
[ "$(cpost $J '{"action":"privacy","settings":{"profile_visibility":"public","show_goals":true,"show_progress":true,"show_activity":true,"allow_friend_requests":true,"show_in_search":true}}')" = 200 ] || { cat /tmp/out; fail privacy; }
# B's profile is private, but A can follow back right away: that makes friends.
[ "$(cpost $J "{\"action\":\"follow\",\"userId\":\"$B_ID\"}")" = 200 ] || { cat /tmp/out; fail "follow back"; }
jq -e '.i_follow == "accepted" and .friends == true' /tmp/out >/dev/null || { cat /tmp/out; fail "follow back makes friends"; }
[ "$(cget $J action=summary)" = 200 ] || fail "summary after follow back"
jq -e --argjson b "$B_ID" '(.friends | length == 1) and .friends[0].id == $b and .friends[0].follows_me == true and .friends[0].i_follow == "accepted"' /tmp/out >/dev/null || { cat /tmp/out; fail "friends list"; }
echo "privacy, follow request, accept, follow back ok"

[ "$(post "{\"action\":\"complete\",\"expectedStep\":0,\"day\":\"$TODAY\",\"proof\":\"walked to the shop\"}")" = 200 ] || { cat /tmp/out; fail "complete for feed"; }
[ "$(cget $J2 action=feed)" = 200 ] || { cat /tmp/out; fail feed; }
ACTIVITY=$(jq -r '[.activities[] | select(.activity_type == "milestone_completed")][0].id' /tmp/out)
[ -n "$ACTIVITY" ] && [ "$ACTIVITY" != null ] || { cat /tmp/out; fail "milestone in feed"; }
[ "$(cget $J2 action=notifications)" = 200 ] || fail notifications
jq -e '[.notifications[].notification_type] | index("milestone_completed") != null and index("follow_accepted") != null and index("new_friend") != null' /tmp/out >/dev/null || { cat /tmp/out; fail "B notifications"; }
[ "$(cpost $J2 "{\"action\":\"react\",\"activityId\":\"$ACTIVITY\",\"reaction\":\"celebrate\"}")" = 200 ] || { cat /tmp/out; fail react; }
[ "$(cget $J action=notifications)" = 200 ] || fail "A notifications"
jq -e '[.notifications[].notification_type] | index("reaction") != null' /tmp/out >/dev/null || { cat /tmp/out; fail "reaction notification"; }
[ "$(cget $J2 "action=profile&userId=$A_ID")" = 200 ] || { cat /tmp/out; fail "public profile"; }
jq -e '.profile.progress.completed_count == 1' /tmp/out >/dev/null || { cat /tmp/out; fail "profile progress"; }
jq -e '.profile.network.goals | length == 1' /tmp/out >/dev/null || { cat /tmp/out; fail "friend network goals"; }
jq -e '.profile.network.goals[0].goal == "G" and (.profile.network.goals[0].completed | length == 1)' /tmp/out >/dev/null || { cat /tmp/out; fail "friend network content"; }
jq -e '(.profile.network.checkin_days | length >= 1) and (.profile.network | tostring | contains("ran 2 km") | not)' /tmp/out >/dev/null || { cat /tmp/out; fail "friend check-in days without notes"; }
jq -e '.profile.network | tostring | contains("walked to the shop") | not' /tmp/out >/dev/null || { cat /tmp/out; fail "friend sees what-I-did line"; }
[ "$(cpost $J '{"action":"privacy","settings":{"profile_visibility":"public","show_goals":false,"show_progress":true,"show_activity":true,"allow_friend_requests":true,"show_in_search":true}}')" = 200 ] || fail "privacy without goals"
[ "$(cget $J2 "action=profile&userId=$A_ID")" = 200 ] || fail "profile without goals"
jq -e '.profile.network.goals[0].goal == "Goal 1"' /tmp/out >/dev/null || { cat /tmp/out; fail "goal name hidden"; }
[ "$(cpost $J '{"action":"privacy","settings":{"profile_visibility":"public","show_goals":false,"show_progress":false,"show_activity":true,"allow_friend_requests":true,"show_in_search":true}}')" = 200 ] || fail "privacy without progress"
[ "$(cget $J2 "action=profile&userId=$A_ID")" = 200 ] || fail "profile without progress"
jq -e '.profile.network == null' /tmp/out >/dev/null || { cat /tmp/out; fail "network hidden without show_progress"; }
echo "friend network ok"
echo "feed, notifications, reactions, profile ok"

# ---- Shared trees: grow only on days both friends water ----
tpost() { cpost "$1" "{\"action\":\"$2\",\"treeId\":\"$TREE\",\"day\":\"$TODAY\",\"note\":\"$3\"}"; }
[ "$(cpost $J "{\"action\":\"tree_plant\",\"userId\":\"$B_ID\",\"title\":\"Run together\"}")" = 201 ] || { cat /tmp/out; fail "plant"; }
TREE=$(jq -r .id /tmp/out)
[ "$(cpost $J2 "{\"action\":\"tree_plant\",\"userId\":\"$A_ID\",\"title\":\"Again\"}")" = 409 ] || { cat /tmp/out; fail "one tree per pair"; }
[ "$(tpost $J tree_water "ran")" = 409 ] || { cat /tmp/out; fail "invited tree can't be watered"; }
[ "$(tpost $J tree_accept "")" = 200 ] && fail "planter can't accept own invite" || true
[ "$(tpost $J2 tree_accept "")" = 200 ] || { cat /tmp/out; fail "accept tree"; }
[ "$(tpost $J tree_water "ran 3 km")" = 200 ] || { cat /tmp/out; fail "water"; }
jq -e '.grew == false and .topaz.balance == 100 and (.topaz.orbs | length == 1) and .topaz.orbs[0].reason == "shared_checkin"' /tmp/out >/dev/null || { cat /tmp/out; fail "one watering doesn't grow, gives an orb"; }
SHARED_ORB=$(jq -r '.topaz.orbs[0].id' /tmp/out)
# Nobody can open someone else's orb.
[ "$(curl -sS -b $J2 -H 'Content-Type: application/json' -o /tmp/out -w '%{http_code}' -X POST "$B/api/progress-tree" -d "{\"action\":\"open_orb\",\"orbId\":\"$SHARED_ORB\"}")" = 409 ] || { cat /tmp/out; fail "B opened A's orb"; }
[ "$(cget $J2 "action=trees&day=$TODAY")" = 200 ] || { cat /tmp/out; fail "trees"; }
jq -e --arg t "$TODAY" '.trees[0].grown == 0 and .trees[0].status == "growing" and .trees[0].days[0].day == $t and .trees[0].days[0].partner == "ran 3 km" and .trees[0].days[0].me == null' /tmp/out >/dev/null || { cat /tmp/out; fail "tree waiting for B"; }
# Side quest: A checked in, B hasn't. Not when yesterday was already saved.
psql -q -c "INSERT INTO shared_tree_side_quests (tree_id, user_id, day, quest) VALUES ($TREE, $A_ID, '$TODAY'::date - 1, 'x')"
[ "$(tpost $J tree_side_quest "")" = 409 ] || { cat /tmp/out; fail "no side quest two days in a row"; }
psql -q -c "DELETE FROM shared_tree_side_quests WHERE tree_id = $TREE"
[ "$(tpost $J2 tree_side_quest "")" = 409 ] || { cat /tmp/out; fail "side quest needs your own check-in"; }
[ "$(tpost $J tree_side_quest "")" = 200 ] || { cat /tmp/out; fail "side quest"; }
[ "$(cget $J "action=trees&day=$TODAY")" = 200 ] || fail "trees after side quest"
jq -e '.trees[0].days[0].saved == "me" and (.trees[0].days[0].quest | length > 0) and .trees[0].grown == 0 and (.trees[0].side_quest | length > 0)' /tmp/out >/dev/null || { cat /tmp/out; fail "side quest saves but doesn't grow"; }
# A nudges B, who hasn't checked in yet: once a day.
[ "$(tpost $J tree_nudge "")" = 200 ] || { cat /tmp/out; fail "nudge"; }
jq -e '.already == false' /tmp/out >/dev/null || { cat /tmp/out; fail "first nudge"; }
[ "$(tpost $J tree_nudge "")" = 200 ] || { cat /tmp/out; fail "nudge again"; }
jq -e '.already == true' /tmp/out >/dev/null || { cat /tmp/out; fail "second nudge is the same one"; }
[ "$(cget $J "action=trees&day=$TODAY")" = 200 ] && jq -e '.trees[0].nudged_today == true' /tmp/out >/dev/null || { cat /tmp/out; fail "nudged_today"; }
[ "$(psql -tAc "SELECT count(*) FROM user_notifications WHERE notification_type = 'tree_nudge' AND user_id = $B_ID")" = 1 ] || fail "one nudge notification"
[ "$(psql -tAc "SELECT count(*) FROM shared_tree_nudges WHERE to_user = $B_ID AND pushed_at IS NULL")" = 1 ] || fail "nudge waits for the push sender"
[ "$(tpost $J2 tree_water "did yoga")" = 200 ] || { cat /tmp/out; fail "water B"; }
jq -e '.grew == true' /tmp/out >/dev/null || { cat /tmp/out; fail "both watered grows"; }
# Both checked in: no nudge needed either way.
[ "$(tpost $J2 tree_nudge "")" = 409 ] || { cat /tmp/out; fail "no nudge for someone who checked in"; }
[ "$(tpost $J tree_nudge "")" = 409 ] || { cat /tmp/out; fail "no nudge after check-in"; }
[ "$(tpost $J2 tree_water "did yoga twice")" = 200 ] || { cat /tmp/out; fail "edit watering"; }
[ "$(cget $J "action=trees&day=$TODAY")" = 200 ] || fail "trees A"
jq -e '.trees[0].grown == 1 and .trees[0].days[0].partner == "did yoga twice" and .trees[0].still_friends == true' /tmp/out >/dev/null || { cat /tmp/out; fail "tree grew"; }
[ "$(cget $J action=notifications)" = 200 ] || fail "tree notifications"
jq -e '[.notifications[].notification_type] | (index("tree_started") != null) and (index("tree_grew") != null)' /tmp/out >/dev/null || { cat /tmp/out; fail "tree notifications"; }
[ "$(cget $J2 action=notifications)" = 200 ] || fail "B tree notifications"
jq -e '[.notifications[].notification_type] | (index("tree_invite") != null) and (index("tree_watered") != null)' /tmp/out >/dev/null || { cat /tmp/out; fail "B tree notifications"; }
# Unfollowing pauses the tree; following back lets it grow again.
[ "$(cpost $J2 "{\"action\":\"unfollow\",\"userId\":\"$A_ID\"}")" = 200 ] || fail unfollow
[ "$(tpost $J tree_water "again")" = 409 ] || { cat /tmp/out; fail "not friends can't water"; }
[ "$(cpost $J2 "{\"action\":\"follow\",\"userId\":\"$A_ID\"}")" = 200 ] || fail "follow again"
jq -e '.friends == true' /tmp/out >/dev/null || { cat /tmp/out; fail "friends again"; }
[ "$(tpost $J tree_water "again")" = 200 ] || { cat /tmp/out; fail "water after follow back"; }
jq -e '.topaz.balance == 100 and (.topaz.orbs | length == 1)' /tmp/out >/dev/null || { cat /tmp/out; fail "a shared goal gives one orb a day"; }
[ "$(psql -tAc "SELECT count(*) FROM topaz_orbs WHERE user_id = $B_ID AND reason = 'shared_checkin'")" = 1 ] || fail "B got one orb"
[ "$(tpost $J tree_remove "")" = 200 ] || fail "remove tree"
[ "$(cget $J "action=trees&day=$TODAY")" = 200 ] || fail "trees after remove"
jq -e '.trees | length == 0' /tmp/out >/dev/null || { cat /tmp/out; fail "removed tree hidden"; }
# Removing a follower: B stops following A.
[ "$(cpost $J "{\"action\":\"remove_follower\",\"userId\":\"$B_ID\"}")" = 200 ] || fail "remove follower"
[ "$(cget $J2 "action=profile&userId=$A_ID")" = 200 ] || fail "profile after removal"
jq -e '.profile.i_follow == "none"' /tmp/out >/dev/null || { cat /tmp/out; fail "removed follower no longer follows"; }
# Only A follows B now. A can still invite B, and B saying yes makes them
# friends. Checking in needs no note.
[ "$(cpost $J "{\"action\":\"tree_plant\",\"userId\":\"$B_ID\",\"title\":\"Read together\"}")" = 201 ] || { cat /tmp/out; fail "plant with one-way follow"; }
TREE=$(jq -r .id /tmp/out)
[ "$(tpost $J2 tree_accept "")" = 200 ] || { cat /tmp/out; fail "accept with one-way follow"; }
[ "$(cget $J2 action=summary)" = 200 ] && jq -e --argjson a "$A_ID" '[.friends[].id] | index($a) != null' /tmp/out >/dev/null || { cat /tmp/out; fail "accepting a goal makes friends"; }
[ "$(cpost $J2 "{\"action\":\"tree_water\",\"treeId\":\"$TREE\",\"day\":\"$TODAY\"}")" = 200 ] || { cat /tmp/out; fail "check in without a note"; }
[ "$(tpost $J tree_water "$(printf 'x%.0s' $(seq 1 201))")" = 400 ] || { cat /tmp/out; fail "too long note"; }
[ "$(tpost $J tree_remove "")" = 200 ] || fail "remove second tree"
echo "shared trees ok"

# ---- Network style: saved per account, junk dropped ----
style() { curl -sS -b $J -H 'Content-Type: application/json' -o /tmp/out -w '%{http_code}' -X POST "$B/api/network-style" -d "$1"; }
[ "$(curl -sS -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' $B/api/network-style -d '{"style":{}}')" = 401 ] || fail "style signed out"
[ "$(style '{"nope":1}')" = 400 ] || fail "style without style"
[ "$(style '{"style":{"shape":"galaxy","palette":"ocean","sky":"stars","pull":0.734,"spread":2,"dots":0.2,"curved":true,"names":"yes","lapse":"turbo","autoplay":true,"together":false,"follow":false,"evil":"<script>"}}')" = 200 ] || { cat /tmp/out; fail "save style"; }
curl -sS -b $J -o /tmp/out $B/api/progress-tree
jq -e '.network_style.shape == "galaxy" and .network_style.sky == "stars" and .network_style.pull == 0.73 and .network_style.curved == true and .network_style.lapse == "turbo" and .network_style.autoplay == true and .network_style.together == false and .network_style.follow == false' /tmp/out >/dev/null || { cat /tmp/out; fail "style in progress tree"; }
jq -e '.network_style | has("spread") or has("names") or has("evil") | not' /tmp/out >/dev/null || { cat /tmp/out; fail "bad style values kept"; }
[ "$(style '{"style":{"shape":"pyramid","lapse":"warp","autoplay":"on"}}')" = 200 ] || fail "unknown shape"
jq -e '.style | has("shape") or has("lapse") or has("autoplay") | not' /tmp/out >/dev/null || { cat /tmp/out; fail "unknown shape kept"; }
[ "$(style '{"reset":true}')" = 200 ] || fail "reset style"
curl -sS -b $J -o /tmp/out $B/api/network-style
jq -e '.style == null' /tmp/out >/dev/null || { cat /tmp/out; fail "style after reset"; }
echo "network style ok"

# ---- Appearance (theme and fonts): saved per account the same way ----
look() { curl -sS -b $J -H 'Content-Type: application/json' -o /tmp/out -w '%{http_code}' -X POST "$B/api/appearance" -d "$1"; }
[ "$(curl -sS -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' $B/api/appearance -d '{"style":{}}')" = 401 ] || fail "appearance signed out"
[ "$(look '{"nope":1}')" = 400 ] || fail "appearance without style"
[ "$(look '{"style":{"theme":"mocha","heading_font":"press-start","text_font":"opendyslexic","evil":"<b>"}}')" = 200 ] || { cat /tmp/out; fail "save appearance"; }
curl -sS -b $J -o /tmp/out $B/api/progress-tree
jq -e '.appearance.theme == "mocha" and .appearance.heading_font == "press-start" and .appearance.text_font == "opendyslexic" and (.appearance | has("evil") | not)' /tmp/out >/dev/null || { cat /tmp/out; fail "appearance in progress tree"; }
# The network style is a separate choice and stays as it was.
jq -e '.network_style == null' /tmp/out >/dev/null || { cat /tmp/out; fail "appearance changed network style"; }
# Playful heading-only fonts and unknown themes are dropped.
[ "$(look '{"style":{"theme":"neon","text_font":"press-start"}}')" = 200 ] || fail "unknown appearance"
jq -e '.style | has("theme") or has("text_font") | not' /tmp/out >/dev/null || { cat /tmp/out; fail "unknown appearance kept"; }
[ "$(look '{"reset":true}')" = 200 ] || fail "reset appearance"
curl -sS -b $J -o /tmp/out $B/api/appearance
jq -e '.style == null' /tmp/out >/dev/null || { cat /tmp/out; fail "appearance after reset"; }
echo "appearance ok"

# Dev tools are only for the accounts in lua/debug_menu_email.txt, which
# this test account is not: every call must be refused by the server.
[ "$(curl -sS -o /dev/null -w '%{http_code}' $B/api/dev)" = 401 ] || fail "dev tools signed out"
[ "$(curl -sS -b $J -o /dev/null -w '%{http_code}' $B/api/dev)" = 403 ] || fail "dev tools snapshot for a normal account"
[ "$(curl -sS -b $J -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -X POST $B/api/dev -d '{"action":"clear_checkins"}')" = 403 ] || fail "dev action for a normal account"
[ "$(curl -sS -b $J -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -X POST $B/api/dev -d '{"action":"plus_gift","user_id":1}')" = 403 ] || fail "only the owner can give Plus"
curl -sS -b $J $B/api/progress-tree | jq -e '.dev == null' >/dev/null || fail "dev flag for a normal account"
echo "dev tools locked for normal accounts ok"

code=$(curl -sS -b $J -o /dev/null -w '%{http_code}' $B/); [ "$code" = 200 ] || fail "signed-in home $code"

# --- Security ------------------------------------------------------------
# Security headers on pages, files and API answers (lua/security_headers.lua).
for path in /login /js/main.js /api/auth/me; do
    curl -sS -I "$B$path" > /tmp/headers
    for header in "content-security-policy: default-src 'self'; script-src 'self'" "x-frame-options: DENY" "x-content-type-options: nosniff" "referrer-policy:"; do
        grep -qi "^$header" /tmp/headers || fail "$path is missing header $header"
    done
done
# No page may run inline scripts: the CSP would block them.
! grep -l '<script>' /opt/mysite/public/*.html || fail "inline <script> in a page (move it to public/js/)"
echo "security headers ok"

# A POST from another website is refused, even with a valid session (CSRF).
code=$(curl -sS -b $J -o /tmp/out -w '%{http_code}' -H 'Content-Type: application/json' -H 'Origin: https://evil.example' -X POST $B/api/progress-tree -d '{"action":"checkin"}')
[ "$code" = 403 ] || { cat /tmp/out; fail "cross-site POST got $code"; }
code=$(curl -sS -b $J -o /tmp/out -w '%{http_code}' -H 'Content-Type: application/json' -H 'Sec-Fetch-Site: cross-site' -X POST $B/api/community -d '{"action":"mark_read"}')
[ "$code" = 403 ] || fail "cross-site POST without Origin got $code"
# The same request from the site itself still works.
code=$(curl -sS -b $J -o /tmp/out -w '%{http_code}' -H 'Content-Type: application/json' -H "Origin: $B" -X POST $B/api/community -d '{"action":"mark_read"}')
[ "$code" = 200 ] || { cat /tmp/out; fail "same-site POST got $code"; }
echo "cross-site requests blocked ok"

# Login lockout: 10 wrong passwords pause that email for 15 minutes, also
# for the right password. Unknown emails behave the same way.
login() { curl -sS -o /tmp/out -w '%{http_code}' -H 'Content-Type: application/json' -X POST $B/api/auth/login -d "{\"email\":\"$1\",\"password\":\"$2\"}"; }
[ "$(login nobody@test.se wrongpassword)" = 401 ] || fail "unknown email should be 401"
for i in 1 2 3 4 5 6 7 8 9; do
    [ "$(login friend@test.se wrongpassword)" = 401 ] || { cat /tmp/out; fail "wrong password $i"; }
done
[ "$(login friend@test.se wrongpassword)" = 429 ] || { cat /tmp/out; fail "10th wrong password should lock"; }
[ "$(login friend@test.se averylongpassword2)" = 429 ] || fail "locked email let the right password in"
psql -q -c "DELETE FROM auth_login_failures"
[ "$(login friend@test.se averylongpassword2)" = 200 ] || { cat /tmp/out; fail "login after lock ended"; }
echo "login lockout ok"

# Sign out everywhere ends every session of the account.
J3=/tmp/jar3
curl -sS -c $J3 -o /dev/null -H 'Content-Type: application/json' -X POST $B/api/auth/login -d '{"email":"friend@test.se","password":"averylongpassword2"}'
[ "$(curl -sS -b $J2 -o /dev/null -w '%{http_code}' $B/api/auth/me)" = 200 ] || fail "second session"
code=$(curl -sS -b $J3 -c $J3 -o /tmp/out -w '%{http_code}' -H 'Content-Type: application/json' -X POST $B/api/auth/logout -d '{"everywhere":true}')
[ "$code" = 200 ] || { cat /tmp/out; fail "logout everywhere $code"; }
[ "$(curl -sS -b $J2 -o /dev/null -w '%{http_code}' $B/api/auth/me)" = 401 ] || fail "other device still signed in"
echo "sign out everywhere ok"

# Delete account: needs your own email typed back, then removes everything.
curl -sS -c $J3 -o /dev/null -H 'Content-Type: application/json' -X POST $B/api/auth/login -d '{"email":"friend@test.se","password":"averylongpassword2"}'
del() { curl -sS -b $J3 -c $J3 -o /tmp/out -w '%{http_code}' -H 'Content-Type: application/json' -X POST $B/api/auth/delete-account -d "$1"; }
[ "$(del '{"confirm":"t@test.se"}')" = 400 ] || fail "deleted with someone else's email"
[ "$(psql -tAc "SELECT count(*) FROM auth_users WHERE email='t@test.se'")" = 1 ] || fail "other account touched"
[ "$(del '{"confirm":" Friend@Test.se "}')" = 200 ] || { cat /tmp/out; fail "delete account"; }
[ "$(psql -tAc "SELECT count(*) FROM auth_users WHERE email='friend@test.se'")" = 0 ] || fail "account still there"
[ "$(curl -sS -b $J3 -o /dev/null -w '%{http_code}' $B/api/auth/me)" = 401 ] || fail "session survived delete"
echo "delete account ok"

# "Describe your own": an interview answer the user wrote themselves is
# checked on the server (2-160 characters, no control characters), and a
# picked answer must still be one of the listed choices.
J4=/tmp/jar4
curl -sS -c $J4 -o /dev/null -H 'Content-Type: application/json' -X POST $B/api/auth/signup -d '{"email":"own@test.se","password":"averylongpassword4","birthYear":2000,"birthMonth":1,"acceptTerms":true}'
# These tests use the AI coach, which needs the user's OK (lua/osiris/consent.lua).
psql -q -c "UPDATE auth_users SET ai_consent_at = now() WHERE ai_consent_at IS NULL"
own() { curl -sS -b $J4 -c $J4 -o /tmp/out -w '%{http_code}' -H 'Content-Type: application/json' -X POST "$B/api/progress-tree" -d "$1"; }
[ "$(own '{"action":"start_new"}')" = 200 ] || { cat /tmp/out; fail "start interview"; }
[ "$(own '{"action":"interview_answer","choice":"Run a marathon"}')" = 400 ] || fail "unlisted answer without custom accepted"
[ "$(own '{"action":"interview_answer","choice":"x","custom":true}')" = 400 ] || fail "1-character own answer accepted"
[ "$(own '{"action":"interview_answer","choice":"   ","custom":true}')" = 400 ] || fail "blank own answer accepted"
[ "$(own '{"action":"interview_answer","choice":"run\u0007 fast","custom":true}')" = 400 ] || fail "control character accepted"
[ "$(own "{\"action\":\"interview_answer\",\"choice\":\"$(printf 'a%.0s' $(seq 161))\",\"custom\":true}")" = 400 ] || fail "161-character own answer accepted"
[ "$(own '{"action":"interview_answer","choice":123,"custom":true}')" = 400 ] || fail "number as own answer accepted"
# A good answer passes the check and goes on to the AI coach (not set up
# in tests), so only the check's own messages must be absent.
own '{"action":"interview_answer","choice":"  Run my first\n10 km race  ","custom":true}' >/dev/null || true
! grep -q 'Write your answer\|not one of the available' /tmp/out || { cat /tmp/out; fail "valid own answer refused"; }
echo "own interview answers ok"

# Proof it's done (lua/osiris/step_proof.lua): the way picked in Settings
# is checked on the server. A fresh account with a 3-step goal.
J5=/tmp/jar5
curl -sS -c $J5 -o /dev/null -H 'Content-Type: application/json' -X POST $B/api/auth/signup -d '{"email":"proof@test.se","password":"averylongpassword5","birthYear":2000,"birthMonth":1,"acceptTerms":true}'
# These tests use the AI coach, which needs the user's OK (lua/osiris/consent.lua).
psql -q -c "UPDATE auth_users SET ai_consent_at = now() WHERE ai_consent_at IS NULL"
pf() { curl -sS -b $J5 -c $J5 -o /tmp/out -w '%{http_code}' -H 'Content-Type: application/json' -X POST "$B/api/progress-tree" -d "$1"; }
psql -q -v ON_ERROR_STOP=1 -c "INSERT INTO user_progress_trees (user_id, tree_data, completed_count, is_active) SELECT id, '{\"goal\":\"G\",\"area\":\"Health\",\"summary\":\"s\",\"steps\":[{\"title\":\"s1\",\"description\":\"d\",\"why\":\"w\",\"time\":\"15 min\"},{\"title\":\"s2\",\"description\":\"d\",\"why\":\"w\"},{\"title\":\"s3\",\"description\":\"d\",\"why\":\"w\"},{\"title\":\"s4\",\"description\":\"d\",\"why\":\"w\"}]}', 0, true FROM auth_users WHERE email='proof@test.se'"
[ "$(curl -sS -b $J5 -o /tmp/out -w '%{http_code}' $B/api/progress-tree)" = 200 ] || fail "proof GET"
jq -e '.proof_mode == "coach"' /tmp/out >/dev/null || { cat /tmp/out; fail "coach is the default"; }
[ "$(pf '{"action":"proof_mode","mode":"lazy"}')" = 400 ] || fail "unknown proof mode accepted"
[ "$(pf '{"action":"proof_mode","mode":"timer"}')" = 200 ] || { cat /tmp/out; fail "pick timer"; }
[ "$(pf '{"action":"complete","expectedStep":0,"proofMode":"coach","proof":"walked 2 km"}')" = 409 ] || { cat /tmp/out; fail "stale proof mode"; }
jq -e '.proof_mode == "timer"' /tmp/out >/dev/null || { cat /tmp/out; fail "stale mode answer"; }
[ "$(pf '{"action":"complete","expectedStep":0,"proofMode":"timer"}')" = 422 ] || { cat /tmp/out; fail "timer without start"; }
[ "$(pf '{"action":"start_step","expectedStep":0}')" = 200 ] || { cat /tmp/out; fail "start step"; }
jq -e '.wait_total == 600 and .wait_left > 590' /tmp/out >/dev/null || { cat /tmp/out; fail "15 min step waits 10 min"; }
[ "$(pf '{"action":"start_step","expectedStep":0}')" = 200 ] || fail "start again"
[ "$(pf '{"action":"complete","expectedStep":0,"proofMode":"timer"}')" = 422 ] || { cat /tmp/out; fail "timer still running"; }
jq -e '.proof_rejected == true and .wait_left > 0' /tmp/out >/dev/null || { cat /tmp/out; fail "timer answer"; }
psql -q -c "UPDATE step_starts SET started_at = now() - interval '11 minutes'"
[ "$(pf '{"action":"complete","expectedStep":0,"proofMode":"timer"}')" = 200 ] || { cat /tmp/out; fail "timer done"; }
[ "$(pf '{"action":"proof_mode","mode":"hold"}')" = 200 ] || fail "pick hold"
[ "$(pf '{"action":"complete","expectedStep":1,"proofMode":"hold"}')" = 400 ] || { cat /tmp/out; fail "hold without holding"; }
[ "$(pf '{"action":"complete","expectedStep":1,"proofMode":"hold","held":true}')" = 200 ] || { cat /tmp/out; fail "hold done"; }
[ "$(pf '{"action":"proof_mode","mode":"photo"}')" = 200 ] || fail "pick photo"
[ "$(pf '{"action":"complete","expectedStep":2,"proofMode":"photo","photo":"data:image/png;base64,AAAA"}')" = 400 ] || { cat /tmp/out; fail "not a jpeg"; }
PHOTO="data:image/jpeg;base64,$(head -c 600 /dev/urandom | base64 | tr -d '\n')"
[ "$(pf "{\"action\":\"complete\",\"expectedStep\":2,\"proofMode\":\"photo\",\"photo\":\"$PHOTO\"}")" = 200 ] || { cat /tmp/out; fail "photo done"; }
jq -e '.tree.completed[2].has_photo == true and (.tree.completed[1] | has("has_photo") | not) and (tostring | contains("base64") | not)' /tmp/out >/dev/null || { cat /tmp/out; fail "photo flag without the photo"; }
GOAL=$(jq -r '.tree.id' /tmp/out)
[ "$(curl -sS -b $J5 -o /tmp/out -w '%{http_code}' "$B/api/progress-tree?action=step_photo&goal=$GOAL&step=2")" = 200 ] || fail "load photo"
jq -e --arg p "$PHOTO" '.photo == $p' /tmp/out >/dev/null || fail "same photo back"
[ "$(curl -sS -b $J4 -o /tmp/out -w '%{http_code}' "$B/api/progress-tree?action=step_photo&goal=$GOAL&step=2")" = 404 ] || fail "someone else's photo"
[ "$(pf '{"action":"proof_mode","mode":"coach"}')" = 200 ] || fail "pick coach"
[ "$(pf '{"action":"complete","expectedStep":3,"proofMode":"coach","proof":"ok"}')" = 400 ] || { cat /tmp/out; fail "2-character line"; }
[ "$(pf '{"action":"complete","expectedStep":3,"proofMode":"coach","proof":"yes!!"}')" = 422 ] || { cat /tmp/out; fail "vague line"; }
echo "proof it's done ok"

# Launch safety (lua/osiris/consent.lua, lua/osiris/moderation.lua).
for page in /privacy /terms /fonts/fraunces-latin-opsz-normal.woff2 /css/fonts.css; do
    [ "$(curl -sS -o /dev/null -w '%{http_code}' $B$page)" = 200 ] || fail "$page must load without a session"
done
curl -sS -I $B/login | grep -i '^content-security-policy' | grep -q 'googleapis' && fail "no Google Fonts in the CSP"
# Sign-up needs a birth month/year (13+) and the terms box.
su() { curl -sS -c /tmp/agejar -o /tmp/out -w '%{http_code}' -H 'Content-Type: application/json' -X POST $B/api/auth/signup -d "$1"; }
[ "$(su '{"email":"noterms@test.se","password":"averylongpassword1","birthYear":2000,"birthMonth":1}')" = 400 ] || fail "terms box required"
[ "$(su '{"email":"noage@test.se","password":"averylongpassword1","acceptTerms":true}')" = 400 ] || fail "birth date required"
YOUNG=$(( $(date -u +%Y) - 12 ))
[ "$(su "{\"email\":\"young@test.se\",\"password\":\"averylongpassword1\",\"birthYear\":$YOUNG,\"birthMonth\":1,\"acceptTerms\":true}")" = 403 ] || { cat /tmp/out; fail "under 13 refused"; }
jq -e '.too_young == true' /tmp/out >/dev/null || fail "too_young flag"
[ "$(psql -tAc "SELECT count(*) FROM auth_users WHERE email='young@test.se'")" = 0 ] || fail "no account for under 13"
# An account made without the age (like Google sign-up) is asked once.
psql -q -c "INSERT INTO auth_users (email, password_hash) VALUES ('google@test.se', crypt('averylongpassword1', gen_salt('bf', 4)))"
GJ=/tmp/gjar
curl -sS -c $GJ -o /dev/null -H 'Content-Type: application/json' -X POST $B/api/auth/login -d '{"email":"google@test.se","password":"averylongpassword1"}'
cs() { curl -sS -b $GJ -c $GJ -o /tmp/out -w '%{http_code}' -H 'Content-Type: application/json' -X POST $B/api/auth/consent -d "$1"; }
[ "$(curl -sS -b $GJ -o /tmp/out -w '%{http_code}' $B/api/auth/consent)" = 200 ] || fail "consent status"
jq -e '.needs_age and .needs_terms and (.ai | not)' /tmp/out >/dev/null || { cat /tmp/out; fail "needs age and terms"; }
[ "$(cs '{"action":"accept","birthYear":2005,"birthMonth":13,"acceptTerms":true}')" = 400 ] || fail "month 13"
[ "$(cs '{"action":"accept","birthYear":2005,"birthMonth":5,"acceptTerms":true}')" = 200 ] || { cat /tmp/out; fail "accept"; }
jq -e '(.needs_age | not) and (.needs_terms | not)' /tmp/out >/dev/null || { cat /tmp/out; fail "accepted"; }
# The AI coach waits for a yes: 403 ai_consent_required, then it goes ahead.
code=$(curl -sS -b $GJ -o /tmp/out -w '%{http_code}' -H 'Content-Type: application/json' -X POST $B/api/progress-tree -d '{"action":"chat","message":"hi"}')
[ "$code" = 403 ] && jq -e '.ai_consent_required == true' /tmp/out >/dev/null || { cat /tmp/out; fail "AI needs consent ($code)"; }
[ "$(cs '{"action":"ai","allow":true}')" = 200 ] && jq -e '.ai == true' /tmp/out >/dev/null || fail "AI yes"
code=$(curl -sS -b $GJ -o /tmp/out -w '%{http_code}' -H 'Content-Type: application/json' -X POST $B/api/progress-tree -d '{"action":"chat","message":"hi"}')
[ "$code" != 403 ] || { cat /tmp/out; fail "AI allowed after yes"; }
[ "$(cs '{"action":"ai","allow":false}')" = 200 ] && jq -e '.ai == false' /tmp/out >/dev/null || fail "AI off again"
# An under-13 answer in the app removes the account.
psql -q -c "INSERT INTO auth_users (email, password_hash) VALUES ('kid@test.se', crypt('averylongpassword1', gen_salt('bf', 4)))"
curl -sS -c $GJ -o /dev/null -H 'Content-Type: application/json' -X POST $B/api/auth/login -d '{"email":"kid@test.se","password":"averylongpassword1"}'
[ "$(cs "{\"action\":\"accept\",\"birthYear\":$YOUNG,\"birthMonth\":1,\"acceptTerms\":true}")" = 403 ] || { cat /tmp/out; fail "kid refused"; }
[ "$(psql -tAc "SELECT count(*) FROM auth_users WHERE email='kid@test.se'")" = 0 ] || fail "kid account removed"
# The word filter: bad words in a name or shared note are refused.
code=$(curl -sS -b $J -o /tmp/out -w '%{http_code}' -H 'Content-Type: application/json' -X POST $B/api/auth/profile -d '{"displayName":"Big D1ck","bio":"","goals":"","gender":"","profilePicture":""}')
[ "$code" = 400 ] && jq -e '.blocked_word == true' /tmp/out >/dev/null || { cat /tmp/out; fail "bad name refused ($code)"; }
code=$(curl -sS -b $J -o /tmp/out -w '%{http_code}' -H 'Content-Type: application/json' -X POST $B/api/auth/profile -d '{"displayName":"Fanny","bio":"fan vad kul det är att springa","goals":"","gender":"","profilePicture":""}')
[ "$code" = 200 ] || { cat /tmp/out; fail "ordinary words allowed ($code)"; }
# A report is handled by closing the account: it can't sign in any more.
psql -q -c "INSERT INTO user_reports (reporter_id, reported_id, reason) SELECT a.id, b.id, 'mean' FROM auth_users a, auth_users b WHERE a.email='t@test.se' AND b.email='google@test.se'"
psql -q -c "UPDATE user_reports SET status='resolved', resolved_at=now(), outcome='banned' WHERE reason='mean'; UPDATE auth_users SET banned_at=now() WHERE email='google@test.se'"
[ "$(curl -sS -b $GJ -o /dev/null -w '%{http_code}' $B/api/auth/me)" = 401 ] || fail "banned session ends"
code=$(curl -sS -o /tmp/out -w '%{http_code}' -H 'Content-Type: application/json' -X POST $B/api/auth/login -d '{"email":"google@test.se","password":"averylongpassword1"}')
[ "$code" = 403 ] || { cat /tmp/out; fail "banned can't sign in ($code)"; }
echo "launch safety ok"

echo "ALL_API_TESTS_OK"
