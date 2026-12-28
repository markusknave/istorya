use istorya_core::ai::{AiConsent, AiGate};
use istorya_core::ai_manager::{
    self, NewAiFindingInput, add_runtime, assignments, context_profiles, create_finding,
    detect_runtimes, enqueue_job, index_status, list_findings, list_jobs, list_runtimes,
    permissions, refresh_runtime, register_model, save_context_profile, schedule, set_assignment,
    set_finding_status, set_permission, set_schedule,
};
use istorya_core::project::Project;
use istorya_core::wiki::NewEntityInput;
use tempfile::tempdir;

fn create_project(dir: &std::path::Path) -> Project {
    Project::create(&dir.join("Salt Road"), "The Salt Road", "A. Writer").unwrap()
}

#[test]
fn every_ai_manager_entry_point_is_refused_when_disabled() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let gate = AiGate::new(AiConsent::Disabled);
    let db = project.db().connection();
    assert!(detect_runtimes(&gate).is_err());
    assert!(list_runtimes(db, &gate).is_err());
    assert!(add_runtime(db, &gate, "ollama", "http://127.0.0.1:11434", "Ollama").is_err());
    assert!(assignments(db, &gate).is_err());
    assert!(list_findings(db, &gate).is_err());
    assert!(schedule(db, &gate).is_err());
    let profile = project.reader_profiles().unwrap()[0].clone();
    assert!(project.ai_context(&gate, &profile.id, "", 10).is_err());
    assert!(
        project
            .ai_run_assistant(&gate, &profile.id, "writing_analysis", "check", 10, None)
            .is_err()
    );
    assert!(
        project
            .ai_run_check(&gate, &profile.id, "check continuity")
            .is_err()
    );
    assert_eq!(gate.runtime_initialisations(), 0);
}

#[test]
fn runtime_models_assignments_findings_and_schedule_persist() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let gate = AiGate::new(AiConsent::Enabled);
    let db = project.db().connection();
    let runtime = add_runtime(db, &gate, "ollama", "http://127.0.0.1:11434", "Ollama").unwrap();
    let model = register_model(
        db,
        &gate,
        &runtime.id,
        "local-writer",
        "Local writer",
        Some(8192),
    )
    .unwrap();
    set_assignment(db, &gate, "writing_analysis", Some(&model.id)).unwrap();
    assert_eq!(
        assignments(db, &gate).unwrap()[1].model_id.as_deref(),
        Some(model.id.as_str())
    );
    let finding = create_finding(
        db,
        &gate,
        &NewAiFindingInput {
            assistant: "continuity".into(),
            severity: "warning".into(),
            confidence: 0.8,
            title: "Timeline conflict".into(),
            detail: "A chapter date is out of order.".into(),
            source: "chapter:one".into(),
        },
    )
    .unwrap();
    assert_eq!(list_findings(db, &gate).unwrap().len(), 1);
    set_finding_status(db, &gate, &finding.id, "accepted").unwrap();
    assert_eq!(list_findings(db, &gate).unwrap()[0].status, "accepted");
    set_schedule(db, &gate, "after_save", 0).unwrap();
    assert_eq!(schedule(db, &gate).unwrap().mode, "after_save");
    assert_eq!(list_runtimes(db, &gate).unwrap().len(), 1);
    let external = add_runtime(db, &gate, "ollama", "http://example.com:11434", "remote");
    assert!(external.is_err());
    let injected = add_runtime(
        db,
        &gate,
        "ollama",
        "http://127.0.0.1:11434\r\nX-Injected: yes",
        "injected",
    );
    assert!(injected.is_err());
    let assistants = ai_manager::assistants();
    assert!(assistants.get("assistants").is_some());
}

#[test]
fn refreshes_models_from_a_loopback_ollama_response() {
    use std::io::{Read, Write};
    use std::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = listener.local_addr().unwrap();
    let handle = std::thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        let mut request = Vec::new();
        let mut buffer = [0_u8; 512];
        loop {
            let read = stream.read(&mut buffer).unwrap();
            if read == 0 {
                break;
            }
            request.extend_from_slice(&buffer[..read]);
            if request.windows(4).any(|window| window == b"\r\n\r\n") {
                break;
            }
        }
        let body = r#"{"models":[{"name":"fake-writer"}]}"#;
        write!(
            stream,
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            body.len(),
            body
        )
        .unwrap();
    });
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let gate = AiGate::new(AiConsent::Enabled);
    let db = project.db().connection();
    let runtime = add_runtime(
        db,
        &gate,
        "ollama",
        &format!("http://{address}"),
        "Test Ollama",
    )
    .unwrap();
    let models = refresh_runtime(db, &gate, &runtime.id).unwrap();
    assert_eq!(models.len(), 1);
    assert_eq!(models[0].name, "fake-writer");
    handle.join().unwrap();
}

