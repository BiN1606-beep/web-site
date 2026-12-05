-- Gifted Osiris Plus: the owner can give Plus to any account from the dev
-- tools (lua/osiris/plus_dev.lua). The person sees a one-time "You got
-- Osiris Plus!" screen the next time they open the app; gift_seen
-- remembers that they saw it. Plus that isn't a gift starts as seen.

ALTER TABLE public.plus_members
    ADD COLUMN gift_seen boolean NOT NULL DEFAULT true;
