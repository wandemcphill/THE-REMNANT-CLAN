-- 20261391000000: TRC Boxing Mixamo Skills and Victory Celebrations
-- Price good/exquisite 97-pack moves by match impact; reactions remain system-only.
-- All prices debit only through the existing gated, idempotent trc_bx_purchase_item RPC.

update public.trc_bx_catalog_items
set price_trc = case id
  when 'tech_check_hook' then 2500
  when 'tech_gazelle_punch' then 4500
  when 'tech_philly_shoulder_roll' then 3000
  when 'tech_rope_a_dope' then 2000
  when 'tech_dempsey_weave' then 2500
  when 'tech_liver_rip_combo' then 5000
  when 'anim_victory_fist_pump' then 500
  when 'anim_celebration_groove' then 500
  else price_trc
end,
updated_at = now()
where id in (
  'tech_check_hook','tech_gazelle_punch','tech_philly_shoulder_roll',
  'tech_rope_a_dope','tech_dempsey_weave','tech_liver_rip_combo',
  'anim_victory_fist_pump','anim_celebration_groove'
);

insert into public.trc_bx_catalog_items
  (id, category, sub_type, name, description, price_trc, is_consumable, grant_amount, payload, active, sort_order)
values
  ('tech_4_punch_combo','technique','combo','4 Punch Combo','Exquisite Mixamo combo skill · impact rating: match deciding.',5000,false,1,'{"techniqueId":"tech_4_punch_combo","animationId":"4_punch_combo","tier":"exquisite","sourceFile":"4 Punch Combo.fbx"}'::jsonb,true,100),
  ('tech_8_combo_punch','technique','combo','8 Combo Punch','Exquisite Mixamo combo skill · impact rating: match deciding.',5000,false,1,'{"techniqueId":"tech_8_combo_punch","animationId":"8_combo_punch","tier":"exquisite","sourceFile":"8 Combo Punch.fbx"}'::jsonb,true,101),
  ('tech_body_jab_cross_long','technique','combo','Body Jab Cross long','Exquisite Mixamo combo skill · impact rating: match deciding.',4000,false,1,'{"techniqueId":"tech_body_jab_cross_long","animationId":"body_jab_cross_long","tier":"exquisite","sourceFile":"Body Jab Cross long.fbx"}'::jsonb,true,102),
  ('tech_body_jab_cross_medium','technique','combo','Body Jab Cross medium','Good Mixamo combo skill · impact rating: high.',2500,false,1,'{"techniqueId":"tech_body_jab_cross_medium","animationId":"body_jab_cross_medium","tier":"good","sourceFile":"Body Jab Cross medium.fbx"}'::jsonb,true,103),
  ('tech_body_jab_cross_short','technique','combo','Body Jab Cross short','Good Mixamo combo skill · impact rating: useful.',1500,false,1,'{"techniqueId":"tech_body_jab_cross_short","animationId":"body_jab_cross_short","tier":"good","sourceFile":"Body Jab Cross short.fbx"}'::jsonb,true,104),
  ('tech_high_left_block','technique','defence','High Left Block','Good Mixamo defence skill · impact rating: useful.',1500,false,1,'{"techniqueId":"tech_high_left_block","animationId":"high_left_block","tier":"good","sourceFile":"high Left Block.fbx"}'::jsonb,true,105),
  ('tech_high_left_pivot','technique','footwork','High Left Pivot','Good Mixamo footwork skill · impact rating: high.',2000,false,1,'{"techniqueId":"tech_high_left_pivot","animationId":"high_left_pivot","tier":"good","sourceFile":"high Left Pivot.fbx"}'::jsonb,true,106),
  ('tech_high_right_block','technique','defence','High Right Block','Good Mixamo defence skill · impact rating: useful.',1500,false,1,'{"techniqueId":"tech_high_right_block","animationId":"high_right_block","tier":"good","sourceFile":"high Right Block.fbx"}'::jsonb,true,107),
  ('tech_high_right_pivot','technique','footwork','High Right Pivot','Good Mixamo footwork skill · impact rating: high.',2000,false,1,'{"techniqueId":"tech_high_right_pivot","animationId":"high_right_pivot","tier":"good","sourceFile":"high Right Pivot.fbx"}'::jsonb,true,108),
  ('tech_hook_to_body','technique','attack','Hook to body','Good Mixamo attack skill · impact rating: high.',2500,false,1,'{"techniqueId":"tech_hook_to_body","animationId":"hook_to_body","tier":"good","sourceFile":"Hook to body.fbx"}'::jsonb,true,109),
  ('tech_jab_cross_long','technique','combo','Jab Cross long','Exquisite Mixamo combo skill · impact rating: match deciding.',4000,false,1,'{"techniqueId":"tech_jab_cross_long","animationId":"jab_cross_long","tier":"exquisite","sourceFile":"Jab Cross long.fbx"}'::jsonb,true,110),
  ('tech_long_body_lead_jab','technique','attack','Long body Lead Jab','Good Mixamo attack skill · impact rating: useful.',1500,false,1,'{"techniqueId":"tech_long_body_lead_jab","animationId":"long_body_lead_jab","tier":"good","sourceFile":"long body Lead Jab.fbx"}'::jsonb,true,111),
  ('tech_long_hook_punch_to_body','technique','attack','Long hook punch to body','Exquisite Mixamo attack skill · impact rating: high.',3500,false,1,'{"techniqueId":"tech_long_hook_punch_to_body","animationId":"long_hook_punch_to_body","tier":"exquisite","sourceFile":"long hook punch to body.fbx"}'::jsonb,true,112),
  ('tech_long_hook_punch_to_the_head','technique','attack','Long hook punch to the head','Exquisite Mixamo attack skill · impact rating: match deciding.',4000,false,1,'{"techniqueId":"tech_long_hook_punch_to_the_head","animationId":"long_hook_punch_to_the_head","tier":"exquisite","sourceFile":"long hook punch to the head.fbx"}'::jsonb,true,113),
  ('tech_long_left_side_step','technique','footwork','Long Left Side Step','Good Mixamo footwork skill · impact rating: useful.',1000,false,1,'{"techniqueId":"tech_long_left_side_step","animationId":"long_left_side_step","tier":"good","sourceFile":"Long Left Side Step.fbx"}'::jsonb,true,114),
  ('tech_long_right_side_step','technique','footwork','Long Right Side Step','Good Mixamo footwork skill · impact rating: useful.',1000,false,1,'{"techniqueId":"tech_long_right_side_step","animationId":"long_right_side_step","tier":"good","sourceFile":"Long Right Side Step.fbx"}'::jsonb,true,115),
  ('tech_low_left_block','technique','defence','Low Left Block','Good Mixamo defence skill · impact rating: useful.',1500,false,1,'{"techniqueId":"tech_low_left_block","animationId":"low_left_block","tier":"good","sourceFile":"low Left Block.fbx"}'::jsonb,true,116),
  ('tech_low_left_pivot','technique','footwork','Low Left Pivot','Good Mixamo footwork skill · impact rating: high.',2000,false,1,'{"techniqueId":"tech_low_left_pivot","animationId":"low_left_pivot","tier":"good","sourceFile":"low Left Pivot.fbx"}'::jsonb,true,117),
  ('tech_low_right_block','technique','defence','Low Right Block','Good Mixamo defence skill · impact rating: useful.',1500,false,1,'{"techniqueId":"tech_low_right_block","animationId":"low_right_block","tier":"good","sourceFile":"low Right Block.fbx"}'::jsonb,true,118),
  ('tech_low_right_pivot','technique','footwork','Low Right Pivot','Good Mixamo footwork skill · impact rating: high.',2000,false,1,'{"techniqueId":"tech_low_right_pivot","animationId":"low_right_pivot","tier":"good","sourceFile":"low Right Pivot.fbx"}'::jsonb,true,119),
  ('tech_medium_jab_cross_to_the_head','technique','combo','Medium Jab Cross to the head','Good Mixamo combo skill · impact rating: high.',2500,false,1,'{"techniqueId":"tech_medium_jab_cross_to_the_head","animationId":"medium_jab_cross_to_the_head","tier":"good","sourceFile":"medium Jab Cross to the head.fbx"}'::jsonb,true,120),
  ('tech_medium_left_side_step','technique','footwork','Medium Left Side Step','Good Mixamo footwork skill · impact rating: useful.',1000,false,1,'{"techniqueId":"tech_medium_left_side_step","animationId":"medium_left_side_step","tier":"good","sourceFile":"Medium Left Side Step.fbx"}'::jsonb,true,121),
  ('tech_medium_right_side_step','technique','footwork','Medium Right Side Step','Good Mixamo footwork skill · impact rating: useful.',1000,false,1,'{"techniqueId":"tech_medium_right_side_step","animationId":"medium_right_side_step","tier":"good","sourceFile":"Medium Right Side Step.fbx"}'::jsonb,true,122),
  ('tech_mid_body_jab','technique','attack','Mid body jab','Good Mixamo attack skill · impact rating: useful.',1000,false,1,'{"techniqueId":"tech_mid_body_jab","animationId":"mid_body_jab","tier":"good","sourceFile":"mid body jab.fbx"}'::jsonb,true,123),
  ('tech_mid_hook_punch_to_the_body','technique','attack','Mid hook punch to the body','Good Mixamo attack skill · impact rating: high.',2000,false,1,'{"techniqueId":"tech_mid_hook_punch_to_the_body","animationId":"mid_hook_punch_to_the_body","tier":"good","sourceFile":"mid hook punch to the body.fbx"}'::jsonb,true,124),
  ('tech_mid_hook_punch_to_the_head','technique','attack','Mid hook punch to the head','Good Mixamo attack skill · impact rating: high.',2500,false,1,'{"techniqueId":"tech_mid_hook_punch_to_the_head","animationId":"mid_hook_punch_to_the_head","tier":"good","sourceFile":"mid hook punch to the head.fbx"}'::jsonb,true,125),
  ('tech_short_hook_punch_to_body','technique','attack','Short hook punch to body','Good Mixamo attack skill · impact rating: useful.',1500,false,1,'{"techniqueId":"tech_short_hook_punch_to_body","animationId":"short_hook_punch_to_body","tier":"good","sourceFile":"short hook punch to body.fbx"}'::jsonb,true,126),
  ('tech_short_jab_cross','technique','combo','Short Jab Cross','Good Mixamo combo skill · impact rating: useful.',1500,false,1,'{"techniqueId":"tech_short_jab_cross","animationId":"short_jab_cross","tier":"good","sourceFile":"short Jab Cross.fbx"}'::jsonb,true,127),
  ('tech_uppercut_to_the_body','technique','attack','Uppercut to the body','Good Mixamo attack skill · impact rating: high.',2500,false,1,'{"techniqueId":"tech_uppercut_to_the_body","animationId":"uppercut_to_the_body","tier":"good","sourceFile":"uppercut to the body.fbx"}'::jsonb,true,128),
  ('tech_zombie_punching','technique','attack','Zombie Punching','Good Mixamo attack skill · impact rating: useful.',2000,false,1,'{"techniqueId":"tech_zombie_punching","animationId":"zombie_punching","tier":"good","sourceFile":"Zombie Punching.fbx"}'::jsonb,true,129),
  ('anim_celebration_backflip','animation','victory_dance','Backflip','A full backflip after a decisive win.',500,false,1,'{"animationId":"celebration_backflip","slot":"victory"}'::jsonb,true,50),
  ('anim_celebration_bboy_hip_hop_move','animation','victory_dance','B-boy Hip-Hop Move','A sharp B-boy breakdance victory finish.',500,false,1,'{"animationId":"celebration_bboy_hip_hop_move","slot":"victory"}'::jsonb,true,51),
  ('anim_celebration_house_dancing','animation','victory_dance','House Dance','A flowing house-dance celebration.',500,false,1,'{"animationId":"celebration_house_dancing","slot":"victory"}'::jsonb,true,52),
  ('anim_celebration_moonwalk','animation','victory_dance','Moonwalk','A classic moonwalk victory celebration.',500,false,1,'{"animationId":"celebration_moonwalk","slot":"victory"}'::jsonb,true,53),
  ('anim_celebration_robot_hip_hop_dance','animation','victory_dance','Robot Hip-Hop Dance','A robotic hip-hop celebration.',500,false,1,'{"animationId":"celebration_robot_hip_hop_dance","slot":"victory"}'::jsonb,true,54),
  ('anim_celebration_silly_dancing','animation','victory_dance','Silly Dance','A playful, crowd-friendly victory dance.',500,false,1,'{"animationId":"celebration_silly_dancing","slot":"victory"}'::jsonb,true,55),
  ('anim_celebration_tai_chi_dance','animation','victory_dance','Tai Chi Flow','A controlled, expressive Tai Chi celebration.',500,false,1,'{"animationId":"celebration_tai_chi_dance","slot":"victory"}'::jsonb,true,56)
on conflict (id) do update set
  category = excluded.category,
  sub_type = excluded.sub_type,
  name = excluded.name,
  description = excluded.description,
  price_trc = excluded.price_trc,
  is_consumable = false,
  grant_amount = 1,
  payload = excluded.payload,
  active = true,
  sort_order = excluded.sort_order,
  updated_at = now();

-- Keep system reactions, knockdowns, recoveries and default stance animations free.
-- They are not shop skills and are never inserted into the paid technique catalogue.