#[test]
fn assistant_uses_reader_safe_context_and_never_edits_the_manuscript() {
    use std::io::{Read, Write};
    use std::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = listener.local_addr().unwrap();
    let handle = std::thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        let mut request = Vec::new();
        let mut buffer = [0_u8; 1024];
        loop {
            let read = stream.read(&mut buffer).unwrap();
            if read == 0 {
                break;
            }
            request.extend_from_slice(&buffer[..read]);
            if request.windows(4).any(|window| window == b"\r\n\r\n") {
                break;
            }
        }
        let header_end = request
            .windows(4)
            .position(|window| window == b"\r\n\r\n")
            .unwrap()
            + 4;
        let headers = String::from_utf8_lossy(&request[..header_end]);
        let length = headers
            .lines()
            .find_map(|line| {
                line.strip_prefix("Content-Length: ")
                    .and_then(|value| value.trim().parse::<usize>().ok())
            })
            .unwrap_or(0);
        while request.len() < header_end + length {
            let read = stream.read(&mut buffer).unwrap();
            if read == 0 {
                break;
            }
            request.extend_from_slice(&buffer[..read]);
        }
        let body = r#"{"response":"The tide scene is consistent."}"#;
        write!(
            stream,
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            body.len(),
            body
        )
        .unwrap();
    });

    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let gate = AiGate::new(AiConsent::Enabled);
    let profile = project.reader_profiles().unwrap()[0].clone();
    let chapter = project.snapshot().books[0].chapters[0].id.clone();
    project
        .save_document(&chapter, "The tide crossed the salt road at dusk.", false)
        .unwrap();
    project.reveal_for_reader(&profile.id, &chapter).unwrap();
    let type_id = project
        .entity_types()
        .unwrap()
        .into_iter()
        .find(|entity_type| entity_type.name == "Character")
        .unwrap()
        .id;
    project
        .create_entity(&NewEntityInput {
            type_id,
            name: "Hidden Heir".into(),
            summary: Some("A secret that must not reach the reader context.".into()),
            aliases: None,
            visibility: Some("author_only".into()),
            fields: None,
        })
        .unwrap();
    let db = project.db().connection();
    let runtime = add_runtime(
        db,
        &gate,
        "ollama",
        &format!("http://{address}"),
        "Test Ollama",
    )
    .unwrap();
    let model = register_model(db, &gate, &runtime.id, "fake-writer", "Fake writer", None).unwrap();
    set_assignment(db, &gate, "writing_analysis", Some(&model.id)).unwrap();
    let before = project.read_document(&chapter).unwrap().content;
    let result = project
        .ai_run_assistant(&gate, &profile.id, "writing_analysis", "tide", 20, None)
        .unwrap();
    assert!(result.text.contains("consistent"));
    assert!(
        result
            .context_sources
            .iter()
            .any(|source| source == &format!("chapter:{chapter}"))
    );
    let context = project.ai_context(&gate, &profile.id, "tide", 20).unwrap();
    assert!(context.context.contains("tide crossed"));
    assert!(!context.context.contains("Hidden Heir"));
    assert_eq!(project.read_document(&chapter).unwrap().content, before);
    handle.join().unwrap();
}

