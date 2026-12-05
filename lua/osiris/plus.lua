-- Osiris Plus: what a free account can do and what Plus adds.
--
-- The free core is always free: check-ins, streaks, the network, the step
-- game, orbs, friends and shared trees. Plus adds:
--   * more goals (FREE_GOALS -> PLUS_GOALS),
--   * "Keep evolving" (a bigger goal grown from a finished one),
--   * the weekly review by the AI coach,
--   * unlimited coach messages (free: FREE_COACH_MESSAGES a day),
--   * no ad screen after the daily task (the browser shows it, see
--     public/js/plus.js; it is only an ad for Plus itself for now).
--
-- Every lock is checked HERE, on the server. The browser only draws the
-- lock icons, so changing the page can never unlock anything.
--
-- There are no payments yet: Plus comes from the owner-only dev tools
-- (lua/osiris/plus_dev.lua) or a gift added by hand (see
-- db/migrations/017_osiris_plus.sql).

local M = {}
local common = require "osiris.common"

local database_query = common.database_query
local respond = common.respond

M.FREE_GOALS = 3
-- The network is drawn for at most 8 goals, so Plus stops there too.
M.PLUS_GOALS = 8
M.FREE_COACH_MESSAGES = 5

-- true when the account has Plus right now. A failed database read counts
-- as free: the free core keeps working either way.
function M.is_plus(user_id)
    local rows = database_query([[
        SELECT 1 FROM public.plus_members
        WHERE user_id = $1 AND (ends_at IS NULL OR ends_at > now())
    ]], user_id)
    return rows ~= nil and rows[1] ~= nil
end

function M.max_goals(user_id)
    return M.is_plus(user_id) and M.PLUS_GOALS or M.FREE_GOALS
end

-- Everything the page needs to draw the locks, in one read.
function M.status(user_id)
    local rows = database_query([[
        SELECT
            EXISTS (SELECT 1 FROM public.plus_members
                    WHERE user_id = $1 AND (ends_at IS NULL OR ends_at > now())) AS active,
            COALESCE((SELECT messages FROM public.coach_message_usage
                      WHERE user_id = $1 AND day = (now() AT TIME ZONE 'UTC')::date), 0) AS used,
            EXISTS (SELECT 1 FROM public.plus_wishes WHERE user_id = $1) AS wished,
            EXISTS (SELECT 1 FROM public.plus_members
                    WHERE user_id = $1 AND source = 'gift' AND NOT gift_seen
                      AND (ends_at IS NULL OR ends_at > now())) AS new_gift,
            (SELECT to_char(ends_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
               FROM public.plus_members WHERE user_id = $1
               AND (ends_at IS NULL OR ends_at > now())) AS ends_at
    ]], user_id)
    local row = rows and rows[1] or {}
    local active = row.active == true
    local used = tonumber(row.used) or 0
    return {
        active = active,
        wished = row.wished == true,
        -- Someone gave this account Plus and it hasn't seen the gift
        -- screen yet (public/js/plus.js shows it once).
        new_gift = row.new_gift == true or nil,
        -- When Plus ends; nil means no end date.
        ends_at = type(row.ends_at) == "string" and row.ends_at or nil,
        max_goals = active and M.PLUS_GOALS or M.FREE_GOALS,
        free_goals = M.FREE_GOALS,
        plus_goals = M.PLUS_GOALS,
        -- nil (left out of the JSON) means unlimited.
        coach_limit = (not active) and M.FREE_COACH_MESSAGES or nil,
        coach_left = (not active) and math.max(0, M.FREE_COACH_MESSAGES - used) or nil,
    }
end

-- The answer for a locked feature. 403 with plus_required tells the page to
-- open the Plus screen on that feature ("goals", "evolve", "review",
-- "coach").
local LOCKED_MESSAGES = {
    goals = "Free accounts can grow " .. M.FREE_GOALS .. " goals. Osiris Plus lets you grow up to "
        .. M.PLUS_GOALS .. ".",
    evolve = "Keep evolving is part of Osiris Plus.",
    review = "The weekly coach review is part of Osiris Plus.",
    coach = "You used today's " .. M.FREE_COACH_MESSAGES
        .. " free coach messages. They come back tomorrow, or get Osiris Plus for unlimited.",
}

function M.locked(feature, extra)
    local body = extra or {}
    body.error = LOCKED_MESSAGES[feature] or "This is part of Osiris Plus."
    body.plus_required = feature
    return respond(ngx.HTTP_FORBIDDEN, body)
end

-- Uses one coach message. Returns true when it may be sent, false when a
-- free account has none left today, nil when the database didn't answer.
-- The count goes up in the same statement that checks it, so two quick
-- messages can't both slip past the limit.
function M.use_coach_message(user_id)
    if M.is_plus(user_id) then
        return true
    end
    local rows = database_query([[
        INSERT INTO public.coach_message_usage AS usage (user_id, day, messages)
        VALUES ($1, (now() AT TIME ZONE 'UTC')::date, 1)
        ON CONFLICT (user_id, day) DO UPDATE SET messages = usage.messages + 1
        WHERE usage.messages < $2
        RETURNING messages
    ]], user_id, M.FREE_COACH_MESSAGES)
    if not rows then
        return nil
    end
    return rows[1] ~= nil
end

-- Gives a message back when the AI could not answer, so a broken AI
-- request doesn't cost a free user one of their messages.
function M.refund_coach_message(user_id)
    database_query([[
        UPDATE public.coach_message_usage SET messages = messages - 1
        WHERE user_id = $1 AND day = (now() AT TIME ZONE 'UTC')::date AND messages > 0
    ]], user_id)
end

-- "I want Plus": remembered so we know if payments are worth setting up.
function M.add_wish(user_id)
    return database_query([[
        INSERT INTO public.plus_wishes (user_id) VALUES ($1) ON CONFLICT DO NOTHING
    ]], user_id) ~= nil
end

-- The gift screen was shown: don't show it again.
function M.mark_gift_seen(user_id)
    return database_query([[
        UPDATE public.plus_members SET gift_seen = true WHERE user_id = $1
    ]], user_id) ~= nil
end

return M
