-- Dev tools for Osiris Plus (owner accounts only: lua/osiris/devtools.lua
-- checks the account before any of these run). An "Osiris Plus" card in the
-- panel's Extras tab: switch your own account between Free and Plus, and
-- use up or reset today's free coach messages to test the locks.
--
-- Its own file for the same reason as topaz_dev.lua: devtools.lua loads
-- goals.lua, which loads plus.lua, so plus.lua can't load devtools.lua.

local M = {}
local common = require "osiris.common"
local devtools = require "osiris.devtools"
local plus = require "osiris.plus"

local database_query = common.database_query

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
