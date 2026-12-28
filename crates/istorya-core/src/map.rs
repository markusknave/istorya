use std::collections::HashSet;
use std::path::{Path, PathBuf};

use chrono::Utc;
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::error::{IstoryaError, Result};
use crate::paths;
use crate::project::Project;
use crate::reader;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MapSummary {
    pub id: String,
    pub title: String,
    pub parent_map_id: Option<String>,
    pub width: f64,
    pub height: f64,
}

fn default_layer_opacity() -> f64 {
    1.0
}

fn default_feature_pressure() -> f64 {
    0.5
}

fn default_layer_blend_mode() -> String {
    "normal".to_string()
}

fn valid_blend_mode(value: &str) -> bool {
    matches!(
        value,
        "normal" | "multiply" | "screen" | "overlay" | "darken" | "lighten"
    )
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MapLayerView {
    pub id: String,
    pub map_id: String,
    pub title: String,
    pub position: i64,
    pub visible: bool,
    #[serde(default = "default_layer_opacity")]
    pub opacity: f64,
    #[serde(default)]
    pub locked: bool,
    #[serde(default = "default_layer_blend_mode")]
    pub blend_mode: String,
    #[serde(default)]
    pub group_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MapFeatureView {
    pub id: String,
    pub map_id: String,
    pub layer_id: Option<String>,
    pub kind: String,
    pub label: String,
    pub points: Vec<[f64; 2]>,
    pub color: String,
    pub visibility: String,
    pub reveal: Value,
    #[serde(default)]
    pub texture: String,
    #[serde(default = "default_feature_pressure")]
    pub pressure: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MapMarkerView {
    pub id: String,
    pub map_id: String,
    pub layer_id: Option<String>,
    pub entity_id: Option<String>,
    pub entity_name: Option<String>,
    pub label: String,
    pub x: f64,
    pub y: f64,
    pub visibility: String,
    pub reveal: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MapView {
    pub id: String,
    pub title: String,
    pub parent_map_id: Option<String>,
    pub background_path: Option<String>,
    pub width: f64,
    pub height: f64,
    pub grid: Value,
    pub layers: Vec<MapLayerView>,
    #[serde(default)]
    pub features: Vec<MapFeatureView>,
    pub markers: Vec<MapMarkerView>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MapSnapshotSummary {
    pub id: String,
    pub map_id: String,
    pub title: String,
    pub marker_count: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MapContinuityIssue {
    pub id: String,
    pub severity: String,
    pub code: String,
    pub message: String,
    pub map_id: Option<String>,
    pub marker_id: Option<String>,
    pub entity_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewMapFeatureInput {
    pub map_id: String,
    pub layer_id: Option<String>,
    pub kind: String,
    pub label: Option<String>,
    pub points: Vec<[f64; 2]>,
    pub color: Option<String>,
    pub visibility: Option<String>,
    pub reveal: Option<Value>,
    #[serde(default)]
    pub texture: Option<String>,
    #[serde(default)]
    pub pressure: Option<f64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct UpdateMapFeatureInput {
    pub layer_id: Option<String>,
    pub label: Option<String>,
    pub points: Option<Vec<[f64; 2]>>,
    pub color: Option<String>,
    pub visibility: Option<String>,
    pub reveal: Option<Value>,
    pub texture: Option<String>,
    pub pressure: Option<f64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewMapInput {
    pub title: String,
    pub width: Option<f64>,
    pub height: Option<f64>,
    pub parent_map_id: Option<String>,
    #[serde(default)]
    pub template: Option<String>,
}

fn map_template(template: Option<&str>) -> Result<(Vec<&'static str>, Option<String>)> {
    let name = template.unwrap_or("blank").trim().to_ascii_lowercase();
    match name.as_str() {
        "" | "blank" => Ok((vec!["Base"], None)),
        "regional" => Ok((
            vec!["Terrain", "Water", "Routes", "Labels"],
            Some(
                serde_json::json!({
                    "size": 25,
                    "visible": true,
                    "scale": 100,
                    "unit": "km",
                    "shape": "square"
                })
                .to_string(),
            ),
        )),
        "city" => Ok((
            vec!["Districts", "Streets", "Landmarks"],
            Some(
                serde_json::json!({
                    "size": 20,
                    "visible": true,
                    "scale": 50,
                    "unit": "m",
                    "shape": "square"
                })
                .to_string(),
            ),
        )),
        "dungeon" => Ok((
            vec!["Rooms", "Doors", "Notes"],
            Some(
                serde_json::json!({
                    "size": 10,
                    "visible": true,
                    "scale": 5,
                    "unit": "ft",
                    "shape": "square"
                })
                .to_string(),
            ),
        )),
        _ => Err(IstoryaError::invalid_input("unknown map template")),
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct UpdateMapInput {
    pub title: Option<String>,
    pub width: Option<f64>,
    pub height: Option<f64>,
    pub grid: Option<Value>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewMapMarkerInput {
    pub map_id: String,
    pub layer_id: Option<String>,
    pub entity_id: Option<String>,
    pub label: Option<String>,
    pub x: f64,
    pub y: f64,
    pub visibility: Option<String>,
    pub reveal: Option<Value>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct UpdateMapMarkerInput {
    pub label: Option<String>,
    pub x: Option<f64>,
    pub y: Option<f64>,
    pub layer_id: Option<String>,
    pub entity_id: Option<String>,
    pub visibility: Option<String>,
    pub reveal: Option<Value>,
}

fn now() -> String {
    Utc::now().to_rfc3339()
}

fn clean_title(value: &str) -> Result<String> {
    let value = value.trim();
    if value.is_empty() {
        return Err(IstoryaError::invalid_input("map title cannot be empty"));
    }
    Ok(value.to_string())
}

fn validate_pressure(pressure: f64) -> Result<()> {
    if !pressure.is_finite() || !(0.0..=1.0).contains(&pressure) {
        return Err(IstoryaError::invalid_input(
            "feature pressure must be between 0 and 1",
        ));
    }
    Ok(())
}

fn validate_texture(texture: &str) -> Result<()> {
    if matches!(texture, "" | "grass" | "water" | "hatch" | "dots") {
        Ok(())
    } else {
        Err(IstoryaError::invalid_input("unknown feature texture"))
    }
}

fn validate_visibility(visibility: &str) -> Result<()> {
    if matches!(
        visibility,
        "public" | "author_only" | "progression_locked" | "hidden" | "custom"
    ) {
        Ok(())
    } else {
        Err(IstoryaError::invalid_input("unknown visibility"))
    }
}

fn reveal_json(reveal: &Value) -> Result<String> {
    if !reveal.is_object() {
        return Err(IstoryaError::invalid_input(
            "reveal conditions must be a JSON object",
        ));
    }
    serde_json::to_string(reveal)
        .map_err(|_| IstoryaError::invalid_input("invalid reveal conditions"))
}

fn marker_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<MapMarkerView> {
    let reveal_json: String = row.get(8)?;
    Ok(MapMarkerView {
        id: row.get(0)?,
        map_id: row.get(1)?,
        layer_id: row.get(2)?,
        entity_id: row.get(3)?,
        entity_name: row.get(4)?,
        label: row.get(5)?,
        x: row.get(6)?,
        y: row.get(7)?,
        visibility: row.get(9)?,
        reveal: serde_json::from_str(&reveal_json).unwrap_or_else(|_| serde_json::json!({})),
    })
}

pub fn list_maps(db: &Connection) -> Result<Vec<MapSummary>> {
    let mut statement = db.prepare(
        "SELECT id, title, parent_map_id, width, height
         FROM maps ORDER BY created_at, title",
    )?;
    let rows = statement.query_map(params![], |row| {
        Ok(MapSummary {
            id: row.get(0)?,
            title: row.get(1)?,
            parent_map_id: row.get(2)?,
            width: row.get(3)?,
            height: row.get(4)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

pub fn create_map(db: &Connection, input: &NewMapInput) -> Result<MapView> {
    let title = clean_title(&input.title)?;
    let width = input.width.unwrap_or(1600.0);
    let height = input.height.unwrap_or(1000.0);
    if !width.is_finite() || !height.is_finite() || width < 100.0 || height < 100.0 {
        return Err(IstoryaError::invalid_input("map size is invalid"));
    }
    if let Some(parent_id) = &input.parent_map_id {
        let exists: i64 = db.query_row(
            "SELECT count(*) FROM maps WHERE id = ?1",
            params![parent_id],
            |row| row.get(0),
        )?;
        if exists == 0 {
            return Err(IstoryaError::not_found("parent map not found"));
        }
    }
    let (template_layers, grid_json) = map_template(input.template.as_deref())?;
    let id = Uuid::new_v4().to_string();
    let created = now();
    let tx = db.unchecked_transaction()?;
    tx.execute(
        "INSERT INTO maps(id, title, parent_map_id, width, height, grid_json, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
        params![
            id,
            title,
            input.parent_map_id,
            width,
            height,
            grid_json.unwrap_or_else(|| r#"{"size":50,"visible":true}"#.to_string()),
            created
        ],
    )?;
    for (position, layer_title) in template_layers.iter().enumerate() {
        tx.execute(
            "INSERT INTO map_layers(id, map_id, title, position, visible, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, 1, ?5, ?5)",
            params![
                Uuid::new_v4().to_string(),
                id,
                layer_title,
                position as i64,
                created
            ],
        )?;
    }
    tx.commit()?;
    get_map(db, &id)
}

pub fn get_map(db: &Connection, map_id: &str) -> Result<MapView> {
    let mut statement = db.prepare(
        "SELECT id, title, parent_map_id, background_path, width, height, grid_json
         FROM maps WHERE id = ?1",
    )?;
    let row = statement
        .query_row(params![map_id], |row| {
            let grid_json: String = row.get(6)?;
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, Option<String>>(2)?,
                row.get::<_, Option<String>>(3)?,
                row.get::<_, f64>(4)?,
                row.get::<_, f64>(5)?,
                grid_json,
            ))
        })
        .optional()?;
    let Some((id, title, parent_map_id, background_path, width, height, grid_json)) = row else {
        return Err(IstoryaError::not_found("map not found"));
    };
    let markers = markers_for_map(db, map_id)?;
    let features = features_for_map(db, map_id)?;
    let layers = layers_for_map(db, map_id)?;
    Ok(MapView {
        id,
        title,
        parent_map_id,
        background_path,
        width,
        height,
        grid: serde_json::from_str(&grid_json).unwrap_or_else(|_| serde_json::json!({})),
        layers,
        features,
        markers,
    })
}

pub fn update_map(db: &Connection, map_id: &str, input: &UpdateMapInput) -> Result<MapView> {
    let current = get_map(db, map_id)?;
    let title = match input.title.as_deref() {
        Some(value) => clean_title(value)?,
        None => current.title.clone(),
    };
    let width = input.width.unwrap_or(current.width);
    let height = input.height.unwrap_or(current.height);
    if !width.is_finite() || !height.is_finite() || width < 100.0 || height < 100.0 {
        return Err(IstoryaError::invalid_input("map size is invalid"));
    }
    let grid = input.grid.clone().unwrap_or_else(|| current.grid.clone());
    let grid_json = if grid.is_object() {
        serde_json::to_string(&grid)
            .map_err(|_| IstoryaError::invalid_input("invalid grid settings"))?
    } else {
        return Err(IstoryaError::invalid_input(
            "grid settings must be a JSON object",
        ));
    };
    db.execute(
        "UPDATE maps SET title = ?1, width = ?2, height = ?3, grid_json = ?4, updated_at = ?5
         WHERE id = ?6",
        params![title, width, height, grid_json, now(), map_id],
    )?;
    get_map(db, map_id)
}

pub fn delete_map(db: &Connection, map_id: &str) -> Result<()> {
    let changed = db.execute("DELETE FROM maps WHERE id = ?1", params![map_id])?;
    if changed == 0 {
        return Err(IstoryaError::not_found("map not found"));
    }
    Ok(())
}

fn markers_for_map(db: &Connection, map_id: &str) -> Result<Vec<MapMarkerView>> {
    let mut statement = db.prepare(
        "SELECT m.id, m.map_id, m.layer_id, m.entity_id, e.name, m.label,
                m.x, m.y, m.reveal_json, m.visibility
         FROM map_markers m
         LEFT JOIN wiki_entities e ON e.id = m.entity_id
         WHERE m.map_id = ?1
         ORDER BY m.created_at, m.label",
    )?;
    let rows = statement.query_map(params![map_id], marker_from_row)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

fn layers_for_map(db: &Connection, map_id: &str) -> Result<Vec<MapLayerView>> {
    let mut statement = db.prepare(
        "SELECT id, map_id, title, position, visible, opacity, locked, blend_mode, group_name
         FROM map_layers WHERE map_id = ?1 ORDER BY position, title",
    )?;
    let rows = statement.query_map(params![map_id], |row| {
        Ok(MapLayerView {
            id: row.get(0)?,
            map_id: row.get(1)?,
            title: row.get(2)?,
            position: row.get(3)?,
            visible: row.get::<_, i64>(4)? != 0,
            opacity: row.get::<_, f64>(5)?.clamp(0.0, 1.0),
            locked: row.get::<_, i64>(6)? != 0,
            blend_mode: row.get(7)?,
            group_name: row.get(8)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

fn validate_layer(db: &Connection, map_id: &str, layer_id: &str) -> Result<()> {
    let exists: i64 = db.query_row(
        "SELECT count(*) FROM map_layers WHERE id = ?1 AND map_id = ?2",
        params![layer_id, map_id],
        |row| row.get(0),
    )?;
    if exists == 0 {
        return Err(IstoryaError::not_found("map layer not found"));
    }
    Ok(())
}

fn feature_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<MapFeatureView> {
    let points_json: String = row.get(5)?;
    let reveal_json: String = row.get(8)?;
    Ok(MapFeatureView {
        id: row.get(0)?,
        map_id: row.get(1)?,
        layer_id: row.get(2)?,
        kind: row.get(3)?,
        label: row.get(4)?,
        points: serde_json::from_str(&points_json).unwrap_or_default(),
        color: row.get(6)?,
        visibility: row.get(7)?,
        reveal: serde_json::from_str(&reveal_json).unwrap_or_else(|_| serde_json::json!({})),
        texture: row.get(9)?,
        pressure: row.get::<_, f64>(10)?.clamp(0.0, 1.0),
    })
}

fn features_for_map(db: &Connection, map_id: &str) -> Result<Vec<MapFeatureView>> {
    let mut statement = db.prepare(
        "SELECT id, map_id, layer_id, kind, label, points_json, color, visibility,
                reveal_json, texture, pressure
         FROM map_features WHERE map_id = ?1 ORDER BY created_at, label",
    )?;
    let rows = statement.query_map(params![map_id], feature_from_row)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

fn validate_feature(
    map: &MapView,
    kind: &str,
    points: &[[f64; 2]],
    layer_id: Option<&str>,
) -> Result<()> {
    let minimum = if kind == "terrain" { 3 } else { 2 };
    if !matches!(kind, "terrain" | "river" | "road") {
        return Err(IstoryaError::invalid_input("unknown map feature kind"));
    }
    if points.len() < minimum {
        return Err(IstoryaError::invalid_input(
            "map feature has too few points",
        ));
    }
    for [x, y] in points {
        if !x.is_finite()
            || !y.is_finite()
            || *x < 0.0
            || *y < 0.0
            || *x > map.width
            || *y > map.height
        {
            return Err(IstoryaError::invalid_input(
                "map feature point is outside the map",
            ));
        }
    }
    if let Some(layer_id) = layer_id
        && !map.layers.iter().any(|layer| layer.id == layer_id)
    {
        return Err(IstoryaError::not_found("map layer not found"));
    }
    Ok(())
}

pub fn create_feature(db: &Connection, input: &NewMapFeatureInput) -> Result<MapFeatureView> {
    let map = get_map(db, &input.map_id)?;
    let kind = input.kind.trim().to_ascii_lowercase();
    validate_feature(&map, &kind, &input.points, input.layer_id.as_deref())?;
    let label = match input.label.as_deref().map(str::trim) {
        Some(value) if !value.is_empty() => value.to_string(),
        _ => match kind.as_str() {
            "terrain" => "Terrain".into(),
            "river" => "River".into(),
            _ => "Road".into(),
        },
    };
    let color = input.color.clone().unwrap_or_else(|| "#6b8f71".into());
    let visibility = input.visibility.clone().unwrap_or_else(|| "public".into());
    validate_visibility(&visibility)?;
    let texture = input.texture.clone().unwrap_or_default();
    validate_texture(&texture)?;
    let pressure = input.pressure.unwrap_or_else(default_feature_pressure);
    validate_pressure(pressure)?;
    let reveal = input
        .reveal
        .clone()
        .unwrap_or_else(|| serde_json::json!({}));
    let reveal_json = reveal_json(&reveal)?;
    let points_json = serde_json::to_string(&input.points)
        .map_err(|_| IstoryaError::invalid_input("feature points are invalid"))?;
    let id = Uuid::new_v4().to_string();
    let created = now();
    db.execute(
        "INSERT INTO map_features(
           id, map_id, layer_id, kind, label, points_json, color, visibility,
           reveal_json, texture, pressure, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)",
        params![
            id,
            input.map_id,
            input.layer_id,
            kind,
            label,
            points_json,
            color,
            visibility,
            reveal_json,
            texture,
            pressure,
            created
        ],
    )?;
    features_for_map(db, &input.map_id)?
        .into_iter()
        .find(|feature| feature.id == id)
        .ok_or_else(|| IstoryaError::not_found("map feature was not created"))
}

pub fn update_feature(
    db: &Connection,
    feature_id: &str,
    input: &UpdateMapFeatureInput,
) -> Result<MapFeatureView> {
    let map_id: String = db
        .query_row(
            "SELECT map_id FROM map_features WHERE id = ?1",
            params![feature_id],
            |row| row.get(0),
        )
        .optional()?
        .ok_or_else(|| IstoryaError::not_found("map feature not found"))?;
    let map = get_map(db, &map_id)?;
    let current = map
        .features
        .iter()
        .find(|feature| feature.id == feature_id)
        .ok_or_else(|| IstoryaError::not_found("map feature not found"))?;
    let label = match input.label.as_deref() {
        Some(value) if !value.trim().is_empty() => value.trim().to_string(),
        Some(_) => current.label.clone(),
        None => current.label.clone(),
    };
    let points = input
        .points
        .clone()
        .unwrap_or_else(|| current.points.clone());
    let layer_id = input.layer_id.clone().or_else(|| current.layer_id.clone());
    validate_feature(&map, &current.kind, &points, layer_id.as_deref())?;
    let color = input.color.clone().unwrap_or_else(|| current.color.clone());
    let visibility = input
        .visibility
        .clone()
        .unwrap_or_else(|| current.visibility.clone());
    validate_visibility(&visibility)?;
    let texture = input
        .texture
        .clone()
        .unwrap_or_else(|| current.texture.clone());
    validate_texture(&texture)?;
    let pressure = input.pressure.unwrap_or(current.pressure);
    validate_pressure(pressure)?;
    let reveal = match &input.reveal {
        Some(value) => reveal_json(value)?,
        None => serde_json::to_string(&current.reveal)
            .map_err(|_| IstoryaError::invalid_input("feature reveal is invalid"))?,
    };
    let points_json = serde_json::to_string(&points)
        .map_err(|_| IstoryaError::invalid_input("feature points are invalid"))?;
    db.execute(
        "UPDATE map_features SET layer_id = ?1, label = ?2, points_json = ?3,
           color = ?4, visibility = ?5, reveal_json = ?6, texture = ?7,
           pressure = ?8, updated_at = ?9 WHERE id = ?10",
        params![
            layer_id,
            label,
            points_json,
            color,
            visibility,
            reveal,
            texture,
            pressure,
            now(),
            feature_id
        ],
    )?;
    features_for_map(db, &map_id)?
        .into_iter()
        .find(|feature| feature.id == feature_id)
        .ok_or_else(|| IstoryaError::not_found("map feature was not updated"))
}

pub fn delete_feature(db: &Connection, feature_id: &str) -> Result<()> {
    let changed = db.execute(
        "DELETE FROM map_features WHERE id = ?1",
        params![feature_id],
    )?;
    if changed == 0 {
        return Err(IstoryaError::not_found("map feature not found"));
    }
    Ok(())
}

fn marker_entity_name(db: &Connection, entity_id: &str) -> Result<String> {
    db.query_row(
        "SELECT name FROM wiki_entities WHERE id = ?1",
        params![entity_id],
        |row| row.get(0),
    )
    .optional()?
    .ok_or_else(|| IstoryaError::not_found("marker entity not found"))
}

pub fn create_marker(db: &Connection, input: &NewMapMarkerInput) -> Result<MapMarkerView> {
    let map = get_map(db, &input.map_id)?;
    if !input.x.is_finite()
        || !input.y.is_finite()
        || input.x < 0.0
        || input.y < 0.0
        || input.x > map.width
        || input.y > map.height
    {
        return Err(IstoryaError::invalid_input(
            "marker position is outside the map",
        ));
    }
    if let Some(layer_id) = &input.layer_id {
        validate_layer(db, &input.map_id, layer_id)?;
    }
    let entity_name = match &input.entity_id {
        Some(entity_id) => Some(marker_entity_name(db, entity_id)?),
        None => None,
    };
    let label = match input.label.as_deref().map(str::trim) {
        Some(value) if !value.is_empty() => value.to_string(),
        _ => entity_name.clone().unwrap_or_else(|| "Marker".into()),
    };
    let visibility = input.visibility.clone().unwrap_or_else(|| "public".into());
    validate_visibility(&visibility)?;
    let reveal = input
        .reveal
        .clone()
        .unwrap_or_else(|| serde_json::json!({}));
    let reveal_json = reveal_json(&reveal)?;
    let id = Uuid::new_v4().to_string();
    let created = now();
    db.execute(
        "INSERT INTO map_markers(
           id, map_id, layer_id, entity_id, label, x, y, visibility, reveal_json, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)",
        params![
            id,
            input.map_id,
            input.layer_id,
            input.entity_id,
            label,
            input.x,
            input.y,
            visibility,
            reveal_json,
            created
        ],
    )?;
    let marker = markers_for_map(db, &input.map_id)?
        .into_iter()
        .find(|marker| marker.id == id)
        .ok_or_else(|| IstoryaError::not_found("marker was not created"))?;
    Ok(marker)
}

struct MarkerState {
    map_id: String,
    x: f64,
    y: f64,
    label: String,
    visibility: String,
    layer_id: Option<String>,
    entity_id: Option<String>,
}

pub fn update_marker(
    db: &Connection,
    marker_id: &str,
    input: &UpdateMapMarkerInput,
) -> Result<MapMarkerView> {
    let current: Option<MarkerState> = db
        .query_row(
            "SELECT map_id, x, y, label, visibility, layer_id, entity_id
             FROM map_markers WHERE id = ?1",
            params![marker_id],
            |row| {
                Ok(MarkerState {
                    map_id: row.get(0)?,
                    x: row.get(1)?,
                    y: row.get(2)?,
                    label: row.get(3)?,
                    visibility: row.get(4)?,
                    layer_id: row.get(5)?,
                    entity_id: row.get(6)?,
                })
            },
        )
        .optional()?;
    let Some(MarkerState {
        map_id,
        x,
        y,
        label,
        visibility,
        layer_id,
        entity_id,
    }) = current
    else {
        return Err(IstoryaError::not_found("marker not found"));
    };
    let map = get_map(db, &map_id)?;
    let next_x = input.x.unwrap_or(x);
    let next_y = input.y.unwrap_or(y);
    if !next_x.is_finite()
        || !next_y.is_finite()
        || next_x < 0.0
        || next_y < 0.0
        || next_x > map.width
        || next_y > map.height
    {
        return Err(IstoryaError::invalid_input(
            "marker position is outside the map",
        ));
    }
    let next_label = input
        .label
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or(&label)
        .to_string();
    let next_visibility = input.visibility.clone().unwrap_or(visibility);
    validate_visibility(&next_visibility)?;
    let next_layer = input.layer_id.clone().or(layer_id);
    if let Some(layer_id) = &next_layer {
        validate_layer(db, &map_id, layer_id)?;
    }
    let next_entity = match &input.entity_id {
        Some(value) => {
            let trimmed = value.trim();
            if trimmed.is_empty() {
                None
            } else {
                marker_entity_name(db, trimmed)?;
                Some(trimmed.to_string())
            }
        }
        None => entity_id,
    };
    let reveal = match &input.reveal {
        Some(value) => reveal_json(value)?,
        None => {
            let existing: String = db.query_row(
                "SELECT reveal_json FROM map_markers WHERE id = ?1",
                params![marker_id],
                |row| row.get(0),
            )?;
            existing
        }
    };
    db.execute(
        "UPDATE map_markers SET label = ?1, x = ?2, y = ?3, visibility = ?4,
           reveal_json = ?5, layer_id = ?6, entity_id = ?7, updated_at = ?8 WHERE id = ?9",
        params![
            next_label,
            next_x,
            next_y,
            next_visibility,
            reveal,
            next_layer,
            next_entity,
            now(),
            marker_id
        ],
    )?;
    markers_for_map(db, &map_id)?
        .into_iter()
        .find(|marker| marker.id == marker_id)
        .ok_or_else(|| IstoryaError::not_found("marker was not updated"))
}

pub fn delete_marker(db: &Connection, marker_id: &str) -> Result<()> {
    let changed = db.execute("DELETE FROM map_markers WHERE id = ?1", params![marker_id])?;
    if changed == 0 {
        return Err(IstoryaError::not_found("marker not found"));
    }
    Ok(())
}

const MAX_BACKGROUND_BYTES: usize = 20 * 1024 * 1024;

fn background_extension(file_name: &str) -> Result<&'static str> {
    let extension = Path::new(file_name)
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    match extension.as_str() {
        "png" => Ok("png"),
        "jpg" | "jpeg" => Ok("jpg"),
        "webp" => Ok("webp"),
        "gif" => Ok("gif"),
        _ => Err(IstoryaError::invalid_input(
            "background must be a PNG, JPEG, WebP, or GIF image",
        )),
    }
}

fn background_mime(path: &str) -> &'static str {
    match Path::new(path)
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase()
        .as_str()
    {
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        _ => "image/png",
    }
}

fn safe_background_path(root: &Path, path: &str) -> Result<PathBuf> {
    if path.contains("..") || !path.starts_with("assets/maps/") {
        return Err(IstoryaError::invalid_input("invalid map background path"));
    }
    paths::resolve(root, Path::new(path))
}

pub fn set_background(
    db: &Connection,
    root: &Path,
    map_id: &str,
    file_name: &str,
    bytes: &[u8],
) -> Result<MapView> {
    if bytes.is_empty() {
        return Err(IstoryaError::invalid_input("background image is empty"));
    }
    if bytes.len() > MAX_BACKGROUND_BYTES {
        return Err(IstoryaError::invalid_input(
            "background image exceeds the 20 MB limit",
        ));
    }
    let extension = background_extension(file_name)?;
    let map = get_map(db, map_id)?;
    let directory = root.join("assets").join("maps").join(map_id);
    std::fs::create_dir_all(&directory)?;
    let file_name = format!("{}.{}", Uuid::new_v4(), extension);
    let target = directory.join(&file_name);
    std::fs::write(&target, bytes)?;
    let relative = format!("assets/maps/{map_id}/{file_name}");
    let previous = map.background_path.clone();
    db.execute(
        "UPDATE maps SET background_path = ?1, updated_at = ?2 WHERE id = ?3",
        params![relative, now(), map_id],
    )?;
    if let Some(previous) = previous
        && previous != relative
        && let Ok(previous_path) = safe_background_path(root, &previous)
    {
        let _ = std::fs::remove_file(previous_path);
    }
    get_map(db, map_id)
}

pub fn read_background(db: &Connection, root: &Path, map_id: &str) -> Result<(String, Vec<u8>)> {
    let map = get_map(db, map_id)?;
    let Some(path) = map.background_path else {
        return Err(IstoryaError::not_found("map has no background"));
    };
    let absolute = safe_background_path(root, &path)?;
    let bytes = std::fs::read(&absolute)?;
    Ok((background_mime(&path).to_string(), bytes))
}

pub fn clear_background(db: &Connection, root: &Path, map_id: &str) -> Result<MapView> {
    let map = get_map(db, map_id)?;
    db.execute(
        "UPDATE maps SET background_path = NULL, updated_at = ?1 WHERE id = ?2",
        params![now(), map_id],
    )?;
    if let Some(path) = map.background_path
        && let Ok(absolute) = safe_background_path(root, &path)
    {
        let _ = std::fs::remove_file(absolute);
    }
    get_map(db, map_id)
}

pub fn create_layer(db: &Connection, map_id: &str, title: &str) -> Result<MapLayerView> {
    let map = get_map(db, map_id)?;
    let title = title.trim();
    if title.is_empty() {
        return Err(IstoryaError::invalid_input("layer title cannot be empty"));
    }
    let id = Uuid::new_v4().to_string();
    let created = now();
    let position = map
        .layers
        .iter()
        .map(|layer| layer.position)
        .max()
        .unwrap_or(-1)
        + 1;
    db.execute(
        "INSERT INTO map_layers(id, map_id, title, position, visible, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, 1, ?5, ?5)",
        params![id, map_id, title, position, created],
    )?;
    Ok(MapLayerView {
        id,
        map_id: map_id.to_string(),
        title: title.to_string(),
        position,
        visible: true,
        opacity: 1.0,
        locked: false,
        blend_mode: default_layer_blend_mode(),
        group_name: String::new(),
    })
}

fn layer_by_id(db: &Connection, layer_id: &str) -> Result<MapLayerView> {
    db.query_row(
        "SELECT id, map_id, title, position, visible, opacity, locked, blend_mode, group_name
         FROM map_layers WHERE id = ?1",
        params![layer_id],
        |row| {
            Ok(MapLayerView {
                id: row.get(0)?,
                map_id: row.get(1)?,
                title: row.get(2)?,
                position: row.get(3)?,
                visible: row.get::<_, i64>(4)? != 0,
                opacity: row.get::<_, f64>(5)?.clamp(0.0, 1.0),
                locked: row.get::<_, i64>(6)? != 0,
                blend_mode: row.get(7)?,
                group_name: row.get(8)?,
            })
        },
    )
    .optional()?
    .ok_or_else(|| IstoryaError::not_found("map layer not found"))
}

pub fn update_layer(
    db: &Connection,
    layer_id: &str,
    title: Option<&str>,
    visible: Option<bool>,
) -> Result<MapLayerView> {
    let current = layer_by_id(db, layer_id)?;
    let next_title = match title {
        Some(value) if !value.trim().is_empty() => value.trim().to_string(),
        Some(_) => return Err(IstoryaError::invalid_input("layer title cannot be empty")),
        None => current.title,
    };
    let next_visible = visible.unwrap_or(current.visible);
    db.execute(
        "UPDATE map_layers SET title = ?1, visible = ?2, updated_at = ?3 WHERE id = ?4",
        params![next_title, i64::from(next_visible), now(), layer_id],
    )?;
    Ok(MapLayerView {
        id: current.id,
        map_id: current.map_id,
        title: next_title,
        position: current.position,
        visible: next_visible,
        opacity: current.opacity,
        locked: current.locked,
        blend_mode: current.blend_mode,
        group_name: current.group_name,
    })
}

pub fn set_layer_properties(
    db: &Connection,
    layer_id: &str,
    opacity: Option<f64>,
    locked: Option<bool>,
) -> Result<MapLayerView> {
    let current = layer_by_id(db, layer_id)?;
    let next_opacity = opacity.unwrap_or(current.opacity);
    if !next_opacity.is_finite() || !(0.0..=1.0).contains(&next_opacity) {
        return Err(IstoryaError::invalid_input(
            "layer opacity must be between 0 and 1",
        ));
    }
    let next_locked = locked.unwrap_or(current.locked);
    db.execute(
        "UPDATE map_layers SET opacity = ?1, locked = ?2, updated_at = ?3 WHERE id = ?4",
        params![next_opacity, i64::from(next_locked), now(), layer_id],
    )?;
    layer_by_id(db, layer_id)
}

pub fn set_layer_appearance(
    db: &Connection,
    layer_id: &str,
    blend_mode: Option<&str>,
    group_name: Option<&str>,
) -> Result<MapLayerView> {
    let current = layer_by_id(db, layer_id)?;
    let next_blend = match blend_mode {
        Some(value) if valid_blend_mode(value) => value.to_string(),
        Some(_) => {
            return Err(IstoryaError::invalid_input(
                "layer blend mode must be normal, multiply, screen, overlay, darken, or lighten",
            ));
        }
        None => current.blend_mode,
    };
    let next_group = match group_name {
        Some(value) => {
            let trimmed = value.trim();
            if trimmed.chars().count() > 80 {
                return Err(IstoryaError::invalid_input(
                    "layer group name cannot exceed 80 characters",
                ));
            }
            trimmed.to_string()
        }
        None => current.group_name,
    };
    db.execute(
        "UPDATE map_layers SET blend_mode = ?1, group_name = ?2, updated_at = ?3 WHERE id = ?4",
        params![next_blend, next_group, now(), layer_id],
    )?;
    layer_by_id(db, layer_id)
}

pub fn move_layer(db: &Connection, layer_id: &str, delta: i32) -> Result<Vec<MapLayerView>> {
    let current = layer_by_id(db, layer_id)?;
    if delta == 0 {
        return layers_for_map(db, &current.map_id);
    }
    let layers = layers_for_map(db, &current.map_id)?;
    let index = layers
        .iter()
        .position(|layer| layer.id == layer_id)
        .ok_or_else(|| IstoryaError::not_found("map not found"))?;
    let next_index = if delta < 0 {
        index.saturating_sub(delta.unsigned_abs() as usize)
    } else {
        (index + delta as usize).min(layers.len().saturating_sub(1))
    };
    if next_index == index {
        return Ok(layers);
    }
    let target = layers
        .get(next_index)
        .ok_or_else(|| IstoryaError::invalid_input("layer cannot move farther"))?;
    let tx = db.unchecked_transaction()?;
    tx.execute(
        "UPDATE map_layers SET position = ?1, updated_at = ?2 WHERE id = ?3",
        params![target.position, now(), current.id],
    )?;
    tx.execute(
        "UPDATE map_layers SET position = ?1, updated_at = ?2 WHERE id = ?3",
        params![current.position, now(), target.id],
    )?;
    tx.commit()?;
    layers_for_map(db, &current.map_id)
}

pub fn duplicate_layer(db: &Connection, layer_id: &str) -> Result<MapLayerView> {
    let current = layer_by_id(db, layer_id)?;
    let map = get_map(db, &current.map_id)?;
    let new_layer_id = Uuid::new_v4().to_string();
    let stamp = now();
    let next_position = current.position + 1;
    let tx = db.unchecked_transaction()?;
    tx.execute(
        "UPDATE map_layers SET position = position + 1, updated_at = ?1
         WHERE map_id = ?2 AND position >= ?3",
        params![stamp, current.map_id, next_position],
    )?;
    tx.execute(
        "INSERT INTO map_layers(
           id, map_id, title, position, visible, opacity, locked, blend_mode, group_name, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)",
        params![
            new_layer_id,
            current.map_id,
            format!("{} copy", current.title),
            next_position,
            i64::from(current.visible),
            current.opacity,
            i64::from(current.locked),
            current.blend_mode,
            current.group_name,
            stamp
        ],
    )?;
    for marker in map
        .markers
        .iter()
        .filter(|marker| marker.layer_id.as_deref() == Some(layer_id))
    {
        let reveal = serde_json::to_string(&marker.reveal)
            .map_err(|_| IstoryaError::invalid_input("marker reveal is invalid"))?;
        tx.execute(
            "INSERT INTO map_markers(
               id, map_id, layer_id, entity_id, label, x, y, visibility, reveal_json, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)",
            params![
                Uuid::new_v4().to_string(),
                marker.map_id,
                new_layer_id,
                marker.entity_id,
                marker.label,
                marker.x,
                marker.y,
                marker.visibility,
                reveal,
                stamp
            ],
        )?;
    }
    for feature in map
        .features
        .iter()
        .filter(|feature| feature.layer_id.as_deref() == Some(layer_id))
    {
        let points = serde_json::to_string(&feature.points)
            .map_err(|_| IstoryaError::invalid_input("feature points are invalid"))?;
        let reveal = serde_json::to_string(&feature.reveal)
            .map_err(|_| IstoryaError::invalid_input("feature reveal is invalid"))?;
        tx.execute(
            "INSERT INTO map_features(
               id, map_id, layer_id, kind, label, points_json, color, visibility,
               reveal_json, texture, pressure, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)",
            params![
                Uuid::new_v4().to_string(),
                feature.map_id,
                new_layer_id,
                feature.kind,
                feature.label,
                points,
                feature.color,
                feature.visibility,
                reveal,
                feature.texture,
                feature.pressure,
                stamp
            ],
        )?;
    }
    tx.execute(
        "UPDATE maps SET updated_at = ?1 WHERE id = ?2",
        params![stamp, current.map_id],
    )?;
    tx.commit()?;
    layer_by_id(db, &new_layer_id)
}

pub fn delete_layer(db: &Connection, layer_id: &str) -> Result<()> {
    let (map_id, count): (String, i64) = db
        .query_row(
            "SELECT map_id, (SELECT count(*) FROM map_layers WHERE map_id = map_layers.map_id)
             FROM map_layers WHERE id = ?1",
            params![layer_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?
        .ok_or_else(|| IstoryaError::not_found("map layer not found"))?;
    if count <= 1 {
        return Err(IstoryaError::invalid_input(
            "a map needs at least one layer",
        ));
    }
    db.execute("DELETE FROM map_layers WHERE id = ?1", params![layer_id])?;
    let _ = map_id;
    Ok(())
}

pub fn create_snapshot(db: &Connection, map_id: &str, title: &str) -> Result<MapSnapshotSummary> {
    let map = get_map(db, map_id)?;
    let title = title.trim();
    if title.is_empty() {
        return Err(IstoryaError::invalid_input(
            "snapshot title cannot be empty",
        ));
    }
    let id = Uuid::new_v4().to_string();
    let created = now();
    let data = serde_json::to_string(&map)
        .map_err(|_| IstoryaError::invalid_input("map snapshot could not be encoded"))?;
    db.execute(
        "INSERT INTO map_snapshots(id, map_id, title, data_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![id, map_id, title, data, created],
    )?;
    Ok(MapSnapshotSummary {
        id,
        map_id: map_id.to_string(),
        title: title.to_string(),
        marker_count: map.markers.len() as i64,
        created_at: created,
    })
}

pub fn list_snapshots(db: &Connection, map_id: &str) -> Result<Vec<MapSnapshotSummary>> {
    let mut statement = db.prepare(
        "SELECT s.id, s.map_id, s.title, s.data_json, s.created_at
         FROM map_snapshots s WHERE s.map_id = ?1 ORDER BY s.created_at DESC",
    )?;
    let rows = statement.query_map(params![map_id], |row| {
        let data_json: String = row.get(3)?;
        let marker_count = serde_json::from_str::<MapView>(&data_json)
            .map(|map| map.markers.len() as i64)
            .unwrap_or(0);
        Ok(MapSnapshotSummary {
            id: row.get(0)?,
            map_id: row.get(1)?,
            title: row.get(2)?,
            marker_count,
            created_at: row.get(4)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

pub fn replace_map_state(db: &Connection, map_id: &str, snapshot: MapView) -> Result<MapView> {
    get_map(db, map_id)?;
    let grid_json = serde_json::to_string(&snapshot.grid)
        .map_err(|_| IstoryaError::invalid_input("snapshot grid is invalid"))?;
    let tx = db.unchecked_transaction()?;
    tx.execute(
        "UPDATE maps SET title = ?1, parent_map_id = ?2, background_path = ?3,
           width = ?4, height = ?5, grid_json = ?6, updated_at = ?7 WHERE id = ?8",
        params![
            snapshot.title,
            snapshot.parent_map_id,
            snapshot.background_path,
            snapshot.width,
            snapshot.height,
            grid_json,
            now(),
            map_id
        ],
    )?;
    tx.execute("DELETE FROM map_markers WHERE map_id = ?1", params![map_id])?;
    tx.execute(
        "DELETE FROM map_features WHERE map_id = ?1",
        params![map_id],
    )?;
    tx.execute("DELETE FROM map_layers WHERE map_id = ?1", params![map_id])?;
    for layer in &snapshot.layers {
        tx.execute(
            "INSERT INTO map_layers(
               id, map_id, title, position, visible, opacity, locked, blend_mode, group_name, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)",
            params![
                layer.id,
                map_id,
                layer.title,
                layer.position,
                i64::from(layer.visible),
                layer.opacity.clamp(0.0, 1.0),
                i64::from(layer.locked),
                layer.blend_mode,
                layer.group_name,
                now()
            ],
        )?;
    }
    let layer_ids: HashSet<&str> = snapshot
        .layers
        .iter()
        .map(|layer| layer.id.as_str())
        .collect();
    for feature in &snapshot.features {
        let layer_id = feature
            .layer_id
            .as_deref()
            .filter(|layer_id| layer_ids.contains(layer_id));
        let points_json = serde_json::to_string(&feature.points)
            .map_err(|_| IstoryaError::invalid_input("snapshot feature points are invalid"))?;
        let reveal_json = serde_json::to_string(&feature.reveal)
            .map_err(|_| IstoryaError::invalid_input("snapshot feature reveal is invalid"))?;
        tx.execute(
            "INSERT INTO map_features(
               id, map_id, layer_id, kind, label, points_json, color, visibility,
               reveal_json, texture, pressure, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)",
            params![
                feature.id,
                map_id,
                layer_id,
                feature.kind,
                feature.label,
                points_json,
                feature.color,
                feature.visibility,
                reveal_json,
                feature.texture,
                feature.pressure,
                now()
            ],
        )?;
    }
    for marker in &snapshot.markers {
        let entity_id = match &marker.entity_id {
            Some(entity_id) => {
                let exists: i64 = tx.query_row(
                    "SELECT count(*) FROM wiki_entities WHERE id = ?1",
                    params![entity_id],
                    |row| row.get(0),
                )?;
                if exists > 0 {
                    Some(entity_id.clone())
                } else {
                    None
                }
            }
            None => None,
        };
        let layer_id = marker
            .layer_id
            .as_deref()
            .filter(|layer_id| layer_ids.contains(layer_id));
        let reveal_json = serde_json::to_string(&marker.reveal)
            .map_err(|_| IstoryaError::invalid_input("snapshot marker reveal is invalid"))?;
        tx.execute(
            "INSERT INTO map_markers(
               id, map_id, layer_id, entity_id, label, x, y, visibility,
               reveal_json, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)",
            params![
                marker.id,
                map_id,
                layer_id,
                entity_id,
                marker.label,
                marker.x,
                marker.y,
                marker.visibility,
                reveal_json,
                now()
            ],
        )?;
    }
    tx.commit()?;
    get_map(db, map_id)
}

pub fn get_snapshot(db: &Connection, snapshot_id: &str) -> Result<MapView> {
    let row: Option<(String, String)> = db
        .query_row(
            "SELECT map_id, data_json FROM map_snapshots WHERE id = ?1",
            params![snapshot_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;
    let Some((map_id, data_json)) = row else {
        return Err(IstoryaError::not_found("map snapshot not found"));
    };
    let mut snapshot: MapView = serde_json::from_str(&data_json)
        .map_err(|_| IstoryaError::invalid_input("map snapshot is invalid"))?;
    snapshot.id = map_id;
    Ok(snapshot)
}

pub fn restore_snapshot_layer(
    db: &Connection,
    snapshot_id: &str,
    layer_id: &str,
) -> Result<MapView> {
    let snapshot = get_snapshot(db, snapshot_id)?;
    let snapshot_layer = snapshot
        .layers
        .iter()
        .find(|layer| layer.id == layer_id)
        .cloned()
        .ok_or_else(|| IstoryaError::not_found("snapshot layer not found"))?;
    let mut current = get_map(db, &snapshot.id)?;
    let mut restored_layer = snapshot_layer;
    restored_layer.map_id = current.id.clone();
    if let Some(existing) = current.layers.iter_mut().find(|layer| layer.id == layer_id) {
        *existing = restored_layer;
    } else {
        current.layers.push(restored_layer);
    }
    current
        .features
        .retain(|feature| feature.layer_id.as_deref() != Some(layer_id));
    current.features.extend(
        snapshot
            .features
            .into_iter()
            .filter(|feature| feature.layer_id.as_deref() == Some(layer_id)),
    );
    current
        .markers
        .retain(|marker| marker.layer_id.as_deref() != Some(layer_id));
    current.markers.extend(
        snapshot
            .markers
            .into_iter()
            .filter(|marker| marker.layer_id.as_deref() == Some(layer_id)),
    );
    let map_id = current.id.clone();
    replace_map_state(db, &map_id, current)
}

pub fn restore_snapshot(db: &Connection, snapshot_id: &str) -> Result<MapView> {
    let (map_id, data_json): (String, String) = db
        .query_row(
            "SELECT map_id, data_json FROM map_snapshots WHERE id = ?1",
            params![snapshot_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?
        .ok_or_else(|| IstoryaError::not_found("map snapshot not found"))?;
    let snapshot: MapView = serde_json::from_str(&data_json)
        .map_err(|_| IstoryaError::invalid_input("map snapshot is invalid"))?;
    replace_map_state(db, &map_id, snapshot)
}

pub fn delete_snapshot(db: &Connection, snapshot_id: &str) -> Result<()> {
    let changed = db.execute(
        "DELETE FROM map_snapshots WHERE id = ?1",
        params![snapshot_id],
    )?;
    if changed == 0 {
        return Err(IstoryaError::not_found("map snapshot not found"));
    }
    Ok(())
}

fn is_place_type(type_name: &str) -> bool {
    let value = type_name.to_ascii_lowercase();
    value.contains("location")
        || value.contains("nation")
        || value.contains("region")
        || value.contains("world")
        || value.contains("planet")
}

fn issue(
    id: String,
    severity: &str,
    code: &str,
    message: String,
    map_id: Option<String>,
    marker_id: Option<String>,
    entity_id: Option<String>,
) -> MapContinuityIssue {
    MapContinuityIssue {
        id,
        severity: severity.into(),
        code: code.into(),
        message,
        map_id,
        marker_id,
        entity_id,
    }
}

impl Project {
    pub fn maps(&self) -> Result<Vec<MapSummary>> {
        list_maps(self.db().connection())
    }

    pub fn create_map(&self, input: &NewMapInput) -> Result<MapView> {
        create_map(self.db().connection(), input)
    }

    pub fn map(&self, map_id: &str) -> Result<MapView> {
        get_map(self.db().connection(), map_id)
    }

    pub fn update_map(&self, map_id: &str, input: &UpdateMapInput) -> Result<MapView> {
        update_map(self.db().connection(), map_id, input)
    }

    pub fn delete_map(&self, map_id: &str) -> Result<()> {
        delete_map(self.db().connection(), map_id)
    }

    pub fn create_map_marker(&self, input: &NewMapMarkerInput) -> Result<MapMarkerView> {
        create_marker(self.db().connection(), input)
    }

    pub fn update_map_marker(
        &self,
        marker_id: &str,
        input: &UpdateMapMarkerInput,
    ) -> Result<MapMarkerView> {
        update_marker(self.db().connection(), marker_id, input)
    }

    pub fn delete_map_marker(&self, marker_id: &str) -> Result<()> {
        let map_id: Option<String> = self
            .db()
            .connection()
            .query_row(
                "SELECT map_id FROM map_markers WHERE id = ?1",
                params![marker_id],
                |row| row.get(0),
            )
            .optional()?;
        if let Some(map_id) = map_id
            && let Ok(map) = self.map(&map_id)
            && let Some(marker) = map
                .markers
                .into_iter()
                .find(|marker| marker.id == marker_id)
        {
            crate::archive::add(self, "marker", &marker.label, &marker)?;
        }
        delete_marker(self.db().connection(), marker_id)
    }

    pub fn set_map_background(
        &self,
        map_id: &str,
        file_name: &str,
        bytes: &[u8],
    ) -> Result<MapView> {
        set_background(
            self.db().connection(),
            self.root(),
            map_id,
            file_name,
            bytes,
        )
    }

    pub fn map_background(&self, map_id: &str) -> Result<(String, Vec<u8>)> {
        read_background(self.db().connection(), self.root(), map_id)
    }

    pub fn clear_map_background(&self, map_id: &str) -> Result<MapView> {
        clear_background(self.db().connection(), self.root(), map_id)
    }

    pub fn create_map_layer(&self, map_id: &str, title: &str) -> Result<MapLayerView> {
        create_layer(self.db().connection(), map_id, title)
    }

    pub fn update_map_layer(
        &self,
        layer_id: &str,
        title: Option<&str>,
        visible: Option<bool>,
    ) -> Result<MapLayerView> {
        update_layer(self.db().connection(), layer_id, title, visible)
    }

    pub fn set_map_layer_properties(
        &self,
        layer_id: &str,
        opacity: Option<f64>,
        locked: Option<bool>,
    ) -> Result<MapLayerView> {
        set_layer_properties(self.db().connection(), layer_id, opacity, locked)
    }

    pub fn set_map_layer_appearance(
        &self,
        layer_id: &str,
        blend_mode: Option<&str>,
        group_name: Option<&str>,
    ) -> Result<MapLayerView> {
        set_layer_appearance(self.db().connection(), layer_id, blend_mode, group_name)
    }

    pub fn move_map_layer(&self, layer_id: &str, delta: i32) -> Result<Vec<MapLayerView>> {
        move_layer(self.db().connection(), layer_id, delta)
    }

    pub fn duplicate_map_layer(&self, layer_id: &str) -> Result<MapLayerView> {
        duplicate_layer(self.db().connection(), layer_id)
    }

    pub fn delete_map_layer(&self, layer_id: &str) -> Result<()> {
        delete_layer(self.db().connection(), layer_id)
    }

    pub fn create_map_snapshot(&self, map_id: &str, title: &str) -> Result<MapSnapshotSummary> {
        create_snapshot(self.db().connection(), map_id, title)
    }

    pub fn map_snapshots(&self, map_id: &str) -> Result<Vec<MapSnapshotSummary>> {
        list_snapshots(self.db().connection(), map_id)
    }

    pub fn map_snapshot(&self, snapshot_id: &str) -> Result<MapView> {
        get_snapshot(self.db().connection(), snapshot_id)
    }

    pub fn replace_map_state(&self, map_id: &str, mut state: MapView) -> Result<MapView> {
        if let Some(path) = &state.background_path
            && !self.root().join(path).exists()
        {
            state.background_path = None;
        }
        replace_map_state(self.db().connection(), map_id, state)
    }

    pub fn restore_map_snapshot(&self, snapshot_id: &str) -> Result<MapView> {
        restore_snapshot(self.db().connection(), snapshot_id)
    }

    pub fn restore_map_layer_from_snapshot(
        &self,
        snapshot_id: &str,
        layer_id: &str,
    ) -> Result<MapView> {
        restore_snapshot_layer(self.db().connection(), snapshot_id, layer_id)
    }

    pub fn delete_map_snapshot(&self, snapshot_id: &str) -> Result<()> {
        delete_snapshot(self.db().connection(), snapshot_id)
    }

    pub fn create_map_feature(&self, input: &NewMapFeatureInput) -> Result<MapFeatureView> {
        create_feature(self.db().connection(), input)
    }

    pub fn update_map_feature(
        &self,
        feature_id: &str,
        input: &UpdateMapFeatureInput,
    ) -> Result<MapFeatureView> {
        update_feature(self.db().connection(), feature_id, input)
    }

    pub fn delete_map_feature(&self, feature_id: &str) -> Result<()> {
        let map_id: Option<String> = self
            .db()
            .connection()
            .query_row(
                "SELECT map_id FROM map_features WHERE id = ?1",
                params![feature_id],
                |row| row.get(0),
            )
            .optional()?;
        if let Some(map_id) = map_id
            && let Ok(map) = self.map(&map_id)
            && let Some(feature) = map
                .features
                .into_iter()
                .find(|feature| feature.id == feature_id)
        {
            crate::archive::add(self, "feature", &feature.label, &feature)?;
        }
        delete_feature(self.db().connection(), feature_id)
    }

    pub fn map_continuity(&self) -> Result<Vec<MapContinuityIssue>> {
        let entities = self.entities(None)?;
        let maps = self.maps()?;
        let snapshot = self.snapshot();
        let mut manuscript = String::new();
        for book in &snapshot.books {
            for chapter in &book.chapters {
                if let Ok(document) = self.read_document(&chapter.id) {
                    manuscript.push_str(&document.content);
                    manuscript.push('\n');
                }
                for scene in &chapter.scenes {
                    if let Ok(document) = self.read_document(&scene.id) {
                        manuscript.push_str(&document.content);
                        manuscript.push('\n');
                    }
                }
            }
        }
        let manuscript = manuscript.to_lowercase();
        let mut placed = HashSet::new();
        let mut issues = Vec::new();
        for summary in &maps {
            let map = self.map(&summary.id)?;
            for marker in &map.markers {
                let Some(entity_id) = &marker.entity_id else {
                    continue;
                };
                placed.insert(entity_id.clone());
                let Some(entity) = entities.iter().find(|entity| &entity.id == entity_id) else {
                    continue;
                };
                if !is_place_type(&entity.type_name) {
                    issues.push(issue(
                        format!("marker-not-place:{}", marker.id),
                        "warning",
                        "marker_not_place",
                        format!(
                            "\"{}\" on \"{}\" links to a {}, not a place.",
                            marker.label, map.title, entity.type_name
                        ),
                        Some(map.id.clone()),
                        Some(marker.id.clone()),
                        Some(entity.id.clone()),
                    ));
                }
                if !marker.label.trim().is_empty()
                    && !marker.label.trim().eq_ignore_ascii_case(entity.name.trim())
                    && is_place_type(&entity.type_name)
                {
                    issues.push(issue(
                        format!("marker-label:{}", marker.id),
                        "info",
                        "marker_label_mismatch",
                        format!(
                            "Marker \"{}\" uses a different label than its entry \"{}\".",
                            marker.label, entity.name
                        ),
                        Some(map.id.clone()),
                        Some(marker.id.clone()),
                        Some(entity.id.clone()),
                    ));
                }
            }
        }
        for entity in &entities {
            if !is_place_type(&entity.type_name) || entity.name.trim().len() < 3 {
                continue;
            }
            let mentioned = manuscript.contains(&entity.name.to_lowercase());
            if mentioned && !placed.contains(&entity.id) {
                issues.push(issue(
                    format!("place-unmapped:{}", entity.id),
                    "warning",
                    "place_without_marker",
                    format!(
                        "\"{}\" appears in the manuscript but has no map marker.",
                        entity.name
                    ),
                    None,
                    None,
                    Some(entity.id.clone()),
                ));
            }
            if !mentioned && placed.contains(&entity.id) {
                issues.push(issue(
                    format!("place-unmentioned:{}", entity.id),
                    "info",
                    "marker_without_mention",
                    format!(
                        "\"{}\" is placed on a map but does not appear in the manuscript.",
                        entity.name
                    ),
                    None,
                    None,
                    Some(entity.id.clone()),
                ));
            }
        }
        issues.sort_by(|left, right| {
            left.severity
                .cmp(&right.severity)
                .then_with(|| left.message.cmp(&right.message))
        });
        Ok(issues)
    }

    pub fn reader_map(&self, profile_id: &str, map_id: &str) -> Result<MapView> {
        let view = self.reader_view(profile_id)?;
        let visible: HashSet<String> = view.entities.into_iter().map(|entity| entity.id).collect();
        let revealed: HashSet<String> = reader::progression(self.db().connection(), profile_id)?
            .into_iter()
            .collect();
        let manual = reader::manual_reveals(self.db().connection(), profile_id)?;
        let mut map = get_map(self.db().connection(), map_id)?;
        let visible_layers: HashSet<String> = map
            .layers
            .iter()
            .filter(|layer| layer.visible)
            .map(|layer| layer.id.clone())
            .collect();
        map.layers.retain(|layer| layer.visible);
        map.features.retain(|feature| {
            if feature
                .layer_id
                .as_ref()
                .is_some_and(|layer_id| !visible_layers.contains(layer_id))
            {
                return false;
            }
            reader::subject_visible(
                &feature.visibility,
                &feature.reveal,
                "feature",
                &feature.id,
                &revealed,
                &manual,
            )
        });
        map.markers.retain(|marker| {
            if marker
                .layer_id
                .as_ref()
                .is_some_and(|layer_id| !visible_layers.contains(layer_id))
            {
                return false;
            }
            if let Some(entity_id) = &marker.entity_id
                && !visible.contains(entity_id)
            {
                return false;
            }
            reader::subject_visible(
                &marker.visibility,
                &marker.reveal,
                "marker",
                &marker.id,
                &revealed,
                &manual,
            )
        });
        Ok(map)
    }
}
