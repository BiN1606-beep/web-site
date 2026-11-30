-- Osiris Plus: the paid plan (no real payments yet).
--
-- The free core stays free: check-ins, streaks, the network, the step game,
-- orbs, friends and shared trees. Plus adds more goals, "Keep evolving",
-- the weekly coach review, unlimited coach chat and no ad screen after a
-- daily task. Everything is checked on the server (lua/osiris/plus.lua):
-- the browser only shows the locks.
--
-- There are no payments yet, so the only way to get Plus today is the
-- owner-only dev tools ('dev') or a gift by hand ('gift'). 'paid' is for
-- later, when a payment provider is connected.

CREATE TABLE public.plus_members (
    user_id bigint PRIMARY KEY REFERENCES public.auth_users(id) ON DELETE CASCADE,
    source text NOT NULL CHECK (source IN ('dev', 'gift', 'paid')),
    started_at timestamptz NOT NULL DEFAULT now(),
    -- NULL = no end date. A paid plan would set the end of the period.
    ends_at timestamptz
);

-- How many coach messages (chat, help, adjust) each user sent per day.
-- Free accounts get a few a day; the AI is the one cost that grows with
-- users. The day is the server's UTC date, so it can't be moved by
-- changing the phone's clock.
CREATE TABLE public.coach_message_usage (
    user_id bigint NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
    day date NOT NULL,
    messages integer NOT NULL DEFAULT 0 CHECK (messages >= 0),
    PRIMARY KEY (user_id, day)
);

-- People who tapped "I want Plus" before it can be bought, so we know if
-- it's worth setting up payments.
CREATE TABLE public.plus_wishes (
    user_id bigint PRIMARY KEY REFERENCES public.auth_users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now()
);
