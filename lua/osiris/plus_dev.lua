-- Dev tools for Osiris Plus (owner accounts only: lua/osiris/devtools.lua
-- checks the account before any of these run). An "Osiris Plus" card in the
-- panel's Extras tab: switch your own account between Free and Plus, and
-- use up or reset today's free coach messages to test the locks.
--
--
-- A second card, "Give Plus", lets the owner give Plus to anyone for free
-- (there are no payments yet): search a name, @username or email, tap
-- "1 month" or "Forever", and take it back with "Remove". The person sees a
-- one-time gift screen the next time they open Osiris (public/js/plus.js).
--
-- Its own file for the same reason as topaz_dev.lua: devtools.lua loads
-- goals.lua, which loads plus.lua, so plus.lua can't load devtools.lua.

local M = {}
local common = require "osiris.common"
local devtools = require "osiris.devtools"
local plus = require "osiris.plus"

local cjson = require "cjson.safe"

local database_query = common.database_query

-- One person as the "Give Plus" card draws them.
local function person(row)
    return {
        id = tonumber(row.id),
        name = (row.name ~= nil and row.name ~= "") and row.name or nil,
        username = row.username,
        email = row.email,
        plan = row.source ~= cjson.null and row.source or nil,
        ends_at = type(row.ends_at) == "string" and row.ends_at or nil,
    }
end

