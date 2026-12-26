CREATE TABLE entity_templates (
  id                 TEXT PRIMARY KEY,
  name               TEXT NOT NULL,
  description        TEXT NOT NULL DEFAULT '',
  parent_template_id TEXT REFERENCES entity_templates(id) ON DELETE SET NULL,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL
);

CREATE TABLE entity_field_defs (
  id              TEXT PRIMARY KEY,
  template_id     TEXT NOT NULL REFERENCES entity_templates(id) ON DELETE CASCADE,
  field_key       TEXT NOT NULL,
  label           TEXT NOT NULL,
  field_type      TEXT NOT NULL CHECK (
                    field_type IN ('text','rich_text','number','date','boolean',
                                   'dropdown','multiselect','entity_ref',
                                   'attachment','url','list','table')
                  ),
  required        INTEGER NOT NULL DEFAULT 0,
  default_json    TEXT,
  options_json    TEXT NOT NULL DEFAULT '[]',
  validation_json TEXT NOT NULL DEFAULT '{}',
  section         TEXT NOT NULL DEFAULT '',
  sort_order      INTEGER NOT NULL DEFAULT 0,
  visibility      TEXT NOT NULL DEFAULT 'inherit',
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  UNIQUE(template_id, field_key)
);
CREATE INDEX idx_entity_field_defs_template ON entity_field_defs(template_id);

ALTER TABLE wiki_entity_types ADD COLUMN description TEXT NOT NULL DEFAULT '';
ALTER TABLE wiki_entity_types ADD COLUMN icon TEXT;
ALTER TABLE wiki_entity_types ADD COLUMN color TEXT;
ALTER TABLE wiki_entity_types ADD COLUMN is_builtin INTEGER NOT NULL DEFAULT 0;
ALTER TABLE wiki_entity_types ADD COLUMN template_id TEXT REFERENCES entity_templates(id);
ALTER TABLE wiki_entity_types ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE wiki_entity_types ADD COLUMN created_at TEXT NOT NULL DEFAULT '';
ALTER TABLE wiki_entity_types ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';

ALTER TABLE wiki_entities ADD COLUMN summary TEXT NOT NULL DEFAULT '';
ALTER TABLE wiki_entities ADD COLUMN template_id TEXT REFERENCES entity_templates(id);

ALTER TABLE wiki_fields ADD COLUMN field_def_id TEXT
  REFERENCES entity_field_defs(id) ON DELETE SET NULL;
ALTER TABLE wiki_fields ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';

ALTER TABLE relationships ADD COLUMN label TEXT NOT NULL DEFAULT '';
ALTER TABLE relationships ADD COLUMN direction TEXT NOT NULL DEFAULT 'directed'
  CHECK (direction IN ('directed','bidirectional'));
ALTER TABLE relationships ADD COLUMN start_date TEXT;
ALTER TABLE relationships ADD COLUMN end_date TEXT;
ALTER TABLE relationships ADD COLUMN reveal_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE relationships ADD COLUMN canon_branch_id TEXT REFERENCES canon_branches(id);
ALTER TABLE relationships ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';

UPDATE relationships SET updated_at = created_at WHERE updated_at = '';

CREATE TABLE entity_aliases (
  entity_id  TEXT NOT NULL REFERENCES wiki_entities(id) ON DELETE CASCADE,
  alias      TEXT NOT NULL,
  normalized TEXT NOT NULL,
  PRIMARY KEY (entity_id, alias)
);
CREATE INDEX idx_entity_aliases_normalized ON entity_aliases(normalized);

CREATE TABLE entity_references (
  id             TEXT PRIMARY KEY,
  entity_id      TEXT NOT NULL REFERENCES wiki_entities(id) ON DELETE CASCADE,
  reference_type TEXT NOT NULL CHECK (
                   reference_type IN ('document','url','note','passage')
                 ),
  target         TEXT NOT NULL,
  label          TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL
);
CREATE INDEX idx_entity_references_entity ON entity_references(entity_id);

