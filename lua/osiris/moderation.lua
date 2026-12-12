-- Keeping the community safe, as the app stores ask of apps where people
-- can see each other's names, pictures and notes (Apple guideline 1.2,
-- Google Play's user content policy, the EU Digital Services Act):
--
--   1. A filter: names, bios and shared-tree notes with obviously bad
--      words are refused before they are saved (M.refuse_bad_words).
--   2. Reports are read: a "Reports" card in Dev tools > Extras lists new
--      reports with the reported person's name, bio and picture, and three
--      buttons: Dismiss, Remove picture & bio, Close account (ban).
--      A closed account can't sign in (common.current_user, handle_login).
--   3. Clean-up: once a day old handled reports, expired sign-in sessions
--      and old failed sign-in rows are removed, as the privacy policy says.
--
-- Report and Block buttons themselves live in community.lua/community.js.

local M = {}
local common = require "osiris.common"
local devtools = require "osiris.devtools"
local cjson = require "cjson.safe"

local respond = common.respond
local database_query = common.database_query

-- Words that are never OK in a name, bio or note. Kept short on purpose:
-- a word list can't catch everything (people report the rest), and a long
-- one blocks innocent words. Matched as whole words, ignoring case, with
-- common letter swaps undone (0->o, 1->i, 3->e, 4->a, 5->s, @->a, $->s).
-- English and Swedish. Add words here when reports show a need.
local BAD_WORDS = {
    -- sexual
    "porn", "porno", "nude", "nudes", "sex", "sexy", "dick", "cock", "pussy", "cum", "horny", "onlyfans",
    "kuk", "fitta", "knulla", "knull", "porr",
    -- insults and slurs
    "fuck", "fucker", "fucking", "motherfucker", "cunt", "whore", "slut", "bitch", "retard", "retarded",
    "faggot", "fag", "nigger", "nigga", "tranny", "kys",
    "hora", "slyna", "jävla", "fan", "helvete", "bög", "mongo", "neger", "blatte", "fitthuvud",
    -- self-harm pressure
    "killyourself",
}
local BAD_WORD_SET = {}
for _, word in ipairs(BAD_WORDS) do BAD_WORD_SET[word] = true end
-- "fan" and "helvete" are mild Swedish swears that teens use all the time
-- ("fan vad bra!"); they are only refused in names, not in notes.
local NAME_ONLY = { fan = true, helvete = true, ["jävla"] = true }

local SWAPS = { ["0"] = "o", ["1"] = "i", ["3"] = "e", ["4"] = "a", ["5"] = "s", ["@"] = "a", ["$"] = "s" }

-- The bad word found in text, or nil. strict = a name (also refuses the
-- mild swears).
function M.bad_word(text, strict)
    if type(text) ~= "string" or text == "" then return nil end
    local lower = text:lower():gsub("[01345@$]", SWAPS)
    -- "k y s" and "kill yourself" written together or apart.
    local squashed = lower:gsub("[%s%p]", "")
    if squashed:find("killyourself", 1, true) then return "killyourself" end
    -- Words: letters (incl. å ä ö and other UTF-8 letters) and hyphens.
    for word in lower:gmatch("[%a\128-\255%-]+") do
        word = word:gsub("^%-+", ""):gsub("%-+$", "")
        if BAD_WORD_SET[word] and (strict or not NAME_ONLY[word]) then
            return word
        end
    end
    return nil
end

-- Refuses the request (400) when any of the given texts has a bad word.
-- fields: list of { text, strict }. Returns true when it is fine.
function M.refuse_bad_words(fields)
    for _, field in ipairs(fields) do
        if M.bad_word(field[1], field[2]) then
            respond(ngx.HTTP_BAD_REQUEST, {
                error = "That has a word that isn't allowed on Osiris. Please change it (see osiris-ai.se/terms).",
                blocked_word = true,
            })
            return false
        end
    end
    return true
end

-- ---- Reports card in Dev tools ----

local function text_or_nil(value)
    return (type(value) == "string" and value ~= "") and value or nil
end

