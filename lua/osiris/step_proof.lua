-- Proof that a step was really done.
--
-- Tapping a step's tasks off is easy without doing them, so finishing a
-- step asks for proof. Everyone picks the way that suits them in
-- Settings > "Proof it's done" (public/js/step-proof.js); it is saved on
-- the account (auth_users.proof_mode, migration 019):
--
--   coach  write one line about what you did; the AI coach checks that it
--          fits the step (coach.check_step_proof). The default.
--   timer  the step's time has to pass after you start it. The start is
--          saved here on the server (step_starts), so reloading the page or
--          changing the phone's clock doesn't skip the wait.
--   hold   hold a button for a few seconds: "I really did it". An honest
--          promise, nothing to check on the server.
--   photo  snap a photo of what you did. The phone shrinks it to a small
--          JPEG first, so it fits in the database (at most ~70 KB).
--
-- progress.lua calls M.check before a step counts as done.

local common = require "osiris.common"
local coach = require "osiris.coach"
local consent = require "osiris.consent"

local M = {}
local respond = common.respond
local database_query = common.database_query

M.MODES = { coach = true, timer = true, hold = true, photo = true }
M.DEFAULT_MODE = "coach"

function M.load_mode(user_id)
    local rows = database_query("SELECT proof_mode FROM public.auth_users WHERE id = $1", user_id)
    local mode = rows and rows[1] and rows[1].proof_mode
    return M.MODES[mode] and mode or M.DEFAULT_MODE
end

-- POST {action:"proof_mode", mode:"timer"}
function M.save_mode(user, body)
    if not M.MODES[body.mode] then
        return respond(ngx.HTTP_BAD_REQUEST, { error = "Pick one of the ways to show a step is done." })
    end
    local saved = database_query("UPDATE public.auth_users SET proof_mode = $2 WHERE id = $1 RETURNING proof_mode",
        user.id, body.mode)
    if not saved or not saved[1] then
        return respond(ngx.HTTP_SERVICE_UNAVAILABLE, { error = "Could not save your choice." })
    end
    return respond(ngx.HTTP_OK, { proof_mode = saved[1].proof_mode })
end

-- Minutes in a text like "15 min", "Walk 10 minutes" or "1 hour", or nil.
local function minutes_in(text)
    if type(text) ~= "string" then return nil end
    local lower = text:lower()
    local hours = lower:match("(%d+)%s*h")
    local minutes = lower:match("(%d+)%s*min")
    if minutes then return tonumber(minutes) end
    if hours then return tonumber(hours) * 60 end
    return nil
end

-- How long the timer proof waits after Start, in seconds: two thirds of
-- the step's time (people are sometimes quicker than the estimate), at
-- least 1 minute and at most 45. A step without a time waits 3 minutes.
function M.required_seconds(step)
    local minutes = minutes_in(step and step.time)
    if not minutes and step and type(step.tasks) == "table" then
        local total = 0
        for _, task in ipairs(step.tasks) do
            total = total + (minutes_in(task) or 0)
        end
        if total > 0 then minutes = total end
    end
    if not minutes then return 180 end
    return math.max(60, math.min(45 * 60, math.floor(minutes * 60 * 2 / 3)))
end

-- Seconds left before the current step may be finished (timer proof), or
-- nil when it hasn't been started.
local function seconds_left(row, step)
    local rows = database_query([[
        SELECT GREATEST(0, ceil($3::integer - extract(epoch FROM now() - started_at)))::integer AS left_seconds
        FROM public.step_starts
        WHERE goal_id = $1 AND step_index = $2
    ]], tonumber(row.id), tonumber(row.completed_count) or 0, M.required_seconds(step))
    return rows and rows[1] and tonumber(rows[1].left_seconds) or nil
end