INSERT OR IGNORE INTO entity_templates(
  id, name, description, parent_template_id, created_at, updated_at
) VALUES (
  '00000000-0000-4000-8000-000000000201',
  'Character profile',
  'Default sections and fields for a character entry.',
  NULL,
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO entity_field_defs(
  id, template_id, field_key, label, field_type, required, default_json,
  options_json, validation_json, section, sort_order, visibility,
  created_at, updated_at
) VALUES
('00000000-0000-4000-8000-000000000301','00000000-0000-4000-8000-000000000201',
 'full_name','Full name','text',0,NULL,'[]','{}','Identity',10,'inherit',
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
('00000000-0000-4000-8000-000000000302','00000000-0000-4000-8000-000000000201',
 'appearance','Appearance','rich_text',0,NULL,'[]','{}','Appearance',20,'inherit',
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
('00000000-0000-4000-8000-000000000303','00000000-0000-4000-8000-000000000201',
 'personality','Personality','rich_text',0,NULL,'[]','{}','Personality',30,'inherit',
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
('00000000-0000-4000-8000-000000000304','00000000-0000-4000-8000-000000000201',
 'background','Background','rich_text',0,NULL,'[]','{}','Background',40,'inherit',
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
('00000000-0000-4000-8000-000000000305','00000000-0000-4000-8000-000000000201',
 'abilities','Abilities','rich_text',0,NULL,'[]','{}','Abilities',50,'inherit',
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
('00000000-0000-4000-8000-000000000306','00000000-0000-4000-8000-000000000201',
 'goals','Goals and motivation','rich_text',0,NULL,'[]','{}','Goals',60,'inherit',
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
('00000000-0000-4000-8000-000000000307','00000000-0000-4000-8000-000000000201',
 'secrets','Secrets','rich_text',0,NULL,'[]','{}','Secrets',70,'author_only',
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
('00000000-0000-4000-8000-000000000308','00000000-0000-4000-8000-000000000201',
 'notes','Author notes','rich_text',0,NULL,'[]','{}','Notes',80,'author_only',
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));

INSERT OR IGNORE INTO wiki_entity_types(
  id, name, description, is_builtin, template_id, sort_order,
  created_at, updated_at, schema_json
) VALUES
('00000000-0000-4000-8000-000000000101','Character',
 'People, protagonists, antagonists, and named figures.',1,
 '00000000-0000-4000-8000-000000000201',10,
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),'{}'),
('00000000-0000-4000-8000-000000000102','Location',
 'Places, regions, buildings, and landmarks.',1,NULL,20,
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),'{}'),
('00000000-0000-4000-8000-000000000103','Nation or civilization',
 'States, peoples, and cultures.',1,NULL,30,
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),'{}'),
('00000000-0000-4000-8000-000000000104','Organization or faction',
 'Orders, guilds, and political groups.',1,NULL,40,
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),'{}'),
('00000000-0000-4000-8000-000000000105','Species or race',
 'Peoples and sapient kinds.',1,NULL,50,
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),'{}'),
('00000000-0000-4000-8000-000000000106','Creature',
 'Beasts, monsters, and non-sapient beings.',1,NULL,60,
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),'{}'),
('00000000-0000-4000-8000-000000000107','Item or artifact',
 'Objects with narrative or historical weight.',1,NULL,70,
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),'{}'),
('00000000-0000-4000-8000-000000000108','Weapon or equipment',
 'Tools of combat and travel.',1,NULL,80,
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),'{}'),
('00000000-0000-4000-8000-000000000109','Magic system or technology',
 'Rules, powers, and technical systems.',1,NULL,90,
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),'{}'),
('00000000-0000-4000-8000-000000000110','Historical event',
 'Battles, treaties, discoveries, and disasters.',1,NULL,100,
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),'{}'),
('00000000-0000-4000-8000-000000000111','Historical period or era',
 'Named spans of history.',1,NULL,110,
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),'{}'),
('00000000-0000-4000-8000-000000000112','Religion or belief system',
 'Faiths, philosophies, and practices.',1,NULL,120,
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),'{}'),
('00000000-0000-4000-8000-000000000113','Language',
 'Languages, scripts, and dialects.',1,NULL,130,
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),'{}'),
('00000000-0000-4000-8000-000000000114','Concept or term',
 'Ideas, titles, and vocabulary specific to the project.',1,NULL,140,
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),'{}');
