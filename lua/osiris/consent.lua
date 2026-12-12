-- Age, terms and AI consent: what an app store launch needs before people
-- can use Osiris (columns from db/migrations/020_launch_safety.sql).
--
--   Age     Osiris is for people aged 13 and up. In Sweden that is the age
--           a child can agree to data use on their own (GDPR art. 8 and the
--           Swedish data protection act). Asked as birth year + month, so
--           a 13th birthday later this year isn't counted early.
--   Terms   /terms and /privacy, accepted at sign-up. TERMS_VERSION goes up
--           when they change in a way that matters: everyone accepts again.
--   AI      What you write to the coach is sent to Groq (US). Apple asks for
--           a clear yes before that happens (guideline 5.1.2(i)), and the EU
--           AI Act asks that people know they talk to an AI. No yes = no
--           AI calls (require_ai below, used by progress.lua/step_proof.lua).
--
-- Email sign-up sends the age and terms with the form. Google sign-up and
-- accounts made before this ask once inside Osiris (js/consent.js), through
-- POST /api/auth/consent. Someone under 13 is told kindly and their account
-- is removed at once, the same way "Delete account" does it.

local common = require "osiris.common"

local M = {}
local respond = common.respond
local database_query = common.database_query

M.TERMS_VERSION = 1
M.MIN_AGE = 13

-- "ok", "too_young" or nil (not a real birth year and month).
-- now: os.date("!*t")-style table, for tests.
function M.check_age(year, month, now)
    year, month = tonumber(year), tonumber(month)
    if not year or not month or year % 1 ~= 0 or month % 1 ~= 0 or month < 1 or month > 12 then
        return nil
    end
    now = now or os.date("!*t")
    if year < now.year - 120 or year > now.year or (year == now.year and month > now.month) then
        return nil
    end
    -- Full years, counting a birthday in this month as passed (we don't ask
    -- for the day, so someone born later this month gets in a few days early).
    local age = now.year - year
    if month > now.month then age = age - 1 end
    return age >= M.MIN_AGE and "ok" or "too_young"
end

-- What still has to be asked of this user: { needs_age, needs_terms, ai }.
function M.status(user_id)
    local rows = database_query([[
        SELECT birth_year, terms_version, ai_consent_at IS NOT NULL AS ai
        FROM public.auth_users WHERE id = $1
    ]], user_id)
    local row = rows and rows[1]
    if not row then return nil end
    return {
        needs_age = row.birth_year == nil or row.birth_year == ngx.null,
        needs_terms = tonumber(row.terms_version) ~= M.TERMS_VERSION,
        ai = row.ai == true or row.ai == "t",
        terms_version = M.TERMS_VERSION,
    }
end

-- Saves birth year/month and the accepted terms version. Used by sign-up
-- and by the in-app question.
function M.save_age_and_terms(user_id, year, month)
    return database_query([[
        UPDATE public.auth_users
        SET birth_year = $2, birth_month = $3, terms_version = $4, terms_accepted_at = now()
        WHERE id = $1
        RETURNING id
    ]], user_id, tonumber(year), tonumber(month), M.TERMS_VERSION)
end

-- Has this user said yes to the AI coach?
function M.has_ai_consent(user_id)
    local rows = database_query(
        "SELECT ai_consent_at IS NOT NULL AS ai FROM public.auth_users WHERE id = $1", user_id)
    local row = rows and rows[1]
    return row ~= nil and (row.ai == true or row.ai == "t")
end

-- Call before anything that sends the user's text to the AI. Returns true
-- when it may go ahead; otherwise it has answered the request with 403
-- {ai_consent_required = true}, and the page shows the question
-- (js/consent.js) and sends the request again after a yes.
function M.require_ai(user)
    if M.has_ai_consent(user.id) then return true end
    respond(ngx.HTTP_FORBIDDEN, {
        error = "Your coach is an AI. Say OK to sending your words to it first.",
        ai_consent_required = true,
    })
    return false
end

local TOO_YOUNG_MESSAGE = "Osiris is for people aged 13 and up. Come back when you're 13!"
M.TOO_YOUNG_MESSAGE = TOO_YOUNG_MESSAGE

-- GET  /api/auth/consent                        -> status
-- POST {action:"accept", birthYear, birthMonth, acceptTerms:true}
-- POST {action:"ai", allow:true|false}
function M.handle_consent()
    local user, database_error = common.current_user()
    if database_error then
        return respond(ngx.HTTP_SERVICE_UNAVAILABLE, { error = "Authentication is temporarily unavailable." })
    end
    if not user then
        return respond(ngx.HTTP_UNAUTHORIZED, { error = "Please sign in to continue." })
    end
    local method = ngx.req.get_method()
    if method == "GET" then
        local status = M.status(user.id)
        if not status then
            return respond(ngx.HTTP_SERVICE_UNAVAILABLE, { error = "Could not load your settings." })
        end
        return respond(ngx.HTTP_OK, status)
    end
    if method ~= "POST" then
        return respond(ngx.HTTP_NOT_ALLOWED, { error = "Only GET and POST are supported." })
    end
    local body = common.read_json_body()
    if not body then
        return respond(ngx.HTTP_BAD_REQUEST, { error = "Send JSON." })
    end

    if body.action == "accept" then
        if body.acceptTerms ~= true then
            return respond(ngx.HTTP_BAD_REQUEST, { error = "Tick the box to accept the terms and privacy policy." })
        end
        local age = M.check_age(body.birthYear, body.birthMonth)
        if not age then
            return respond(ngx.HTTP_BAD_REQUEST, { error = "Pick the year and month you were born." })
        end
        if age == "too_young" then
            -- We may not keep data about someone under 13 without a
            -- parent's consent, so the account goes, like "Delete account".
            database_query("DELETE FROM public.auth_users WHERE id = $1", user.id)
            common.clear_cookie(common.SESSION_COOKIE, "/")
            return respond(ngx.HTTP_FORBIDDEN, { error = TOO_YOUNG_MESSAGE, too_young = true })
        end
        if not M.save_age_and_terms(user.id, body.birthYear, body.birthMonth) then
            return respond(ngx.HTTP_SERVICE_UNAVAILABLE, { error = "Could not save that. Try again." })
        end
        return respond(ngx.HTTP_OK, M.status(user.id))
    end

    if body.action == "ai" then
        if type(body.allow) ~= "boolean" then
            return respond(ngx.HTTP_BAD_REQUEST, { error = "Say yes or no." })
        end
        local saved = database_query([[
            UPDATE public.auth_users
            SET ai_consent_at = CASE WHEN $2 THEN COALESCE(ai_consent_at, now()) ELSE NULL END
            WHERE id = $1 RETURNING id
        ]], user.id, body.allow)
        if not saved then
            return respond(ngx.HTTP_SERVICE_UNAVAILABLE, { error = "Could not save that. Try again." })
        end
        return respond(ngx.HTTP_OK, M.status(user.id))
    end

    return respond(ngx.HTTP_BAD_REQUEST, { error = "Unknown action." })
end

return M
