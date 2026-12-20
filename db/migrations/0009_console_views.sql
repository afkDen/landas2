-- console: what the console database role may read (SPEC AC21; THREAT_MODEL C1, C2, C4, C5, §6.7).
-- console_ro gets three things and nothing else: the jurisdiction boundaries it already reads (public PSGC data), the
-- view of verified barriers and their repairs, and one definer function that returns the busy-area grid with the
-- 5-people rule and rounding already applied. Every row is limited to the officer's areas, which the server names
-- per transaction in the setting app.psgc_scope ('*' for an admin, otherwise area numbers separated by commas).
-- With the setting missing or malformed the view returns no rows and the function refuses: a query that forgets the
-- scope fails closed.

-- The officer's areas for this transaction. Anything that is not '*' or a 9-10 digit area number is dropped.
CREATE FUNCTION console_scope() RETURNS text[]
LANGUAGE sql STABLE PARALLEL SAFE SET search_path = pg_catalog, public AS $$
  SELECT coalesce(array_agg(c), '{}'::text[])
  FROM unnest(string_to_array(coalesce(current_setting('app.psgc_scope', true), ''), ',')) AS c
  WHERE c ~ '^(\*|[0-9]{9,10})$'
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION console_scope() FROM PUBLIC;
--> statement-breakpoint

-- Verified barriers (C5): infrastructure facts only. No reporter, vote, walker note, photo storage key or time finer
-- than the date. The point is rounded to 5 decimals (about 1 m), as the console has always shown it. `recency` keeps
-- the console's "newest confirmed first" order without exposing the time of day. The repair columns come from the
-- latest repair row, without the officer's account. security_barrier: the scope filter runs before any condition a
-- caller adds, so a crafted WHERE cannot see rows outside the scope.
CREATE VIEW console_barriers_v WITH (security_barrier = true) AS
SELECT b.id, b.kind, b.report_status, b.revision, b.lon, b.lat,
  st_setsrid(st_makepoint(b.lon, b.lat), 4326) AS geom,
  b.confirmed_on, b.closed_on, b.repair_status, b.repair_note, b.repair_changed_on, b.still_there, b.photo,
  b.place, b.area_code,
  row_number() OVER (ORDER BY b.verified_at DESC NULLS LAST, b.id)::int AS recency