-- POST {action:"start_step", expectedStep:n}: the lesson's task card was
-- opened. The first start counts; asking again just says what's left.
function M.start_step(user, row, step, body)
    local step_index = tonumber(row.completed_count) or 0
    if tonumber(body.expectedStep) ~= step_index then
        return respond(ngx.HTTP_CONFLICT, { error = "Your progress changed in another session." })
    end
    local saved = database_query([[
        INSERT INTO public.step_starts (goal_id, user_id, step_index)
        VALUES ($1, $2, $3)
        ON CONFLICT (goal_id, step_index) DO NOTHING
    ]], tonumber(row.id), user.id, step_index)
    local left = saved and seconds_left(row, step)
    if not left then
        return respond(ngx.HTTP_SERVICE_UNAVAILABLE, { error = "Could not start the step." })
    end
    return respond(ngx.HTTP_OK, { wait_left = left, wait_total = M.required_seconds(step) })
end

-- A photo must be a JPEG data: URL made by the page (step-proof.js).
local function valid_photo(value)
    return type(value) == "string" and #value <= 100000 and #value > 200
        and value:match("^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$") ~= nil
end

-- Checks the proof for finishing the current step in the user's chosen
-- way. Returns { text = line or nil, photo = data URL or nil, reply =
-- coach's cheer or nil } when it may be finished. Otherwise it has
-- already answered the request and returns nil.
function M.check(user, row, tree, step, body)
    local mode = M.load_mode(user.id)
    if body.proofMode ~= nil and body.proofMode ~= mode then
        -- The page has an old choice (changed on another device): it
        -- reloads the choice and asks again.
        respond(ngx.HTTP_CONFLICT, { error = "Your proof setting changed. Try again.", proof_mode = mode })
        return nil
    end
    if mode == "coach" then
        local text = coach.tidy_proof(body.proof)
        if not text then
            respond(ngx.HTTP_BAD_REQUEST, {
                error = "Write a few words about what you did (3-160 characters).",
                proof_required = true,
            })
            return nil
        end
        -- The coach (an AI) reads the line, so the user's OK is needed.
        if not consent.require_ai(user) then return nil end
        local verdict = coach.check_step_proof(tree.goal, step, text)
        if not verdict.ok then
            respond(422, { error = verdict.reply, proof_rejected = true })
            return nil
        end
        return { text = text, reply = verdict.reply }
    end
    if mode == "timer" then
        local left = seconds_left(row, step)
        if left == nil or left > 0 then
            respond(422, {
                error = left and "Not yet! The timer is still running." or "Start the step first.",
                proof_rejected = true,
                wait_left = left or M.required_seconds(step),
            })
            return nil
        end
        return {}
    end
    if mode == "photo" then
        if not valid_photo(body.photo) then
            respond(ngx.HTTP_BAD_REQUEST, { error = "Snap a photo of what you did first.", proof_required = true })
            return nil
        end
        return { photo = body.photo }
    end
    -- hold: the promise was made on the page.
    if body.held ~= true then
        respond(ngx.HTTP_BAD_REQUEST, { error = "Hold the button to confirm.", proof_required = true })
        return nil
    end
    return {}
end

-- GET ?action=step_photo&goal=12&step=3: one of your own proof photos.
function M.load_photo(user, args)
    local goal_id = tonumber(args.goal)
    local step_index = tonumber(args.step)
    if not goal_id or not step_index or step_index % 1 ~= 0 then
        return respond(ngx.HTTP_BAD_REQUEST, { error = "Which photo?" })
    end
    local rows = database_query([[
        SELECT proof_photo FROM public.step_completions
        WHERE user_id = $1 AND goal_id = $2 AND step_index = $3 AND proof_photo IS NOT NULL
    ]], user.id, goal_id, step_index)
    if not rows then
        return respond(ngx.HTTP_SERVICE_UNAVAILABLE, { error = "Could not load the photo." })
    end
    if not rows[1] then
        return respond(ngx.HTTP_NOT_FOUND, { error = "No photo for this step." })
    end
    return respond(ngx.HTTP_OK, { photo = rows[1].proof_photo })
end

return M
