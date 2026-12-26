use chrono::{Duration, Utc};
use rusqlite::{OptionalExtension, params};
use serde::Serialize;
use uuid::Uuid;

use crate::backup;
use crate::error::{IstoryaError, Result};
use crate::map::{MapFeatureView, MapMarkerView};
use crate::project::Project;
use crate::wiki::{
    EntityDetail, FieldValueInput, NewEntityInput, NewEntityReferenceInput, NewRelationshipInput,
    RelationshipView, UpdateEntityInput,
};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveEntry {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub deleted_at: String,
    pub expires_at: String,
}

const NEVER_EXPIRES: &str = "9999-12-31T23:59:59Z";

fn retention_date(days: i64) -> String {
    if days <= 0 {
        NEVER_EXPIRES.to_string()
    } else {
        (Utc::now() + Duration::days(days)).to_rfc3339()
    }
}

pub fn add<T: Serialize>(project: &Project, kind: &str, title: &str, value: &T) -> Result<()> {
    let policy = backup::policy(project)?;
    let data = serde_json::to_string(value)
        .map_err(|_| IstoryaError::invalid_input("archive entry could not be encoded"))?;
    project.db().connection().execute(
        "INSERT INTO archive_entries(id, kind, title, data_json, deleted_at, expires_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            Uuid::new_v4().to_string(),
            kind,
            title,
            data,
            Utc::now().to_rfc3339(),
            retention_date(policy.archive_retention_days)
        ],
    )?;
    Ok(())
}

pub fn purge(project: &Project) -> Result<usize> {
    let now = Utc::now().to_rfc3339();
    let changed = project.db().connection().execute(
        "DELETE FROM archive_entries WHERE expires_at < ?1",
        params![now],
    )?;
    Ok(changed)
}