FROM (
  SELECT r.id, r.category AS kind, r.status AS report_status, r.revision, r.verified_at,
    round(st_x(r.geom)::numeric, 5)::float8 AS lon, round(st_y(r.geom)::numeric, 5)::float8 AS lat,
    to_char(r.verified_at AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD') AS confirmed_on,
    to_char(r.closed_at AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD') AS closed_on,
    rp.status AS repair_status, rp.note AS repair_note,
    to_char(rp.updated_at AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD') AS repair_changed_on,
    (SELECT count(*) FROM public.report_votes v
      WHERE v.report_id = r.id AND v.kind <> 'cleared' AND v.created_at > rp.updated_at)::int AS still_there,
    (SELECT p.public_url FROM public.photos p
      WHERE p.report_id = r.id AND p.status = 'approved' AND p.hidden_at IS NULL AND p.public_url IS NOT NULL LIMIT 1) AS photo,
    (SELECT j.name FROM public.jurisdictions j
      WHERE j.level = 'bgy' AND j.geom IS NOT NULL AND st_contains(j.geom, r.geom) LIMIT 1) AS place,
    (SELECT j.psgc_code FROM public.jurisdictions j
      WHERE j.geom IS NOT NULL AND st_contains(j.geom, r.geom)
      ORDER BY CASE j.level WHEN 'bgy' THEN 0 WHEN 'submun' THEN 1 WHEN 'mun' THEN 2 WHEN 'city' THEN 2 WHEN 'prov' THEN 3 ELSE 4 END
      LIMIT 1) AS area_code
  FROM public.reports r
  CROSS JOIN (SELECT console_scope() AS codes) sc
  LEFT JOIN LATERAL (
    SELECT x.status, x.note, x.updated_at FROM public.repairs x WHERE x.report_id = r.id ORDER BY x.updated_at DESC LIMIT 1
  ) rp ON true
  WHERE r.tier = 'permanent' AND r.merged_into IS NULL
    AND (r.status = 'verified'
      OR (r.status = 'pending' AND rp.status = 'scheduled')
      OR (rp.status IS NOT NULL AND r.status = 'cleared' AND r.closed_at > statement_timestamp() - interval '90 days'))
    AND ('*' = ANY (sc.codes)
      OR EXISTS (SELECT 1 FROM public.jurisdictions j
        WHERE j.psgc_code = ANY (sc.codes) AND j.geom IS NOT NULL AND st_contains(j.geom, r.geom)))
) b;
--> statement-breakpoint

-- The busy-area grid for one area (C1, C2). Runs with the owner's rights so it can count people, and returns only
-- what an officer may see: squares with at least 5 different people, counts rounded to the nearest 5 (never below 5),
-- the most common hazard kind and the barangay name, plus how many squares were held back. The window is fixed here
-- (the twelve calendar months before this one plus this month, up to the start of today in Manila), so a caller
-- cannot narrow it. Refuses an area outside app.psgc_scope.
CREATE FUNCTION console_heatmap(p_code text, p_category text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  kinds constant text[] := ARRAY['blocked_sidewalk', 'broken_surface', 'no_curb_ramp', 'flooding', 'construction', 'light_out'];
  cell constant float8 := 0.0025;
  codes text[] := public.console_scope();
  manila timestamp := statement_timestamp() AT TIME ZONE 'Asia/Manila';
  v_until timestamptz := date_trunc('day', manila) AT TIME ZONE 'Asia/Manila';
  v_since timestamptz := (date_trunc('month', manila) - interval '12 months') AT TIME ZONE 'Asia/Manila';
  result jsonb;
BEGIN
  IF p_category IS NOT NULL AND NOT (p_category = ANY (kinds)) THEN
    RAISE EXCEPTION 'unknown problem kind' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT ('*' = ANY (codes) OR EXISTS (
    WITH RECURSIVE up AS (
      SELECT j.psgc_code, j.parent, 0 AS depth FROM public.jurisdictions j WHERE j.psgc_code = p_code
      UNION ALL
      SELECT j.psgc_code, j.parent, up.depth + 1 FROM public.jurisdictions j JOIN up ON j.psgc_code = up.parent WHERE up.depth < 8
    )
    SELECT 1 FROM up WHERE up.psgc_code = ANY (codes)
  )) THEN
    RAISE EXCEPTION 'permission denied: area outside the console scope' USING ERRCODE = 'insufficient_privilege';
  END IF;

  WITH area AS (SELECT geom FROM public.jurisdictions WHERE psgc_code = p_code AND geom IS NOT NULL),
  pts AS (
    SELECT r.id, r.category, r.reporter_id,
      floor(st_x(r.geom) / cell)::int AS x, floor(st_y(r.geom) / cell)::int AS y
    FROM public.reports r, area
    WHERE r.geom && st_expand(area.geom, cell)
      AND r.created_at >= v_since AND r.created_at < v_until
      AND r.merged_into IS NULL AND r.status NOT IN ('rejected', 'merged', 'held')
      AND (p_category IS NULL OR r.category = p_category)
  ),
  squares AS (
    SELECT s.x, s.y, st_setsrid(st_makepoint((s.x + 0.5) * cell, (s.y + 0.5) * cell), 4326) AS centre
    FROM (SELECT DISTINCT x, y FROM pts) s
  ),
  inside AS (SELECT s.* FROM squares s, area WHERE st_contains(area.geom, s.centre)),
  people AS (
    SELECT p.x, p.y, p.reporter_id AS person FROM pts p JOIN public.users u ON u.id = p.reporter_id
    WHERE u.trust >= 0 AND u.deleted_at IS NULL
    UNION
    SELECT p.x, p.y, v.user_id FROM pts p JOIN public.report_votes v ON v.report_id = p.id
    WHERE v.user_id IS NOT NULL AND v.kind <> 'cleared' AND v.weight > 0
  ),
  counted AS (
    SELECT i.x, i.y,
      (SELECT count(DISTINCT q.person) FROM people q WHERE q.x = i.x AND q.y = i.y)::int AS n,
      (SELECT p.category FROM pts p WHERE p.x = i.x AND p.y = i.y GROUP BY p.category ORDER BY count(*) DESC, p.category LIMIT 1) AS top,
      (SELECT j.name FROM public.jurisdictions j
        WHERE j.level = 'bgy' AND j.geom IS NOT NULL AND st_contains(j.geom, i.centre) LIMIT 1) AS place
    FROM inside i
  ),
  judged AS (SELECT c.*, (c.n >= 5 AND c.top = ANY (kinds)) AS shown FROM counted c)
  SELECT jsonb_build_object(
    'since', v_since,
    'until', v_until,
    'hidden', count(*) FILTER (WHERE NOT shown),
    'cells', coalesce(jsonb_agg(jsonb_build_object(
        'x', x, 'y', y, 'people', greatest(5, round(n / 5.0) * 5)::int, 'top', top, 'place', place
      ) ORDER BY x, y) FILTER (WHERE shown), '[]'::jsonb))
  INTO result
  FROM judged;
  RETURN result;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION console_heatmap(text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION console_scope(), console_heatmap(text, text) TO console_ro;
--> statement-breakpoint
GRANT SELECT ON console_barriers_v TO console_ro;
--> statement-breakpoint
-- The API role does not need the console objects; the console role keeps jurisdictions (migration 0002) and gets
-- nothing on any table that holds people, reports, votes, photos, repairs, trips, Hatid, backups or push data.
REVOKE ALL ON console_barriers_v FROM app_rw, snapshot_ro;
