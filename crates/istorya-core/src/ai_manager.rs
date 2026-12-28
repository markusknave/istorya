use crate::ai::{AiCapability, AiGate};
use crate::error::{IstoryaError, Result};
use chrono::{DateTime, Utc};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::io::{Read, Write};
use std::net::{IpAddr, SocketAddr, TcpStream, ToSocketAddrs};
use std::time::Duration;

const MAX_JSON_RESPONSE_BYTES: u64 = 16 * 1024 * 1024;
const MAX_INFERENCE_RESPONSE_BYTES: u64 = 32 * 1024 * 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiModelView {
    pub id: String,
    pub runtime_id: String,
    pub name: String,
    pub display_name: String,
    pub context_size: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiRuntimeView {
    pub id: String,
    pub kind: String,
    pub endpoint: String,
    pub label: String,
    pub enabled: bool,
    pub models: Vec<AiModelView>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedRuntime {
    pub kind: String,
    pub endpoint: String,
    pub models: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiAssignmentView {
    pub task: String,
    pub model_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiFindingView {
    pub id: String,
    pub assistant: String,
    pub severity: String,
    pub confidence: f64,
    pub status: String,
    pub title: String,
    pub detail: String,
    pub source: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiScheduleView {
    pub mode: String,
    pub interval_seconds: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiPermissionView {
    pub capability: String,
    pub allowed: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiJobView {
    pub id: String,
    pub task: String,
    pub prompt: String,
    pub profile_id: String,
    pub context_profile_id: Option<String>,
    pub status: String,
    pub finding_id: Option<String>,
    pub error: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiIndexStatus {
    pub sources: usize,
    pub updated_at: Option<DateTime<Utc>>,
    pub updated: usize,
    pub unchanged: usize,
    pub removed: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiContextProfileView {
    pub id: String,
    pub name: String,
    pub instructions: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiContextResult {
    pub context: String,
    pub sources: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiAssistantResult {
    pub text: String,
    pub task: String,
    pub model: String,
    pub context_sources: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewAiFindingInput {
    pub assistant: String,
    pub severity: String,
    pub confidence: f64,
    pub title: String,
    pub detail: String,
    pub source: String,
}

pub const AI_TASKS: &[&str] = &[
    "reasoning",
    "writing_analysis",
    "extraction",
    "recognition",
    "embeddings",
    "summarization",
    "continuity",
    "research",
    "classification",
];

pub const AI_ASSISTANTS: &[&str] = &[
    "writing",
    "continuity",
    "worldbuilding",
    "research",
    "import",
    "project",
];

fn capability_name(capability: AiCapability) -> &'static str {
    match capability {
        AiCapability::WritingAssistant => "writing_assistant",
        AiCapability::Grammar => "grammar",
        AiCapability::Punctuation => "punctuation",
        AiCapability::EntityExtraction => "entity_extraction",
        AiCapability::EntityRecognition => "entity_recognition",
        AiCapability::Embeddings => "embeddings",
        AiCapability::SemanticSearch => "semantic_search",
        AiCapability::Indexing => "indexing",
        AiCapability::Continuity => "continuity",
        AiCapability::Summaries => "summaries",
        AiCapability::Recommendations => "recommendations",
        AiCapability::BackgroundAnalysis => "background_analysis",
        AiCapability::ModelRuntime => "model_runtime",
    }
}

fn permission_allowed(db: &Connection, gate: &AiGate, capability: AiCapability) -> Result<bool> {
    gate.ensure(capability)?;
    let name = capability_name(capability);
    let allowed: Option<i64> = db
        .query_row(
            "SELECT allowed FROM ai_permissions WHERE capability = ?1",
            params![name],
            |row| row.get(0),
        )
        .optional()?;
    Ok(allowed.unwrap_or(1) != 0)
}

fn ensure_permission(db: &Connection, gate: &AiGate, capability: AiCapability) -> Result<()> {
    if permission_allowed(db, gate, capability)? {
        return Ok(());
    }
    Err(IstoryaError::new(
        crate::error::codes::AI_DISABLED,
        format!("AI capability {} is disabled", capability_name(capability)),
    ))
}

pub fn permissions(db: &Connection, gate: &AiGate) -> Result<Vec<AiPermissionView>> {
    ensure_permission(db, gate, AiCapability::ModelRuntime)?;
    let mut result = Vec::new();
    for capability in crate::ai::ALL_CAPABILITIES {
        result.push(AiPermissionView {
            capability: capability_name(*capability).to_string(),
            allowed: permission_allowed(db, gate, *capability)?,
        });
    }
    Ok(result)
}

pub fn set_permission(
    db: &Connection,
    gate: &AiGate,
    capability: &str,
    allowed: bool,
) -> Result<()> {
    ensure_permission(db, gate, AiCapability::ModelRuntime)?;
    if !crate::ai::ALL_CAPABILITIES
        .iter()
        .any(|item| capability_name(*item) == capability)
    {
        return Err(IstoryaError::invalid_input("unknown AI capability"));
    }
    db.execute(
        "INSERT INTO ai_permissions(capability, allowed) VALUES (?1, ?2)
         ON CONFLICT(capability) DO UPDATE SET allowed = excluded.allowed",
        params![capability, i64::from(allowed)],
    )?;
    Ok(())
}

fn valid_kind(kind: &str) -> bool {
    matches!(kind, "ollama" | "lm_studio" | "llama_cpp")
}

fn parse_local_endpoint(endpoint: &str) -> Result<(String, u16, String)> {
    if endpoint
        .chars()
        .any(|character| character.is_control() || character.is_whitespace())
    {
        return Err(IstoryaError::invalid_input(
            "runtime endpoint contains invalid characters",
        ));
    }
    let rest = endpoint
        .strip_prefix("http://")
        .ok_or_else(|| IstoryaError::invalid_input("only local http endpoints are allowed"))?;
    let (authority, base_path) = match rest.split_once('/') {
        Some((authority, path)) => (authority, format!("/{path}")),
        None => (rest, String::new()),
    };
    let (host, port) = match authority.rsplit_once(':') {
        Some((host, port)) => (
            host,
            port.parse::<u16>()
                .map_err(|_| IstoryaError::invalid_input("invalid runtime port"))?,
        ),
        None => (authority, 80),
    };
    let host = host.trim_matches(['[', ']']);
    let ip = host
        .parse::<IpAddr>()
        .or_else(|_| {
            host.to_socket_addrs()
                .ok()
                .and_then(|mut addresses| addresses.next())
                .map(|address| address.ip())
                .ok_or(())
        })
        .map_err(|_| IstoryaError::invalid_input("runtime host cannot be resolved"))?;
    if !ip.is_loopback() {
        return Err(IstoryaError::invalid_input(
            "AI runtimes must be on this device",
        ));
    }
    Ok((ip.to_string(), port, base_path))
}

fn http_json(endpoint: &str, path: &str) -> Result<Value> {
    let (host, port, base_path) = parse_local_endpoint(endpoint)?;
    let address = SocketAddr::new(
        host.parse::<IpAddr>()
            .map_err(|_| IstoryaError::invalid_input("runtime host must be an IP address"))?,
        port,
    );
    let mut stream = TcpStream::connect_timeout(&address, Duration::from_millis(600))
        .map_err(|error| IstoryaError::io(format!("runtime is not reachable: {error}")))?;
    stream.set_read_timeout(Some(Duration::from_secs(3)))?;
    stream.set_write_timeout(Some(Duration::from_secs(3)))?;
    let target = format!("{base_path}{path}");
    write!(
        stream,
        "GET {target} HTTP/1.1\r\nHost: {host}:{port}\r\nAccept: application/json\r\nConnection: close\r\n\r\n"
    )?;
    let mut response = Vec::new();
    let read =
        std::io::Read::take(stream, MAX_JSON_RESPONSE_BYTES + 1).read_to_end(&mut response)?;
    if read as u64 > MAX_JSON_RESPONSE_BYTES {
        return Err(IstoryaError::io("runtime response exceeds the size limit"));
    }
    let split = response
        .windows(4)
        .position(|window| window == b"\r\n\r\n")
        .ok_or_else(|| IstoryaError::io("runtime returned an invalid HTTP response"))?;
    let headers = String::from_utf8_lossy(&response[..split]);
    if !headers.starts_with("HTTP/1.1 200") && !headers.starts_with("HTTP/1.0 200") {
        return Err(IstoryaError::io("runtime returned a non-success status"));
    }
    serde_json::from_slice(&response[split + 4..])
        .map_err(|error| IstoryaError::io(format!("runtime returned invalid JSON: {error}")))
}

fn http_post_json(endpoint: &str, path: &str, body: &Value) -> Result<Value> {
    let (host, port, base_path) = parse_local_endpoint(endpoint)?;
    let address = SocketAddr::new(
        host.parse::<IpAddr>()
            .map_err(|_| IstoryaError::invalid_input("runtime host must be an IP address"))?,
        port,
    );
    let mut stream = TcpStream::connect_timeout(&address, Duration::from_millis(800))
        .map_err(|error| IstoryaError::io(format!("runtime is not reachable: {error}")))?;
    stream.set_read_timeout(Some(Duration::from_secs(120)))?;
    stream.set_write_timeout(Some(Duration::from_secs(10)))?;
    let payload = serde_json::to_string(body)?;
    let target = format!("{base_path}{path}");
    write!(
        stream,
        "POST {target} HTTP/1.1\r\nHost: {host}:{port}\r\nContent-Type: application/json\r\nAccept: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        payload.len(),
        payload
    )?;
    let mut response = Vec::new();
    let read =
        std::io::Read::take(stream, MAX_INFERENCE_RESPONSE_BYTES + 1).read_to_end(&mut response)?;
    if read as u64 > MAX_INFERENCE_RESPONSE_BYTES {
        return Err(IstoryaError::io("runtime response exceeds the size limit"));
    }
    let split = response
        .windows(4)
        .position(|window| window == b"\r\n\r\n")
        .ok_or_else(|| IstoryaError::io("runtime returned an invalid HTTP response"))?;
    let headers = String::from_utf8_lossy(&response[..split]);
    if !headers.starts_with("HTTP/1.1 200") && !headers.starts_with("HTTP/1.0 200") {
        return Err(IstoryaError::io("runtime returned a non-success status"));
    }
    serde_json::from_slice(&response[split + 4..])
        .map_err(|error| IstoryaError::io(format!("runtime returned invalid JSON: {error}")))
}

fn capability_for_task(task: &str) -> AiCapability {
    match task {
        "writing_analysis" => AiCapability::WritingAssistant,
        "continuity" => AiCapability::Continuity,
        "summarization" => AiCapability::Summaries,
        "research" => AiCapability::Recommendations,
        "classification" => AiCapability::EntityExtraction,
        "extraction" => AiCapability::EntityExtraction,
        "recognition" => AiCapability::EntityRecognition,
        "embeddings" => AiCapability::Embeddings,
        _ => AiCapability::BackgroundAnalysis,
    }
}

pub fn build_context(
    db: &Connection,
    manuscript: &crate::manuscript::Manuscript,
    gate: &AiGate,
    profile_id: &str,
    query: &str,
    limit: usize,
) -> Result<AiContextResult> {
    ensure_permission(db, gate, AiCapability::BackgroundAnalysis)?;
    let view = crate::reader::reader_view(db, manuscript, profile_id)?;
    let mut context = String::new();
    let mut sources = Vec::new();
    let terms: Vec<String> = query
        .split_whitespace()
        .map(|term| {
            term.trim_matches(|character: char| !character.is_alphanumeric())
                .to_lowercase()
        })
        .filter(|term| !term.is_empty())
        .collect();
    let matches = |text: &str| {
        terms.is_empty() || {
            let lower = text.to_lowercase();
            terms.iter().any(|term| lower.contains(term))
        }
    };
    for book in &view.books {
        for chapter in &book.chapters {
            if (matches(&chapter.content) || matches(&chapter.title)) && context.len() < 60_000 {
                context.push_str(&format!("## {}\n{}\n\n", chapter.title, chapter.content));
                sources.push(format!("chapter:{}", chapter.id));
            }
            for scene in &chapter.scenes {
                if context.len() >= 60_000 {
                    break;
                }
                if matches(&scene.content) || matches(&scene.title) {
                    context.push_str(&format!("### {}\n{}\n\n", scene.title, scene.content));
                    sources.push(format!("scene:{}", scene.id));
                }
            }
        }
    }
    for entity in view.entities.iter().take(limit.clamp(1, 200)) {
        if context.len() >= 80_000 {
            break;
        }
        context.push_str(&format!(
            "Entity {} ({}) summary: {}\n",
            entity.name, entity.type_name, entity.summary
        ));
        for field in &entity.fields {
            context.push_str(&format!(
                "- {}: {}\n",
                field.label,
                field
                    .value
                    .as_ref()
                    .map(|value| value.to_string())
                    .unwrap_or_default()
            ));
        }
        sources.push(format!("entity:{}", entity.id));
    }
    Ok(AiContextResult { context, sources })
}

pub struct AssistantRequest<'a> {
    pub profile_id: &'a str,
    pub task: &'a str,
    pub prompt: &'a str,
    pub limit: usize,
    pub context_profile_id: Option<&'a str>,
}

pub fn run_assistant(
    db: &Connection,
    manuscript: &crate::manuscript::Manuscript,
    gate: &AiGate,
    request: AssistantRequest<'_>,
) -> Result<AiAssistantResult> {
    let AssistantRequest {
        profile_id,
        task,
        prompt,
        limit,
        context_profile_id,
    } = request;
    ensure_permission(db, gate, capability_for_task(task))?;
    let prompt = prompt.trim();
    if prompt.is_empty() {
        return Err(IstoryaError::invalid_input(
            "assistant prompt cannot be empty",
        ));
    }
    let assignment: Option<String> = db
        .query_row(
            "SELECT model_id FROM ai_assignments WHERE task = ?1",
            params![task],
            |row| row.get(0),
        )
        .optional()?
        .flatten();
    let model_id = assignment
        .ok_or_else(|| IstoryaError::invalid_input("assign a local model to this task first"))?;
    let model: (String, String, String) = db
        .query_row(
            "SELECT m.name, r.kind, r.endpoint
             FROM ai_models m JOIN ai_runtimes r ON r.id = m.runtime_id
             WHERE m.id = ?1",
            params![model_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()?
        .ok_or_else(|| IstoryaError::not_found("assigned AI model not found"))?;
    let context = build_context(db, manuscript, gate, profile_id, prompt, limit)?;
    let instructions = if let Some(profile_id) = context_profile_id {
        db.query_row(
            "SELECT instructions FROM ai_context_profiles WHERE id = ?1",
            params![profile_id],
            |row| row.get::<_, String>(0),
        )
        .optional()?
        .unwrap_or_default()
    } else {
        String::new()
    };
    let full_prompt = format!(
        "You are Istorya's local {task} assistant. Use only the context below. Do not claim to edit the manuscript or reveal content outside the context.\n\nUSER PROFILE INSTRUCTIONS:\n{instructions}\n\nCONTEXT:\n{}\n\nREQUEST:\n{prompt}",
        context.context
    );
    let payload = if model.1 == "ollama" {
        json!({ "model": model.0, "prompt": full_prompt, "stream": false, "options": { "temperature": 0.2 } })
    } else {
        json!({
            "model": model.0,
            "messages": [
                { "role": "system", "content": "You are a local writing assistant. You cannot edit files." },
                { "role": "user", "content": full_prompt }
            ],
            "temperature": 0.2
        })
    };
    let path = if model.1 == "ollama" {
        "/api/generate"
    } else {
        "/v1/chat/completions"
    };
    let response = http_post_json(&model.2, path, &payload)?;
    let text = if model.1 == "ollama" {
        response
            .get("response")
            .and_then(Value::as_str)
            .unwrap_or_default()
    } else {
        response
            .pointer("/choices/0/message/content")
            .and_then(Value::as_str)
            .unwrap_or_default()
    };
    if text.trim().is_empty() {
        return Err(IstoryaError::io(
            "runtime returned an empty assistant response",
        ));
    }
    Ok(AiAssistantResult {
        text: text.trim().to_string(),
        task: task.to_string(),
        model: model.0,
        context_sources: context.sources,
    })
}

pub fn run_check(
    db: &Connection,
    manuscript: &crate::manuscript::Manuscript,
    gate: &AiGate,
    profile_id: &str,
    prompt: &str,
) -> Result<AiFindingView> {
    ensure_permission(db, gate, AiCapability::Continuity)?;
    let result = run_assistant(
        db,
        manuscript,
        gate,
        AssistantRequest {
            profile_id,
            task: "continuity",
            prompt,
            limit: 80,
            context_profile_id: None,
        },
    )?;
    create_finding(
        db,
        gate,
        &NewAiFindingInput {
            assistant: "continuity".into(),
            severity: "warning".into(),
            confidence: 0.6,
            title: "Local continuity check".into(),
            detail: result.text,
            source: format!("model:{}", result.model),
        },
    )
}

pub fn run_language_check(
    db: &Connection,
    manuscript: &crate::manuscript::Manuscript,
    gate: &AiGate,
    profile_id: &str,
    prompt: &str,
) -> Result<AiFindingView> {
    ensure_permission(db, gate, AiCapability::WritingAssistant)?;
    ensure_permission(db, gate, AiCapability::Grammar)?;
    ensure_permission(db, gate, AiCapability::Punctuation)?;
    let result = run_assistant(
        db,
        manuscript,
        gate,
        AssistantRequest {
            profile_id,
            task: "writing_analysis",
            prompt,
            limit: 80,
            context_profile_id: None,
        },
    )?;
    create_finding(
        db,
        gate,
        &NewAiFindingInput {
            assistant: "writing".into(),
            severity: "info".into(),
            confidence: 0.6,
            title: "Local language check".into(),
            detail: result.text,
            source: format!("model:{}", result.model),
        },
    )
}

fn models_from_payload(kind: &str, payload: &Value) -> Vec<String> {
    if kind == "ollama" {
        payload
            .get("models")
            .and_then(Value::as_array)
            .map(|models| {
                models
                    .iter()
                    .filter_map(|model| model.get("name").and_then(Value::as_str))
                    .map(str::to_string)
                    .collect()
            })
            .unwrap_or_default()
    } else {
        payload
            .get("data")
            .and_then(Value::as_array)
            .map(|models| {
                models
                    .iter()
                    .filter_map(|model| model.get("id").and_then(Value::as_str))
                    .map(str::to_string)
                    .collect()
            })
            .unwrap_or_default()
    }
}

pub fn detect_runtimes(gate: &AiGate) -> Result<Vec<DetectedRuntime>> {
    gate.ensure(AiCapability::ModelRuntime)?;
    let candidates = [
        ("ollama", "http://127.0.0.1:11434", "/api/tags"),
        ("lm_studio", "http://127.0.0.1:1234", "/v1/models"),
        ("llama_cpp", "http://127.0.0.1:8080", "/v1/models"),
    ];
    let mut detected = Vec::new();
    for (kind, endpoint, path) in candidates {
        if let Ok(payload) = http_json(endpoint, path) {
            detected.push(DetectedRuntime {
                kind: kind.to_string(),
                endpoint: endpoint.to_string(),
                models: models_from_payload(kind, &payload),
            });
        }
    }
    Ok(detected)
}

fn models_for_runtime(db: &Connection, runtime_id: &str) -> Result<Vec<AiModelView>> {
    let mut statement = db.prepare(
        "SELECT id, runtime_id, name, display_name, context_size
         FROM ai_models WHERE runtime_id = ?1 ORDER BY name",
    )?;
    let rows = statement.query_map(params![runtime_id], |row| {
        Ok(AiModelView {
            id: row.get(0)?,
            runtime_id: row.get(1)?,
            name: row.get(2)?,
            display_name: row.get(3)?,
            context_size: row.get(4)?,
        })
    })?;
    let mut models = Vec::new();
    for row in rows {
        models.push(row?);
    }
    Ok(models)
}

pub fn list_runtimes(db: &Connection, gate: &AiGate) -> Result<Vec<AiRuntimeView>> {
    ensure_permission(db, gate, AiCapability::ModelRuntime)?;
    let mut statement = db.prepare(
        "SELECT id, kind, endpoint, label, enabled, created_at
         FROM ai_runtimes ORDER BY created_at",
    )?;
    let rows = statement.query_map([], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, String>(2)?,
            row.get::<_, String>(3)?,
            row.get::<_, i64>(4)? != 0,
        ))
    })?;
    let mut runtimes = Vec::new();
    for row in rows {
        let (id, kind, endpoint, label, enabled) = row?;
        let models = models_for_runtime(db, &id)?;
        runtimes.push(AiRuntimeView {
            id,
            kind,
            endpoint,
            label,
            enabled,
            models,
        });
    }
    Ok(runtimes)
}

pub fn add_runtime(
    db: &Connection,
    gate: &AiGate,
    kind: &str,
    endpoint: &str,
    label: &str,
) -> Result<AiRuntimeView> {
    ensure_permission(db, gate, AiCapability::ModelRuntime)?;
    if !valid_kind(kind) {
        return Err(IstoryaError::invalid_input("unknown runtime kind"));
    }
    parse_local_endpoint(endpoint)?;
    let label = label.trim();
    if label.is_empty() {
        return Err(IstoryaError::invalid_input("runtime label cannot be empty"));
    }
    let id = uuid::Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    db.execute(
        "INSERT INTO ai_runtimes(id, kind, endpoint, label, enabled, created_at)
         VALUES (?1, ?2, ?3, ?4, 1, ?5)",
        params![id, kind, endpoint, label, now],
    )?;
    Ok(AiRuntimeView {
        id,
        kind: kind.to_string(),
        endpoint: endpoint.to_string(),
        label: label.to_string(),
        enabled: true,
        models: Vec::new(),
    })
}

pub fn refresh_runtime(
    db: &Connection,
    gate: &AiGate,
    runtime_id: &str,
) -> Result<Vec<AiModelView>> {
    ensure_permission(db, gate, AiCapability::ModelRuntime)?;
    let runtime: (String, String) = db
        .query_row(
            "SELECT kind, endpoint FROM ai_runtimes WHERE id = ?1",
            params![runtime_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?
        .ok_or_else(|| IstoryaError::not_found("AI runtime not found"))?;
    let path = if runtime.0 == "ollama" {
        "/api/tags"
    } else {
        "/v1/models"
    };
    let payload = http_json(&runtime.1, path)?;
    let names = models_from_payload(&runtime.0, &payload);
    let now = Utc::now().to_rfc3339();
    for name in names {
        db.execute(
            "INSERT OR IGNORE INTO ai_models(id, runtime_id, name, display_name, context_size, created_at)
             VALUES (?1, ?2, ?3, ?3, NULL, ?4)",
            params![uuid::Uuid::new_v4().to_string(), runtime_id, name, now],
        )?;
    }
    models_for_runtime(db, runtime_id)
}

pub fn register_model(
    db: &Connection,
    gate: &AiGate,
    runtime_id: &str,
    name: &str,
    display_name: &str,
    context_size: Option<i64>,
) -> Result<AiModelView> {
    ensure_permission(db, gate, AiCapability::ModelRuntime)?;
    let name = name.trim();
    if name.is_empty() {
        return Err(IstoryaError::invalid_input("model name cannot be empty"));
    }
    let exists: i64 = db.query_row(
        "SELECT count(*) FROM ai_runtimes WHERE id = ?1",
        params![runtime_id],
        |row| row.get(0),
    )?;
    if exists == 0 {
        return Err(IstoryaError::not_found("AI runtime not found"));
    }
    let id = uuid::Uuid::new_v4().to_string();
    db.execute(
        "INSERT INTO ai_models(id, runtime_id, name, display_name, context_size, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            id,
            runtime_id,
            name,
            if display_name.trim().is_empty() {
                name
            } else {
                display_name.trim()
            },
            context_size,
            Utc::now().to_rfc3339()
        ],
    )?;
    Ok(AiModelView {
        id,
        runtime_id: runtime_id.to_string(),
        name: name.to_string(),
        display_name: display_name.trim().to_string(),
        context_size,
    })
}

pub fn assignments(db: &Connection, gate: &AiGate) -> Result<Vec<AiAssignmentView>> {
    ensure_permission(db, gate, AiCapability::ModelRuntime)?;
    let mut result = Vec::new();
    for task in AI_TASKS {
        let model_id: Option<String> = db
            .query_row(
                "SELECT model_id FROM ai_assignments WHERE task = ?1",
                params![task],
                |row| row.get(0),
            )
            .optional()?
            .flatten();
        result.push(AiAssignmentView {
            task: (*task).to_string(),
            model_id,
        });
    }
    Ok(result)
}

pub fn set_assignment(
    db: &Connection,
    gate: &AiGate,
    task: &str,
    model_id: Option<&str>,
) -> Result<()> {
    ensure_permission(db, gate, AiCapability::ModelRuntime)?;
    if !AI_TASKS.contains(&task) {
        return Err(IstoryaError::invalid_input("unknown AI task"));
    }
    if let Some(model_id) = model_id {
        let exists: i64 = db.query_row(
            "SELECT count(*) FROM ai_models WHERE id = ?1",
            params![model_id],
            |row| row.get(0),
        )?;
        if exists == 0 {
            return Err(IstoryaError::not_found("AI model not found"));
        }
    }
    db.execute(
        "INSERT INTO ai_assignments(task, model_id, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(task) DO UPDATE SET model_id = excluded.model_id, updated_at = excluded.updated_at",
        params![task, model_id, Utc::now().to_rfc3339()],
    )?;
    Ok(())
}

pub fn list_findings(db: &Connection, gate: &AiGate) -> Result<Vec<AiFindingView>> {
    ensure_permission(db, gate, AiCapability::BackgroundAnalysis)?;
    let mut statement = db.prepare(
        "SELECT id, assistant, severity, confidence, status, title, detail, source,
                created_at, updated_at
         FROM ai_findings ORDER BY created_at DESC",
    )?;
    let rows = statement.query_map([], |row| {
        let created_at: String = row.get(8)?;
        let updated_at: String = row.get(9)?;
        Ok(AiFindingView {
            id: row.get(0)?,
            assistant: row.get(1)?,
            severity: row.get(2)?,
            confidence: row.get(3)?,
            status: row.get(4)?,
            title: row.get(5)?,
            detail: row.get(6)?,
            source: row.get(7)?,
            created_at: DateTime::parse_from_rfc3339(&created_at)
                .map(|value| value.with_timezone(&Utc))
                .unwrap_or_else(|_| Utc::now()),
            updated_at: DateTime::parse_from_rfc3339(&updated_at)
                .map(|value| value.with_timezone(&Utc))
                .unwrap_or_else(|_| Utc::now()),
        })
    })?;
    let mut findings = Vec::new();
    for row in rows {
        findings.push(row?);
    }
    Ok(findings)
}

pub fn create_finding(
    db: &Connection,
    gate: &AiGate,
    input: &NewAiFindingInput,
) -> Result<AiFindingView> {
    ensure_permission(db, gate, AiCapability::BackgroundAnalysis)?;
    if !AI_ASSISTANTS.contains(&input.assistant.as_str()) {
        return Err(IstoryaError::invalid_input("unknown assistant"));
    }
    if !matches!(input.severity.as_str(), "info" | "warning" | "error") {
        return Err(IstoryaError::invalid_input("unknown finding severity"));
    }
    if input.title.trim().is_empty() {
        return Err(IstoryaError::invalid_input("finding title cannot be empty"));
    }
    let id = uuid::Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    db.execute(
        "INSERT INTO ai_findings(id, assistant, severity, confidence, status, title, detail, source, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, 'open', ?5, ?6, ?7, ?8, ?8)",
        params![
            id,
            input.assistant,
            input.severity,
            input.confidence.clamp(0.0, 1.0),
            input.title.trim(),
            input.detail.trim(),
            input.source,
            now
        ],
    )?;
    Ok(AiFindingView {
        id,
        assistant: input.assistant.clone(),
        severity: input.severity.clone(),
        confidence: input.confidence.clamp(0.0, 1.0),
        status: "open".into(),
        title: input.title.trim().to_string(),
        detail: input.detail.trim().to_string(),
        source: input.source.clone(),
        created_at: DateTime::parse_from_rfc3339(&now)
            .map(|value| value.with_timezone(&Utc))
            .unwrap_or_else(|_| Utc::now()),
        updated_at: DateTime::parse_from_rfc3339(&now)
            .map(|value| value.with_timezone(&Utc))
            .unwrap_or_else(|_| Utc::now()),
    })
}

pub fn set_finding_status(
    db: &Connection,
    gate: &AiGate,
    finding_id: &str,
    status: &str,
) -> Result<()> {
    ensure_permission(db, gate, AiCapability::BackgroundAnalysis)?;
    if !matches!(
        status,
        "open" | "accepted" | "rejected" | "dismissed" | "postponed"
    ) {
        return Err(IstoryaError::invalid_input("unknown finding status"));
    }
    let changed = db.execute(
        "UPDATE ai_findings SET status = ?1, updated_at = ?2 WHERE id = ?3",
        params![status, Utc::now().to_rfc3339(), finding_id],
    )?;
    if changed == 0 {
        return Err(IstoryaError::not_found("finding not found"));
    }
    Ok(())
}

pub fn schedule(db: &Connection, gate: &AiGate) -> Result<AiScheduleView> {
    ensure_permission(db, gate, AiCapability::BackgroundAnalysis)?;
    let row: Option<(String, i64)> = db
        .query_row(
            "SELECT mode, interval_seconds FROM ai_schedule WHERE id = 'default'",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;
    let (mode, interval_seconds) = row.unwrap_or_else(|| ("manual".into(), 0));
    Ok(AiScheduleView {
        mode,
        interval_seconds,
    })
}

pub fn set_schedule(
    db: &Connection,
    gate: &AiGate,
    mode: &str,
    interval_seconds: i64,
) -> Result<AiScheduleView> {
    ensure_permission(db, gate, AiCapability::BackgroundAnalysis)?;
    if !matches!(
        mode,
        "manual" | "after_save" | "after_edits" | "on_close" | "interval" | "before_export"
    ) {
        return Err(IstoryaError::invalid_input("unknown schedule mode"));
    }
    if interval_seconds < 0 {
        return Err(IstoryaError::invalid_input("interval cannot be negative"));
    }
    db.execute(
        "INSERT INTO ai_schedule(id, mode, interval_seconds, updated_at)
         VALUES ('default', ?1, ?2, ?3)
         ON CONFLICT(id) DO UPDATE SET mode = excluded.mode,
           interval_seconds = excluded.interval_seconds, updated_at = excluded.updated_at",
        params![mode, interval_seconds, Utc::now().to_rfc3339()],
    )?;
    Ok(AiScheduleView {
        mode: mode.to_string(),
        interval_seconds,
    })
}

pub fn assistants() -> Value {
    json!({
        "assistants": AI_ASSISTANTS,
        "tasks": AI_TASKS,
    })
}

pub fn index_status(db: &Connection, gate: &AiGate) -> Result<AiIndexStatus> {
    ensure_permission(db, gate, AiCapability::Indexing)?;
    let sources: i64 = db.query_row("SELECT count(*) FROM ai_index_sources", [], |row| {
        row.get(0)
    })?;
    let updated_at: Option<String> = db
        .query_row("SELECT max(updated_at) FROM ai_index_sources", [], |row| {
            row.get(0)
        })
        .optional()?
        .flatten();
    Ok(AiIndexStatus {
        sources: sources.max(0) as usize,
        updated_at: updated_at.and_then(|value| {
            DateTime::parse_from_rfc3339(&value)
                .ok()
                .map(|value| value.with_timezone(&Utc))
        }),
        updated: 0,
        unchanged: 0,
        removed: 0,
    })
}

pub fn reindex(
    db: &Connection,
    manuscript: &crate::manuscript::Manuscript,
    gate: &AiGate,
) -> Result<AiIndexStatus> {
    ensure_permission(db, gate, AiCapability::Indexing)?;
    let scan = manuscript.scan();
    let mut documents = Vec::new();
    for book in scan.books {
        documents.push(book.id);
        for chapter in book.chapters {
            documents.push(chapter.id);
            for scene in chapter.scenes {
                documents.push(scene.id);
            }
        }
    }
    let entities = crate::wiki::list_entities(db, None)?;
    let mut sources: Vec<(String, String, String, String)> = Vec::new();
    for document_id in documents {
        if let Ok(document) = manuscript.read(&document_id) {
            sources.push((
                "manuscript".into(),
                document.id,
                document.content.clone(),
                crate::recovery::hash_content(&document.content),
            ));
        }
    }
    for entity in entities {
        let content = format!("{} ({})\n{}", entity.name, entity.type_name, entity.summary);
        sources.push((
            "entity".into(),
            entity.id,
            content.clone(),
            crate::recovery::hash_content(&content),
        ));
    }
    let existing: std::collections::HashMap<(String, String), (String, String)> = {
        let mut statement =
            db.prepare("SELECT id, source_type, source_id, content_hash FROM ai_index_sources")?;
        let rows = statement.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
            ))
        })?;
        let mut map = std::collections::HashMap::new();
        for row in rows {
            let (id, source_type, source_id, hash) = row?;
            map.insert((source_type, source_id), (id, hash));
        }
        map
    };
    let tx = db.unchecked_transaction()?;
    let mut updated = 0usize;
    let mut unchanged = 0usize;
    let mut seen = std::collections::HashSet::new();
    for (source_type, source_id, content, hash) in &sources {
        seen.insert((source_type.clone(), source_id.clone()));
        match existing.get(&(source_type.clone(), source_id.clone())) {
            Some((id, old_hash)) if old_hash == hash => {
                unchanged += 1;
                let _ = id;
            }
            Some((id, _)) => {
                tx.execute(
                    "UPDATE ai_index_sources SET content = ?1, content_hash = ?2, updated_at = ?3
                     WHERE id = ?4",
                    params![content, hash, Utc::now().to_rfc3339(), id],
                )?;
                updated += 1;
            }
            None => {
                tx.execute(
                    "INSERT INTO ai_index_sources(id, source_type, source_id, content, content_hash, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                    params![
                        uuid::Uuid::new_v4().to_string(),
                        source_type,
                        source_id,
                        content,
                        hash,
                        Utc::now().to_rfc3339()
                    ],
                )?;
                updated += 1;
            }
        }
    }
    let mut removed = 0usize;
    for ((source_type, source_id), (id, _)) in existing {
        if !seen.contains(&(source_type, source_id)) {
            tx.execute("DELETE FROM ai_index_sources WHERE id = ?1", params![id])?;
            removed += 1;
        }
    }
    tx.commit()?;
    let mut status = index_status(db, gate)?;
    status.updated = updated;
    status.unchanged = unchanged;
    status.removed = removed;
    Ok(status)
}

pub fn context_profiles(db: &Connection, gate: &AiGate) -> Result<Vec<AiContextProfileView>> {
    ensure_permission(db, gate, AiCapability::BackgroundAnalysis)?;
    let mut statement = db.prepare(
        "SELECT id, name, instructions, created_at, updated_at
         FROM ai_context_profiles ORDER BY name",
    )?;
    let rows = statement.query_map([], |row| {
        let created_at: String = row.get(3)?;
        let updated_at: String = row.get(4)?;
        Ok(AiContextProfileView {
            id: row.get(0)?,
            name: row.get(1)?,
            instructions: row.get(2)?,
            created_at: DateTime::parse_from_rfc3339(&created_at)
                .map(|value| value.with_timezone(&Utc))
                .unwrap_or_else(|_| Utc::now()),
            updated_at: DateTime::parse_from_rfc3339(&updated_at)
                .map(|value| value.with_timezone(&Utc))
                .unwrap_or_else(|_| Utc::now()),
        })
    })?;
    let mut profiles = Vec::new();
    for row in rows {
        profiles.push(row?);
    }
    Ok(profiles)
}

pub fn save_context_profile(
    db: &Connection,
    gate: &AiGate,
    id: Option<&str>,
    name: &str,
    instructions: &str,
) -> Result<AiContextProfileView> {
    ensure_permission(db, gate, AiCapability::BackgroundAnalysis)?;
    let name = name.trim();
    if name.is_empty() {
        return Err(IstoryaError::invalid_input(
            "context profile name cannot be empty",
        ));
    }
    if instructions.chars().count() > 20_000 {
        return Err(IstoryaError::invalid_input(
            "context instructions are too long",
        ));
    }
    let now = Utc::now().to_rfc3339();
    let profile_id = id
        .map(str::to_string)
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    if id.is_some() {
        let changed = db.execute(
            "UPDATE ai_context_profiles SET name = ?1, instructions = ?2, updated_at = ?3 WHERE id = ?4",
            params![name, instructions.trim(), now, profile_id],
        )?;
        if changed == 0 {
            return Err(IstoryaError::not_found("context profile not found"));
        }
    } else {
        db.execute(
            "INSERT INTO ai_context_profiles(id, name, instructions, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?4)",
            params![profile_id, name, instructions.trim(), now],
        )?;
    }
    let created_at: String = db.query_row(
        "SELECT created_at FROM ai_context_profiles WHERE id = ?1",
        params![profile_id],
        |row| row.get(0),
    )?;
    Ok(AiContextProfileView {
        id: profile_id,
        name: name.to_string(),
        instructions: instructions.trim().to_string(),
        created_at: DateTime::parse_from_rfc3339(&created_at)
            .map(|value| value.with_timezone(&Utc))
            .unwrap_or_else(|_| Utc::now()),
        updated_at: DateTime::parse_from_rfc3339(&now)
            .map(|value| value.with_timezone(&Utc))
            .unwrap_or_else(|_| Utc::now()),
    })
}

fn job_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<AiJobView> {
    let created_at: String = row.get("created_at")?;
    Ok(AiJobView {
        id: row.get("id")?,
        task: row.get("task")?,
        prompt: row.get("prompt")?,
        profile_id: row.get("profile_id")?,
        context_profile_id: row.get("context_profile_id")?,
        status: row.get("status")?,
        finding_id: row.get("finding_id")?,
        error: row.get("error")?,
        created_at: DateTime::parse_from_rfc3339(&created_at)
            .map(|value| value.with_timezone(&Utc))
            .unwrap_or_else(|_| Utc::now()),
    })
}

pub fn enqueue_job(
    db: &Connection,
    gate: &AiGate,
    task: &str,
    prompt: &str,
    profile_id: &str,
    context_profile_id: Option<&str>,
) -> Result<AiJobView> {
    ensure_permission(db, gate, AiCapability::BackgroundAnalysis)?;
    if !matches!(task, "continuity" | "writing_analysis") {
        return Err(IstoryaError::invalid_input(
            "only continuity and language jobs are supported",
        ));
    }
    if prompt.trim().is_empty() {
        return Err(IstoryaError::invalid_input("job prompt cannot be empty"));
    }
    crate::reader::get_profile(db, profile_id)?;
    let id = uuid::Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    db.execute(
        "INSERT INTO ai_jobs(id, task, prompt, profile_id, context_profile_id, status, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 'queued', ?6)",
        params![id, task, prompt.trim(), profile_id, context_profile_id, now],
    )?;
    Ok(AiJobView {
        id,
        task: task.to_string(),
        prompt: prompt.trim().to_string(),
        profile_id: profile_id.to_string(),
        context_profile_id: context_profile_id.map(str::to_string),
        status: "queued".into(),
        finding_id: None,
        error: String::new(),
        created_at: DateTime::parse_from_rfc3339(&now)
            .map(|value| value.with_timezone(&Utc))
            .unwrap_or_else(|_| Utc::now()),
    })
}

pub fn list_jobs(db: &Connection, gate: &AiGate, limit: usize) -> Result<Vec<AiJobView>> {
    ensure_permission(db, gate, AiCapability::BackgroundAnalysis)?;
    let mut statement = db.prepare(
        "SELECT id, task, prompt, profile_id, context_profile_id, status, finding_id, error, created_at
         FROM ai_jobs ORDER BY created_at DESC LIMIT ?1",
    )?;
    let rows = statement.query_map(params![limit.clamp(1, 200) as i64], job_from_row)?;
    let mut jobs = Vec::new();
    for row in rows {
        jobs.push(row?);
    }
    Ok(jobs)
}

pub fn cancel_job(db: &Connection, gate: &AiGate, job_id: &str) -> Result<()> {
    ensure_permission(db, gate, AiCapability::BackgroundAnalysis)?;
    let changed = db.execute(
        "UPDATE ai_jobs SET status = 'cancelled', finished_at = ?1, error = 'cancelled'
         WHERE id = ?2 AND status IN ('queued','running')",
        params![Utc::now().to_rfc3339(), job_id],
    )?;
    if changed == 0 {
        return Err(IstoryaError::not_found("queued job not found"));
    }
    Ok(())
}

pub fn retry_job(db: &Connection, gate: &AiGate, job_id: &str) -> Result<()> {
    ensure_permission(db, gate, AiCapability::BackgroundAnalysis)?;
    let changed = db.execute(
        "UPDATE ai_jobs SET status = 'queued', error = '', started_at = NULL, finished_at = NULL
         WHERE id = ?1 AND status IN ('failed','cancelled')",
        params![job_id],
    )?;
    if changed == 0 {
        return Err(IstoryaError::not_found("retryable job not found"));
    }
    Ok(())
}

pub fn process_jobs(
    db: &Connection,
    manuscript: &crate::manuscript::Manuscript,
    gate: &AiGate,
    limit: usize,
) -> Result<Vec<AiJobView>> {
    ensure_permission(db, gate, AiCapability::BackgroundAnalysis)?;
    let jobs: Vec<AiJobView> = {
        let mut statement = db.prepare(
            "SELECT id, task, prompt, profile_id, context_profile_id, status, finding_id, error, created_at
             FROM ai_jobs WHERE status = 'queued' ORDER BY created_at LIMIT ?1",
        )?;
        let rows = statement.query_map(params![limit.clamp(1, 20) as i64], job_from_row)?;
        let mut jobs = Vec::new();
        for row in rows {
            jobs.push(row?);
        }
        jobs
    };
    let mut processed = Vec::new();
    for job in jobs {
        db.execute(
            "UPDATE ai_jobs SET status = 'running', started_at = ?1 WHERE id = ?2",
            params![Utc::now().to_rfc3339(), job.id],
        )?;
        let result = if job.task == "continuity" {
            run_check(db, manuscript, gate, &job.profile_id, &job.prompt)
        } else {
            run_language_check(db, manuscript, gate, &job.profile_id, &job.prompt)
        };
        let cancelled: bool = db.query_row(
            "SELECT status = 'cancelled' FROM ai_jobs WHERE id = ?1",
            params![job.id],
            |row| row.get(0),
        )?;
        if !cancelled {
            match result {
                Ok(finding) => {
                    db.execute(
                        "UPDATE ai_jobs SET status = 'completed', finding_id = ?1,
                           finished_at = ?2, error = '' WHERE id = ?3",
                        params![finding.id, Utc::now().to_rfc3339(), job.id],
                    )?;
                }
                Err(error) => {
                    db.execute(
                        "UPDATE ai_jobs SET status = 'failed', error = ?1,
                           finished_at = ?2 WHERE id = ?3",
                        params![error.message, Utc::now().to_rfc3339(), job.id],
                    )?;
                }
            }
        }
        let refreshed = db.query_row(
            "SELECT id, task, prompt, profile_id, context_profile_id, status, finding_id, error, created_at
             FROM ai_jobs WHERE id = ?1",
            params![job.id],
            job_from_row,
        )?;
        processed.push(refreshed);
    }
    Ok(processed)
}