#[test]
fn ai_index_and_context_profiles_are_project_scoped() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let gate = AiGate::new(AiConsent::Enabled);
    let db = project.db().connection();
    let status = project.ai_reindex(&gate).unwrap();
    assert!(status.sources >= 2);
    assert!(status.updated >= 2);
    let second = project.ai_reindex(&gate).unwrap();
    assert_eq!(second.updated, 0);
    assert!(second.unchanged >= 2);
    assert_eq!(second.removed, 0);
    let chapter = project.snapshot().books[0].chapters[0].id.clone();
    project
        .save_document(&chapter, "The tide crossed the ford.", false)
        .unwrap();
    let third = project.ai_reindex(&gate).unwrap();
    assert!(third.updated >= 1);
    assert!(index_status(db, &gate).unwrap().sources >= 2);
    let profile = save_context_profile(
        db,
        &gate,
        None,
        "Project voice",
        "Keep prose restrained and concrete.",
    )
    .unwrap();
    assert_eq!(context_profiles(db, &gate).unwrap().len(), 1);
    let updated = save_context_profile(
        db,
        &gate,
        Some(&profile.id),
        "Project voice",
        "Prefer short sentences.",
    )
    .unwrap();
    assert!(updated.instructions.contains("short"));
    let disabled = AiGate::new(AiConsent::Disabled);
    assert!(project.ai_reindex(&disabled).is_err());
    assert!(index_status(db, &disabled).is_err());
    assert!(context_profiles(db, &disabled).is_err());
}

#[test]
fn background_job_runs_and_records_a_finding() {
    use std::io::{Read, Write};
    use std::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = listener.local_addr().unwrap();
    let handle = std::thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        let mut request = Vec::new();
        let mut buffer = [0_u8; 1024];
        loop {
            let read = stream.read(&mut buffer).unwrap();
            if read == 0 {
                break;
            }
            request.extend_from_slice(&buffer[..read]);
            if request.windows(4).any(|window| window == b"\r\n\r\n") {
                break;
            }
        }
        let header_end = request
            .windows(4)
            .position(|window| window == b"\r\n\r\n")
            .unwrap()
            + 4;
        let headers = String::from_utf8_lossy(&request[..header_end]);
        let length = headers
            .lines()
            .find_map(|line| {
                line.strip_prefix("Content-Length: ")
                    .and_then(|value| value.trim().parse::<usize>().ok())
            })
            .unwrap_or(0);
        while request.len() < header_end + length {
            let read = stream.read(&mut buffer).unwrap();
            if read == 0 {
                break;
            }
            request.extend_from_slice(&buffer[..read]);
        }
        let body = r#"{"response":"No continuity problem found."}"#;
        write!(
            stream,
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            body.len(),
            body
        )
        .unwrap();
    });

    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let gate = AiGate::new(AiConsent::Enabled);
    let profile = project.reader_profiles().unwrap()[0].clone();
    let chapter = project.snapshot().books[0].chapters[0].id.clone();
    project.reveal_for_reader(&profile.id, &chapter).unwrap();
    project
        .save_document(&chapter, "The tide turned at noon.", false)
        .unwrap();
    let db = project.db().connection();
    let runtime = add_runtime(
        db,
        &gate,
        "ollama",
        &format!("http://{address}"),
        "Test Ollama",
    )
    .unwrap();
    let model = register_model(db, &gate, &runtime.id, "fake-writer", "Fake writer", None).unwrap();
    set_assignment(db, &gate, "continuity", Some(&model.id)).unwrap();
    let job = enqueue_job(db, &gate, "continuity", "tide", &profile.id, None).unwrap();
    assert_eq!(job.status, "queued");
    assert_eq!(list_jobs(db, &gate, 10).unwrap().len(), 1);
    let processed = project.ai_process_jobs(&gate, 5).unwrap();
    assert_eq!(processed.len(), 1);
    assert_eq!(processed[0].status, "completed");
    assert!(processed[0].finding_id.is_some());
    assert_eq!(list_findings(db, &gate).unwrap().len(), 1);
    handle.join().unwrap();
}

#[test]
fn granular_permissions_block_only_the_disabled_capability() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let gate = AiGate::new(AiConsent::Enabled);
    let db = project.db().connection();
    set_permission(db, &gate, "indexing", false).unwrap();
    let denied = project.ai_reindex(&gate).unwrap_err();
    assert_eq!(denied.code, istorya_core::error::codes::AI_DISABLED);
    let states = permissions(db, &gate).unwrap();
    assert!(
        states
            .iter()
            .any(|state| state.capability == "indexing" && !state.allowed)
    );
    assert!(
        states
            .iter()
            .any(|state| state.capability == "model_runtime" && state.allowed)
    );
    set_permission(db, &gate, "indexing", true).unwrap();
    assert!(project.ai_reindex(&gate).is_ok());
}
