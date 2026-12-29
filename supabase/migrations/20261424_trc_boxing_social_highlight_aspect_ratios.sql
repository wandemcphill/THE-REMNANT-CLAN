-- TRC Boxing social highlight exports support the standard portrait,
-- square and landscape upload canvases without losing the selected format.
alter table public.trc_bx_highlights
  drop constraint if exists trc_bx_highlights_aspect_ratio_check;

alter table public.trc_bx_highlights
  add constraint trc_bx_highlights_aspect_ratio_check
  check (aspect_ratio in ('9:16', '4:5', '1:1', '16:9'));