devtools.add_section(function()
    local rows = database_query([[
        SELECT report.id, report.reason,
            to_char(report.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS created_at,
            reporter.profile_username AS reporter_username,
            reported.id AS reported_id, reported.email AS reported_email,
            reported.profile_username AS reported_username,
            reported.profile_display_name AS reported_name,
            reported.profile_bio AS reported_bio,
            reported.profile_picture AS reported_picture,
            (SELECT count(*) FROM public.user_reports other
             WHERE other.reported_id = report.reported_id) AS times_reported
        FROM public.user_reports report
        JOIN public.auth_users reporter ON reporter.id = report.reporter_id
        JOIN public.auth_users reported ON reported.id = report.reported_id
        WHERE report.status <> 'resolved'
        ORDER BY report.created_at
        LIMIT 30
    ]])
    local counts = database_query([[
        SELECT (SELECT count(*) FROM public.user_reports WHERE status <> 'resolved') AS open,
               (SELECT count(*) FROM public.user_reports
                WHERE status = 'resolved' AND resolved_at > now() - interval '30 days') AS handled,
               (SELECT count(*) FROM public.auth_users WHERE banned_at IS NOT NULL) AS closed
    ]])
    local count = counts and counts[1] or {}
    local reports = {}
    for _, row in ipairs(rows or {}) do
        reports[#reports + 1] = {
            id = tonumber(row.id),
            reason = row.reason,
            created_at = row.created_at,
            reporter = row.reporter_username,
            times = tonumber(row.times_reported),
            person = {
                id = tonumber(row.reported_id),
                name = text_or_nil(row.reported_name),
                username = row.reported_username,
                email = row.reported_email,
                bio = text_or_nil(row.reported_bio),
                picture = text_or_nil(row.reported_picture),
            },
        }
    end
    return {
        id = "reports",
        title = "Reports",
        stats = {
            { label = "To check", value = tonumber(count.open) or 0 },
            { label = "Handled (30 days)", value = tonumber(count.handled) or 0 },
            { label = "Closed accounts", value = tonumber(count.closed) or 0 },
        },
        hint = #reports == 0 and "No reports to check. The terms promise an answer within a few days." or nil,
        reports = setmetatable(reports, cjson.empty_array_mt),
    }
end)

local function report_id(body)
    local id = tonumber(body.report_id)
    if not id or id % 1 ~= 0 or id < 1 then return nil end
    return id
end

-- Nothing wrong: the report is closed, the person is left alone.
devtools.add_action("report_dismiss", function(_, body)
    local id = report_id(body)
    if not id then return false, "Which report?" end
    local rows = database_query([[
        UPDATE public.user_reports SET status = 'resolved', resolved_at = now(), outcome = 'dismissed'
        WHERE id = $1 RETURNING id
    ]], id)
    return rows ~= nil and rows[1] ~= nil, "Report dismissed"
end)

-- Removes what others can see that could be the problem: picture, name
-- (falls back to the @username) and bio. Every open report about them closes.
devtools.add_action("report_clear", function(_, body)
    local id = report_id(body)
    if not id then return false, "Which report?" end
    local rows = database_query([[
        WITH target AS (SELECT reported_id FROM public.user_reports WHERE id = $1),
        cleared AS (
            UPDATE public.auth_users SET profile_picture = NULL, profile_display_name = '', profile_bio = ''
            WHERE id = (SELECT reported_id FROM target) RETURNING id
        )
        UPDATE public.user_reports SET status = 'resolved', resolved_at = now(), outcome = 'content_removed'
        WHERE reported_id = (SELECT id FROM cleared) AND status <> 'resolved'
        RETURNING id
    ]], id)
    return rows ~= nil and rows[1] ~= nil, "Picture, name and bio removed"
end)

-- Closes the account: it can't sign in any more, every session ends, and
-- every open report about them closes. Their data stays (the owner may need
-- it if the police ask) until the account is deleted by hand.
devtools.add_action("report_ban", function(user, body)
    local id = report_id(body)
    if not id then return false, "Which report?" end
    local rows = database_query([[
        WITH target AS (
            SELECT reported_id FROM public.user_reports WHERE id = $1 AND reported_id <> $2
        ),
        banned AS (
            UPDATE public.auth_users SET banned_at = now()
            WHERE id = (SELECT reported_id FROM target) RETURNING id
        ),
        signed_out AS (
            DELETE FROM public.auth_sessions WHERE user_id = (SELECT id FROM banned)
        )
        UPDATE public.user_reports SET status = 'resolved', resolved_at = now(), outcome = 'banned'
        WHERE reported_id = (SELECT id FROM banned) AND status <> 'resolved'
        RETURNING id
    ]], id, user.id)
    return rows ~= nil and rows[1] ~= nil, "Account closed"
end)

-- ---- Daily clean-up (what the privacy policy promises) ----

local CLEANUP_SECONDS = 24 * 60 * 60

local function cleanup(premature)
    if premature then return end
    local ok, err = pcall(function()
        database_query("DELETE FROM public.auth_sessions WHERE expires_at < now()")
        database_query("DELETE FROM public.auth_login_failures WHERE first_failed_at < now() - interval '30 days'")
        database_query([[
            DELETE FROM public.user_reports
            WHERE status = 'resolved' AND resolved_at < now() - interval '1 year'
        ]])
    end)
    if not ok then
        ngx.log(ngx.ERR, "Clean-up failed: ", err)
    end
end
M.cleanup = cleanup

-- From init_worker_by_lua in nginx.conf: one worker runs it a minute after
-- the server starts, then once a day.
function M.start()
    if ngx.worker.id() ~= 0 then return end
    ngx.timer.at(60, cleanup)
    local ok, err = ngx.timer.every(CLEANUP_SECONDS, cleanup)
    if not ok then
        ngx.log(ngx.ERR, "Could not start the clean-up: ", err)
    end
end

return M
