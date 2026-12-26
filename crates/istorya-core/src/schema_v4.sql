CREATE VIRTUAL TABLE wiki_fts USING fts5(
  entity_id UNINDEXED,
  name,
  aliases,
  summary,
  fields,
  relationships,
  type_name,
  tokenize='unicode61 remove_diacritics 2'
);

INSERT INTO wiki_fts(entity_id, name, aliases, summary, fields, relationships, type_name)
SELECT
  e.id,
  e.name,
  COALESCE((
    SELECT group_concat(a.alias, ' ')
    FROM entity_aliases a
    WHERE a.entity_id = e.id
  ), ''),
  e.summary,
  COALESCE((
    SELECT group_concat(
      COALESCE(definition.label, f.field_key) || ' ' ||
      COALESCE(definition.section, '') || ' ' ||
      f.field_key || ' ' || f.value_json,
      ' '
    )
    FROM wiki_fields f
    LEFT JOIN entity_field_defs definition ON definition.id = f.field_def_id
    WHERE f.entity_id = e.id
  ), ''),
  COALESCE((
    SELECT group_concat(
      r.kind || ' ' || r.label || ' ' || r.description || ' ' ||
      COALESCE(r.start_date, '') || ' ' || COALESCE(r.end_date, ''),
      ' '
    )
    FROM relationships r
    WHERE r.from_entity_id = e.id OR r.to_entity_id = e.id
  ), ''),
  t.name
FROM wiki_entities e
JOIN wiki_entity_types t ON t.id = e.type_id;