pub fn entries(project: &Project) -> Result<Vec<ArchiveEntry>> {
    purge(project)?;
    let mut statement = project.db().connection().prepare(
        "SELECT id, kind, title, deleted_at, expires_at
         FROM archive_entries ORDER BY deleted_at DESC",
    )?;
    let rows = statement.query_map(params![], |row| {
        Ok(ArchiveEntry {
            id: row.get(0)?,
            kind: row.get(1)?,
            title: row.get(2)?,
            deleted_at: row.get(3)?,
            expires_at: row.get(4)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

fn payload(project: &Project, archive_id: &str) -> Result<(String, String, String)> {
    project
        .db()
        .connection()
        .query_row(
            "SELECT kind, title, data_json FROM archive_entries WHERE id = ?1",
            params![archive_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()?
        .ok_or_else(|| IstoryaError::not_found("archive entry not found"))
}

fn remove(project: &Project, archive_id: &str) -> Result<()> {
    project.db().connection().execute(
        "DELETE FROM archive_entries WHERE id = ?1",
        params![archive_id],
    )?;
    Ok(())
}

pub fn restore(project: &Project, archive_id: &str) -> Result<String> {
    let (kind, _, data) = payload(project, archive_id)?;
    match kind.as_str() {
        "entity" => {
            let detail: EntityDetail = serde_json::from_str(&data)
                .map_err(|_| IstoryaError::invalid_input("entity archive is invalid"))?;
            let archived_id = detail.id.clone();
            let reveal = detail.reveal.clone();
            let canon_branch_id = detail.canon_branch_id.clone();
            let fields = detail
                .fields
                .iter()
                .filter_map(|field| {
                    field.value.clone().map(|value| FieldValueInput {
                        field_key: field.field_key.clone(),
                        value: Some(value),
                        visibility: Some(field.visibility.clone()),
                    })
                })
                .collect::<Vec<_>>();
            let created = project.create_entity(&NewEntityInput {
                type_id: detail.type_id,
                name: detail.name,
                summary: Some(detail.summary),
                aliases: Some(detail.aliases),
                visibility: Some(detail.visibility),
                fields: Some(fields),
            })?;
            project.update_entity(
                &created.id,
                &UpdateEntityInput {
                    canon_branch_id,
                    reveal: Some(reveal),
                    ..UpdateEntityInput::default()
                },
            )?;
            let existing: std::collections::HashSet<String> = project
                .entities(None)?
                .into_iter()
                .map(|entity| entity.id)
                .collect();
            for relationship in detail.relationships {
                let from = if relationship.from_entity_id == archived_id {
                    created.id.clone()
                } else {
                    relationship.from_entity_id.clone()
                };
                let to = if relationship.to_entity_id == archived_id {
                    created.id.clone()
                } else {
                    relationship.to_entity_id.clone()
                };
                if !existing.contains(&from) || !existing.contains(&to) {
                    continue;
                }
                let _ = project.create_relationship(&NewRelationshipInput {
                    from_entity_id: from,
                    to_entity_id: to,
                    kind: relationship.kind,
                    label: Some(relationship.label),
                    direction: Some(relationship.direction),
                    description: Some(relationship.description),
                    start_date: relationship.start_date,
                    end_date: relationship.end_date,
                    visibility: Some(relationship.visibility),
                    canon_branch_id: relationship.canon_branch_id,
                    reveal: Some(relationship.reveal),
                });
            }
            for reference in detail.references {
                let _ = project.create_entity_reference(&NewEntityReferenceInput {
                    entity_id: created.id.clone(),
                    reference_type: reference.reference_type,
                    target: reference.target,
                    label: Some(reference.label),
                });
            }
            remove(project, archive_id)?;
            Ok(created.id)
        }
        "relationship" => {
            let relationship: RelationshipView = serde_json::from_str(&data)
                .map_err(|_| IstoryaError::invalid_input("relationship archive is invalid"))?;
            let existing: std::collections::HashSet<String> = project
                .entities(None)?
                .into_iter()
                .map(|entity| entity.id)
                .collect();
            if !existing.contains(&relationship.from_entity_id)
                || !existing.contains(&relationship.to_entity_id)
            {
                return Err(IstoryaError::not_found(
                    "both relationship entities must exist",
                ));
            }
            let created = project.create_relationship(&NewRelationshipInput {
                from_entity_id: relationship.from_entity_id,
                to_entity_id: relationship.to_entity_id,
                kind: relationship.kind,
                label: Some(relationship.label),
                direction: Some(relationship.direction),
                description: Some(relationship.description),
                start_date: relationship.start_date,
                end_date: relationship.end_date,
                visibility: Some(relationship.visibility),
                canon_branch_id: relationship.canon_branch_id,
                reveal: Some(relationship.reveal),
            })?;
            remove(project, archive_id)?;
            Ok(created.id)
        }
        "marker" => {
            let marker: MapMarkerView = serde_json::from_str(&data)
                .map_err(|_| IstoryaError::invalid_input("marker archive is invalid"))?;
            let layer_id = marker.layer_id.filter(|layer_id| {
                project
                    .map(&marker.map_id)
                    .ok()
                    .is_some_and(|map| map.layers.iter().any(|layer| &layer.id == layer_id))
            });
            let entity_id = marker.entity_id.filter(|entity_id| {
                project
                    .entities(None)
                    .ok()
                    .is_some_and(|entities| entities.iter().any(|entity| &entity.id == entity_id))
            });
            let created = project.create_map_marker(&crate::map::NewMapMarkerInput {
                map_id: marker.map_id,
                layer_id,
                entity_id,
                label: Some(marker.label),
                x: marker.x,
                y: marker.y,
                visibility: Some(marker.visibility),
                reveal: Some(marker.reveal),
            })?;
            remove(project, archive_id)?;
            Ok(created.id)
        }
        "feature" => {
            let feature: MapFeatureView = serde_json::from_str(&data)
                .map_err(|_| IstoryaError::invalid_input("feature archive is invalid"))?;
            let layer_id = feature.layer_id.filter(|layer_id| {
                project
                    .map(&feature.map_id)
                    .ok()
                    .is_some_and(|map| map.layers.iter().any(|layer| &layer.id == layer_id))
            });
            let created = project.create_map_feature(&crate::map::NewMapFeatureInput {
                map_id: feature.map_id,
                layer_id,
                kind: feature.kind,
                label: Some(feature.label),
                points: feature.points,
                color: Some(feature.color),
                visibility: Some(feature.visibility),
                reveal: Some(feature.reveal),
                texture: Some(feature.texture),
                pressure: Some(feature.pressure),
            })?;
            remove(project, archive_id)?;
            Ok(created.id)
        }
        _ => Err(IstoryaError::invalid_input("unknown archive kind")),
    }
}

pub fn remove_entry(project: &Project, archive_id: &str) -> Result<()> {
    remove(project, archive_id)
}

impl Project {
    pub fn archive_entries(&self) -> Result<Vec<ArchiveEntry>> {
        entries(self)
    }

    pub fn restore_archive_entry(&self, archive_id: &str) -> Result<String> {
        restore(self, archive_id)
    }

    pub fn delete_archive_entry(&self, archive_id: &str) -> Result<()> {
        remove_entry(self, archive_id)
    }
}
