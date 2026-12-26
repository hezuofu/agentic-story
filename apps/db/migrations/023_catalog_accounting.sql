BEGIN;

ALTER TABLE story_credit_packages
  ADD COLUMN grant_credits integer CHECK (grant_credits > 0),
  ADD COLUMN price_minor integer CHECK (price_minor >= 0);

-- Convert the existing catalog display values once. Unrecognized values remain unsellable.
WITH legacy AS (
  SELECT workspace_id,id,
    CASE kind WHEN 'general' THEN credits
      WHEN 'subscription' THEN substring(description FROM '^每月 ([0-9,]+) 积分')
      WHEN 'upgrade' THEN meta_json->>'monthly' END AS grant_text,
    substring(price FROM '^¥[ ]*([0-9]{1,7})([ ]*/[ ]*月)?$') AS price_text
  FROM story_credit_packages
)
UPDATE story_credit_packages p SET
  grant_credits = CASE WHEN legacy.grant_text ~ '^[1-9][0-9]{0,7}$|^[1-9][0-9]{0,2}(,[0-9]{3}){1,2}$'
    THEN replace(legacy.grant_text, ',', '')::int END,
  price_minor = legacy.price_text::int * 100
FROM legacy WHERE (p.workspace_id,p.id) = (legacy.workspace_id,legacy.id);

ALTER TABLE story_credit_orders
  ADD COLUMN price_minor integer CHECK (price_minor >= 0),
  ADD COLUMN payment_mode text NOT NULL DEFAULT 'legacy' CHECK (payment_mode IN ('legacy','simulation')),
  ADD CHECK (payment_mode <> 'simulation' OR (package_id IS NOT NULL AND price_minor IS NOT NULL));
DELETE FROM story_credit_orders WHERE id IN ('ord-seed-1','ord-seed-2') AND package_id IS NULL;

COMMIT;