local function people(rows)
    local list = {}
    for _, row in ipairs(rows or {}) do
        list[#list + 1] = person(row)
    end
    return setmetatable(list, cjson.empty_array_mt)
end

local PERSON_COLUMNS = [[
    person.id, person.profile_display_name AS name,
    person.profile_username AS username, person.email,
    member.source,
    to_char(member.ends_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS ends_at
]]

-- Everyone who has Plus right now except the owner's own account.
devtools.add_section(function(user)
    local rows = database_query([[
        SELECT ]] .. PERSON_COLUMNS .. [[
        FROM public.plus_members member
        JOIN public.auth_users person ON person.id = member.user_id
        WHERE member.user_id <> $1 AND (member.ends_at IS NULL OR member.ends_at > now())
        ORDER BY member.started_at DESC
        LIMIT 50
    ]], user.id)
    local members = people(rows)
    return {
        id = "plus_gift",
        title = "Give Plus",
        stats = { { label = "Have Plus", value = #members } },
        search = { action = "plus_find", placeholder = "Name, @username or email" },
        people = members,
    }
end)

devtools.add_action("plus_find", function(_, body)
    local query = type(body.query) == "string" and body.query:gsub("^%s+", ""):gsub("%s+$", ""):gsub("^@", "") or ""
    if #query < 1 or #query > 80 then
        return false, "Type a name, @username or email"
    end
    -- LIKE wildcards in the search are matched as plain characters.
    local pattern = query:lower():gsub("[\\%%_]", "\\%0")
    local rows = database_query([[
        SELECT ]] .. PERSON_COLUMNS .. [[
        FROM public.auth_users person
        LEFT JOIN public.plus_members member ON member.user_id = person.id
            AND (member.ends_at IS NULL OR member.ends_at > now())
        WHERE lower(person.profile_username) LIKE '%' || $1 || '%'
           OR lower(COALESCE(person.profile_display_name, '')) LIKE '%' || $1 || '%'
           OR person.email LIKE '%' || $1 || '%'
        ORDER BY (lower(person.profile_username) = $1 OR person.email = $1) DESC,
                 person.profile_username
        LIMIT 8
    ]], pattern)
    if not rows then
        return false
    end
    local found = people(rows)
    return true, #found == 0 and "Nobody found" or nil, { found = found }
end)

-- days = 30 for a month, nothing for forever. A paid plan (later) is never
-- changed from here.
devtools.add_action("plus_gift", function(_, body)
    local target = tonumber(body.user_id)
    if not target or target % 1 ~= 0 or target < 1 then
        return false, "Pick a person first"
    end
    -- 0 = forever (a nil would drop the parameter from the query).
    local days = body.days == nil and 0 or tonumber(body.days)
    if days ~= 0 and days ~= 30 and days ~= 365 then
        return false, "That length isn't one of the choices"
    end
    local rows = database_query([[
        INSERT INTO public.plus_members (user_id, source, ends_at, gift_seen)
        SELECT id, 'gift', CASE WHEN $2::int = 0 THEN NULL ELSE now() + make_interval(days => $2::int) END, false
        FROM public.auth_users WHERE id = $1
        ON CONFLICT (user_id) DO UPDATE
            SET source = 'gift', started_at = now(), ends_at = EXCLUDED.ends_at, gift_seen = false
            WHERE public.plus_members.source <> 'paid'
        RETURNING user_id
    ]], target, days)
    if not rows then
        return false
    end
    if not rows[1] then
        return false, "Couldn't give Plus to that account"
    end
    return true, days == 0 and "Plus forever, sent!" or "Plus for a month, sent!"
end)

devtools.add_action("plus_take", function(_, body)
    local target = tonumber(body.user_id)
    if not target or target % 1 ~= 0 or target < 1 then
        return false, "Pick a person first"
    end
    local done = database_query([[
        DELETE FROM public.plus_members WHERE user_id = $1 AND source <> 'paid'
    ]], target)
    return done ~= nil, "Plus removed"
end)

devtools.add_section(function(user)
    local status = plus.status(user.id)
    local rows = database_query([[
        SELECT (SELECT count(*) FROM public.user_progress_trees
                WHERE user_id = $1 AND tree_data IS NOT NULL) AS goals,
               (SELECT count(*) FROM public.plus_wishes) AS wishes
    ]], user.id)
    local counts = rows and rows[1] or {}
    local actions = {}
    if status.active then
        actions[#actions + 1] = { action = "plus_off", label = "Switch to Free" }
    else
        actions[#actions + 1] = { action = "plus_on", label = "Give me Plus" }
        actions[#actions + 1] = { action = "coach_use_all", label = "Use all coach messages" }
    end
    actions[#actions + 1] = { action = "coach_reset", label = "Reset coach messages" }
    actions[#actions + 1] = { action = "ad_again", label = "Show the ad again today" }
    return {
        id = "plus",
        title = "Osiris Plus",
        stats = {
            { label = "Plan", value = status.active and "Plus" or "Free" },
            { label = "Goals", value = (tonumber(counts.goals) or 0) .. "/" .. status.max_goals },
            { label = "Coach left today", value = status.coach_left or "unlimited" },
            -- Everyone who tapped "I want Plus", all accounts together.
            { label = "Want Plus", value = tonumber(counts.wishes) or 0 },
        },
        actions = actions,
    }
end)

devtools.add_action("plus_on", function(user)
    local done = database_query([[
        INSERT INTO public.plus_members (user_id, source) VALUES ($1, 'dev')
        ON CONFLICT (user_id) DO UPDATE SET source = 'dev', started_at = now(), ends_at = NULL
    ]], user.id)
    return done ~= nil, "You have Plus", { reload = true }
end)

devtools.add_action("plus_off", function(user)
    local done = database_query([[
        DELETE FROM public.plus_members WHERE user_id = $1
    ]], user.id)
    return done ~= nil, "Back to Free", { reload = true }
end)

devtools.add_action("coach_use_all", function(user)
    local done = database_query([[
        INSERT INTO public.coach_message_usage (user_id, day, messages)
        VALUES ($1, (now() AT TIME ZONE 'UTC')::date, $2)
        ON CONFLICT (user_id, day) DO UPDATE SET messages = EXCLUDED.messages
    ]], user.id, plus.FREE_COACH_MESSAGES)
    return done ~= nil, "No free coach messages left today", { reload = true }
end)

devtools.add_action("coach_reset", function(user)
    local done = database_query([[
        DELETE FROM public.coach_message_usage WHERE user_id = $1
    ]], user.id)
    return done ~= nil, "Coach messages reset", { reload = true }
end)

-- The ad screen remembers in the browser that it was shown today
-- (public/js/plus.js). This only tells the page to forget that.
devtools.add_action("ad_again", function()
    return true, "The ad shows after your next daily task", { reload = true, forget = "osiris_plus_ad_day" }
end)

return M
