use std::collections::{BTreeMap, BTreeSet};

use rusqlite::params;
use serde::Serialize;

use crate::error::Result;
use crate::project::Project;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphNodeView {
    pub id: String,
    pub name: String,
    pub type_id: String,
    pub type_name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphEdgeView {
    pub id: String,
    pub from_entity_id: String,
    pub to_entity_id: String,
    pub kind: String,
    pub label: String,
    pub direction: String,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RelationshipGraphView {
    pub nodes: Vec<GraphNodeView>,
    pub edges: Vec<GraphEdgeView>,
}

impl Project {
    pub fn relationship_graph(&self, profile_id: Option<&str>) -> Result<RelationshipGraphView> {
        if let Some(profile_id) = profile_id {
            let view = self.reader_view(profile_id)?;
            let nodes: Vec<GraphNodeView> = view
                .entities
                .iter()
                .map(|entity| GraphNodeView {
                    id: entity.id.clone(),
                    name: entity.name.clone(),
                    type_id: entity.type_id.clone(),
                    type_name: entity.type_name.clone(),
                })
                .collect();
            let mut edges = BTreeMap::new();
            for entity in &view.entities {
                for relationship in &entity.relationships {
                    edges
                        .entry(relationship.id.clone())
                        .or_insert_with(|| GraphEdgeView {
                            id: relationship.id.clone(),
                            from_entity_id: relationship.from_entity_id.clone(),
                            to_entity_id: relationship.to_entity_id.clone(),
                            kind: relationship.kind.clone(),
                            label: relationship.label.clone(),
                            direction: relationship.direction.clone(),
                            start_date: relationship.start_date.clone(),
                            end_date: relationship.end_date.clone(),
                        });
                }
            }
            let node_ids: BTreeSet<&str> = nodes.iter().map(|node| node.id.as_str()).collect();
            let edges = edges
                .into_values()
                .filter(|edge| {
                    node_ids.contains(edge.from_entity_id.as_str())
                        && node_ids.contains(edge.to_entity_id.as_str())
                })
                .collect();
            return Ok(RelationshipGraphView { nodes, edges });
        }

        let entities = self.entities(None)?;
        let nodes = entities
            .iter()
            .map(|entity| GraphNodeView {
                id: entity.id.clone(),
                name: entity.name.clone(),
                type_id: entity.type_id.clone(),
                type_name: entity.type_name.clone(),
            })
            .collect::<Vec<_>>();
        let mut statement = self.db().connection().prepare(
            "SELECT id, from_entity_id, to_entity_id, kind, label, direction,
                    start_date, end_date
             FROM relationships ORDER BY created_at",
        )?;
        let rows = statement.query_map(params![], |row| {
            Ok(GraphEdgeView {
                id: row.get(0)?,
                from_entity_id: row.get(1)?,
                to_entity_id: row.get(2)?,
                kind: row.get(3)?,
                label: row.get(4)?,
                direction: row.get(5)?,
                start_date: row.get(6)?,
                end_date: row.get(7)?,
            })
        })?;
        let edges = rows.collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(RelationshipGraphView { nodes, edges })
    }
}
