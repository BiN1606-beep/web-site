-- Proof that a step was really done. Tapping tasks off is easy without
-- doing them, so finishing a step now asks for proof, in the way each
-- person picks in Settings > "Proof it's done" (lua/osiris/step_proof.lua):
--
--   coach  write one line about what you did; the AI coach checks it fits
--   timer  the step's time must pass after Start before it can be finished
--   hold   hold a button for a few seconds: "I really did it"
--   photo  snap a photo of what you did
--
-- The line and the (small, shrunk on the phone) photo are kept with the
-- completion so you can look back at them on the finished step's dot.
-- Only the owner sees them; friends' networks don't include them.
-- Steps finished before this migration have neither (NULL).

ALTER TABLE public.auth_users
    ADD COLUMN proof_mode text NOT NULL DEFAULT 'coach'
        CHECK (proof_mode IN ('coach', 'timer', 'hold', 'photo'));

ALTER TABLE public.step_completions
    ADD COLUMN proof text CHECK (proof IS NULL OR char_length(proof) <= 160),
    -- A data: URL of a JPEG, at most about 70 KB.
    ADD COLUMN proof_photo text CHECK (proof_photo IS NULL OR length(proof_photo) <= 100000);

-- When a step was started (the lesson's task card opened), for the timer
-- proof: the step can only be finished once its time has passed. One row
-- per step; starting again keeps the first time.
CREATE TABLE public.step_starts (
    goal_id bigint NOT NULL REFERENCES public.user_progress_trees(id) ON DELETE CASCADE,
    user_id bigint NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
    step_index integer NOT NULL CHECK (step_index >= 0),
    started_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (goal_id, step_index)
);
