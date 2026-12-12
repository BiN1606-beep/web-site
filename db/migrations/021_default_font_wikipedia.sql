-- The default font for headings and text is now the one Wikipedia uses
-- (your device's sans-serif font, font id "wikipedia"). Settings saves
-- the whole look at once, so most saved looks still hold the old default
-- fonts (Fraunces headings, IBM Plex Sans text) even when the person only
-- changed the color theme. Move those to the new default; any other font
-- someone picked (like OpenDyslexic) is kept.
UPDATE public.auth_users
SET appearance = jsonb_set(appearance, '{heading_font}', '"wikipedia"')
WHERE appearance ->> 'heading_font' = 'fraunces';

UPDATE public.auth_users
SET appearance = jsonb_set(appearance, '{text_font}', '"wikipedia"')
WHERE appearance ->> 'text_font' = 'ibm-plex-sans';
