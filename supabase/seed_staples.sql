-- ============================================================================
-- VANTYX — Built-In Staple Foods Seed Data
-- ============================================================================
-- Inserts default Nigerian & gym staple foods (user_id = NULL, is_favorite = true).
-- Safe to re-run: uses ON CONFLICT against idx_staple_foods_builtin_name.
-- ============================================================================

insert into public.staple_foods (
  user_id,
  name,
  category,
  serving_label,
  kcal,
  protein_g,
  carbs_g,
  fat_g,
  notes,
  is_favorite
)
values
  (
    null,
    'Boiled Eggs',
    'protein',
    '2 large',
    155,
    13,
    1,
    11,
    null,
    true
  ),
  (
    null,
    'Boiled Eggs (Power)',
    'protein',
    '3 large',
    230,
    19,
    2,
    16,
    null,
    true
  ),
  (
    null,
    'Fried Eggs',
    'protein',
    '2 large (1 tbsp oil)',
    260,
    13,
    1,
    22,
    null,
    true
  ),
  (
    null,
    'Stewed Beef',
    'protein',
    '2 medium pieces (~90g)',
    230,
    24,
    2,
    13,
    null,
    true
  ),
  (
    null,
    'Stewed Beef (Heavy)',
    'protein',
    '3 medium pieces (~135g)',
    345,
    36,
    3,
    20,
    null,
    true
  ),
  (
    null,
    'Ponmo in Stew',
    'protein',
    '2 medium pieces (~80g)',
    130,
    11,
    1,
    8,
    'Collagen protein (incomplete); pair with beef or eggs.',
    true
  ),
  (
    null,
    'White Rice',
    'carb',
    '1 cup cooked (~200g)',
    260,
    5,
    56,
    1,
    null,
    true
  ),
  (
    null,
    'White Rice (Double)',
    'carb',
    '2 cups cooked (~400g)',
    520,
    11,
    112,
    1,
    null,
    true
  ),
  (
    null,
    'Nigerian Tomato Stew',
    'other',
    '1 serving spoon (~80ml)',
    140,
    2,
    7,
    11,
    'Includes typical vegetable/palm oil base.',
    true
  ),
  (
    null,
    'Boiled Plantain',
    'carb',
    '1 medium finger (~150g)',
    180,
    2,
    47,
    0,
    null,
    true
  ),
  (
    null,
    'Fried Plantain (Dodo)',
    'carb',
    '1 medium finger (~120g)',
    280,
    1,
    45,
    11,
    null,
    true
  ),
  (
    null,
    'Rice, Stew & 2 Beef Combo',
    'combo',
    '1.5 cups rice + 1.5 spoons stew + 2 beef',
    830,
    35,
    96,
    31,
    null,
    true
  )
on conflict (name) where user_id is null
do update set
  category      = excluded.category,
  serving_label = excluded.serving_label,
  kcal          = excluded.kcal,
  protein_g     = excluded.protein_g,
  carbs_g       = excluded.carbs_g,
  fat_g         = excluded.fat_g,
  notes         = excluded.notes,
  is_favorite   = excluded.is_favorite;
