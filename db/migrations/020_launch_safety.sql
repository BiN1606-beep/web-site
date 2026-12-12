-- What a store launch needs (lua/osiris/consent.lua, lua/osiris/moderation.lua):
--
--   birth_year, birth_month  Osiris is for people aged 13 and up (the age a
--                            Swede can agree to data use on their own).
--                            Asked at sign-up; accounts made before this, or
--                            with Google, are asked once inside Osiris.
--   terms_version,           Which version of /terms and /privacy the person
--   terms_accepted_at        accepted, and when. A new TERMS_VERSION in
--                            consent.lua asks everyone again.
--   ai_consent_at            When they agreed that what they write to the AI
--                            coach is sent to Groq (Apple guideline 5.1.2(i)).
--                            NULL = not asked yet or said no: no AI calls.
--   banned_at                Closed by the owner for breaking the community
--                            rules (Dev tools > Reports). Can't sign in.
--
-- Reports get the date they were handled and what was done, so old handled
-- reports can be cleared out after a year (the privacy policy says so).

ALTER TABLE public.auth_users
    ADD COLUMN birth_year smallint CHECK (birth_year IS NULL OR birth_year BETWEEN 1900 AND 2100),
    ADD COLUMN birth_month smallint CHECK (birth_month IS NULL OR birth_month BETWEEN 1 AND 12),
    ADD COLUMN terms_version integer,
    ADD COLUMN terms_accepted_at timestamptz,
    ADD COLUMN ai_consent_at timestamptz,
    ADD COLUMN banned_at timestamptz;

ALTER TABLE public.user_reports
    ADD COLUMN resolved_at timestamptz,
    ADD COLUMN outcome text CHECK (outcome IS NULL OR outcome IN ('dismissed', 'content_removed', 'banned'));

CREATE INDEX user_reports_status_idx ON public.user_reports (status, created_at);
