//! Project one explicitly selected Codex JSONL session into the existing
//! review bundle. A user request is a candidate decision, not proof of
//! approval; same-turn associations are inferred, never causal evidence.
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    fs::File,
    io::Read,
    path::Path,
};

use crate::{cli_error, invalid_input, sha256_hex, CliError};

const LIMIT: u64 = 16 * 1024 * 1024;
const RECORD_LIMIT: usize = 4000;

fn string<'a>(v: &'a Value, k: &str) -> &'a str {
    v.get(k).and_then(Value::as_str).unwrap_or("")
}

fn event_user_text(payload: &Value) -> Option<&str> {
    let text = string(payload, "message");
    let has_attachment = ["images", "file_ids", "local_images", "audio", "audio_references"]
        .iter()
        .any(|&field| payload[field].as_array().is_some_and(|items| !items.is_empty()));
    (!text.trim().is_empty() || has_attachment).then_some(text)
}

fn response_user_text(payload: &Value) -> Option<String> {
    if string(payload, "type") != "message" || string(payload, "role") != "user" {
        return None;
    }
    let parts = payload["content"].as_array()?;
    let text = parts.iter()
        .filter(|part| string(part, "type") == "input_text")
        .map(|part| string(part, "text"))
        .collect::<Vec<_>>()
        .join(" ");
    // Codex also uses user-role response items for developer-supplied context.
    let starts_with_context = [
        "<environment_context>", "<user_instructions>", "<permissions instructions>",
        "<collaboration_mode>", "<skills_instructions>", "<developer_instructions>",
        "<system-reminder>", "# AGENTS.md instructions",
    ].iter().any(|prefix| text.trim_start().starts_with(prefix));
    let has_attachment = parts.iter()
        .any(|part| matches!(string(part, "type"), "input_image" | "input_audio"));
    (!starts_with_context && (!text.trim().is_empty() || has_attachment)).then_some(text)
}

// User-message excerpts are explicitly opt-in, bounded and conservative.
// Suppress whole messages containing common secret/path indications rather
// than risk retaining the surrounding content. Free text is still sensitive.
fn excerpt(text: &str) -> Option<String> {
    let lower = text.to_lowercase();
    if [
        "/",
        "\\",
        "-----begin",
        "token",
        "secret",
        "password",
        "authorization",
        "credential",
        "api_key",
        "apikey",
        "sk-",
        "ghp_",
        "github_pat_",
        "akia",
        "bearer ",
        "xox",
        "@",
        "key=",
        "passwd",
        "cookie",
    ]
    .iter()
    .any(|s| lower.contains(s))
    {
        return None;
    }
    let cleaned: String = text
        .chars()
        .filter(|c| !c.is_control() && !matches!(c, '\u{2028}' | '\u{2029}'))
        .take(160)
        .collect();
    (!cleaned.trim().is_empty()).then_some(cleaned)
}

struct Board {
    prefix: String,
    nodes: Vec<Value>,
    edges: Vec<Value>,
    session: String,
    requests: Vec<String>,
    turn: usize,
    active: bool,
    saw_terminal: bool,
    incomplete: bool,
    malformed: usize,
    unknown: usize,
    seen: HashSet<String>,
    pending: HashSet<String>,
    unmatched_requests: HashMap<(String, bool), usize>,
}
impl Board {
    fn node(&mut self, kind: &str, label: &str, line: usize, description: &str) -> String {
        let id = format!("{}:{}", self.prefix, self.nodes.len());
        self.nodes.push(json!({"id":id,"kind":kind,"label": label,
            "description":description,"content":description,"source": if line==0 {"Selected JSONL file".to_owned()} else {format!("JSONL line {line}")}}));
        id
    }
    fn edge(&mut self, from: &str, to: &str, kind: &str, inferred: bool) {
        self.edges
            .push(json!({"from":from,"to":to,"type":kind,"inferred":inferred}));
    }
    fn begin(&mut self) {
        if self.active {
            self.incomplete = true;
        }
        self.turn += 1;
        self.active = true;
        self.saw_terminal = false;
        self.requests.clear();
        self.seen.clear();
        self.pending.clear();
        self.unmatched_requests.clear();
    }
    fn finish(&mut self, line: usize, failed: bool) {
        if !self.active || !self.pending.is_empty() {
            self.incomplete = true;
        }
        self.pending.clear();
        self.action(
            "Turn",
            line,
            Some(if failed { "failed" } else { "completed" }),
        );
        self.active = false;
        self.saw_terminal = true;
        self.requests.clear();
        self.unmatched_requests.clear();
    }
    fn request(&mut self, text: &str, line: usize, excerpts: bool, event_request: bool) {
        // Pair mirrored records one-for-one within the turn, keeping the
        // earlier source line so subsequent actions can still be associated.
        let normalized = text.split_whitespace().collect::<Vec<_>>().join(" ");
        if let Some(count) = self.unmatched_requests.get_mut(&(normalized.clone(), !event_request)) {
            if *count > 0 {
                *count -= 1;
                return;
            }
        }
        *self.unmatched_requests.entry((normalized, event_request)).or_default() += 1;
        let label = if excerpts {
            excerpt(text).map(|s| format!("User request candidate: {s}"))
        } else {
            None
        }
        .unwrap_or_else(|| format!("User request candidate · line {line}"));
        let detail = format!("{label}. User-visible request; candidate decision, not an approval. Links are suggestions only. Requests outside explicit turns remain unlinked.");
        let id = self.node("decision", &label, line, &detail);
        if self.active {
            self.requests.push(id);
        }
    }
    fn action(&mut self, kind: &str, line: usize, outcome: Option<&str>) {
        let label = format!(
            "{kind} · {} · line {line}",
            if self.active {
                format!("turn {}", self.turn)
            } else {
                "unscoped".to_owned()
            }
        );
        let action = self.node(
            "action",
            &label,
            line,
            "Transcript record only, not evidence of causal impact or test correctness.",
        );
        self.edge(&action, &self.session.clone(), "recordedIn", false);
        if self.active {
            if let Some(decision) = self.requests.last().cloned() {
                self.edge(&decision, &action, "documentedBy", true);
            }
        }
        if let Some(outcome) = outcome {
            let receipt = self.node(
                "evidence",
                &format!("Recorded outcome: {outcome}"),
                line,
                &format!("Recorded outcome: {outcome}. This is a transcript result, not independent verification or a causal conclusion."),
            );
            self.edge(&action, &receipt, "supportedBy", false);
        }
    }
    fn item_action(&mut self, kind: &str, line: usize, item: &Value) {
        let result = outcome(item);
        if kind == "File change" {
            let count = item
                .get("changes")
                .map(|changes| {
                    if let Some(list) = changes.as_array() {
                        list.len()
                    } else if let Some(map) = changes.as_object() {
                        map.len()
                    } else {
                        0
                    }
                })
                .unwrap_or(0);
            let summary = format!("File change ({count} listed artifact entries)");
            self.action(&summary, line, result);
        } else {
            self.action(kind, line, result);
        }
    }
    fn unique(&mut self, id: &str) -> bool {
        id.is_empty() || self.seen.insert(id.to_owned())
    }
}
fn outcome(item: &Value) -> Option<&'static str> {
    let status = string(item, "status");
    let exit = item.get("exit_code").and_then(Value::as_i64);
    if status == "failed"
        || exit.is_some_and(|c| c != 0)
        || item.get("is_error").and_then(Value::as_bool) == Some(true)
        || item.get("success").and_then(Value::as_bool) == Some(false)
    {
        Some("failed")
    } else if status == "completed"
        || exit == Some(0)
        || item.get("success").and_then(Value::as_bool) == Some(true)
    {
        Some("completed (not a verified check)")
    } else {
        None
    }
}
fn action_kind(kind: &str) -> Option<&'static str> {
    match kind {
        "command_execution" | "exec_command_end" => Some("Command"),
        "file_change" | "apply_patch" | "patch_apply_end" => Some("File change"),
        "mcp_tool_call" | "mcp_tool_call_end" => Some("MCP call"),
        "web_search" => Some("Web search"),
        "collab_tool_call" => Some("Collaboration call"),
        _ => None,
    }
}
fn project(input: &str, excerpts: bool) -> Result<Value, CliError> {
    let prefix = format!("codex:{}", sha256_hex(input.as_bytes()));
    let mut b = Board {
        prefix: prefix.clone(),
        nodes: vec![],
        edges: vec![],
        session: String::new(),
        requests: vec![],
        turn: 0,
        active: false,
        saw_terminal: false,
        incomplete: false,
        malformed: 0,
        unknown: 0,
        seen: HashSet::new(),
        pending: HashSet::new(),
        unmatched_requests: HashMap::new(),
    };
    b.session = b.node(
        "session",
        "Selected Codex session",
        0,
        "Local one-shot projection; no raw transcript copied.",
    );
    let mut records = 0;
    for (i, raw) in input.lines().enumerate() {
        if raw.trim().is_empty() {
            continue;
        }
        records += 1;
        if records > RECORD_LIMIT {
            return Err(cli_error(
                "input_too_large",
                "Session exceeds 4000 events; select a smaller exported session.",
            ));
        }
        let line = i + 1;
        let Ok(v) = serde_json::from_str::<Value>(raw) else {
            b.malformed += 1;
            continue;
        };
        if !v.is_object() {
            b.malformed += 1;
            continue;
        }
        match string(&v, "type") {
            "thread.started" | "session_meta" | "turn_context" => {}
            "turn.started" => b.begin(),
            "turn.completed" => b.finish(line, false),
            "turn.failed" => b.finish(line, true),
            "error" => {
                b.incomplete = true;
                b.action("Stream error", line, Some("failed"));
            }
            "item.started" | "item.updated" => {
                let item = &v["item"];
                let id = string(item, "id");
                if action_kind(string(item, "type")).is_some() {
                    if id.is_empty() {
                        b.incomplete = true;
                    } else if !b.seen.contains(id) {
                        b.pending.insert(id.to_owned());
                    }
                }
            }
            "item.completed" => {
                let item = &v["item"];
                b.pending.remove(string(item, "id"));
                if let Some(kind) = action_kind(string(item, "type")) {
                    if b.unique(string(item, "id")) {
                        b.item_action(kind, line, item)
                    }
                } else if !matches!(
                    string(item, "type"),
                    "agent_message" | "reasoning" | "todo_list"
                ) {
                    b.unknown += 1;
                }
            }
            "event_msg" => {
                let p = &v["payload"];
                match string(p, "type") {
                    "task_started" | "turn_started" => b.begin(),
                    "task_complete" | "turn_complete" | "turn_completed" => b.finish(line, false),
                    "turn_aborted" | "task_failed" => b.finish(line, true),
                    "user_message" => {
                        if let Some(text) = event_user_text(p) {
                            b.request(text, line, excerpts, true);
                        }
                    }
                    kind if action_kind(kind).is_some() => {
                        if b.unique(string(p, "call_id")) {
                            b.item_action(action_kind(kind).unwrap(), line, p);
                        }
                    }
                    "agent_message"
                    | "agent_reasoning"
                    | "agent_reasoning_raw_content"
                    | "token_count"
                    | "exec_command_begin"
                    | "patch_apply_begin" => {}
                    _ => b.unknown += 1,
                }
            }
            "response_item" => {
                if let Some(text) = response_user_text(&v["payload"]) {
                    b.request(&text, line, excerpts, false);
                }
            }
            _ => b.unknown += 1,
        }
    }
    let partial =
        b.incomplete || b.active || !b.saw_terminal || b.malformed > 0 || !b.pending.is_empty();
    let decision_count = b.nodes.iter().filter(|n| n["kind"] == "decision").count();
    let summary = format!(
        "Transcript {} · {} malformed · {} unknown",
        if partial {
            "partial/uncertain"
        } else {
            "terminal event seen"
        },
        b.malformed,
        b.unknown
    );
    b.nodes[0]["label"] = json!(summary);
    let session_note = if decision_count == 0 {
        "No user request recorded in this selected transcript. Actions are not linked to any fabricated decision."
    } else {
        "Recorded requests are candidates, not approvals; inferred links connect the latest preceding request inside each explicit turn only."
    };
    b.nodes[0]["content"] = json!(session_note);
    b.nodes[0]["description"] = json!(session_note);
    let bundle = json!({"schemaVersion":"1.0.0","versions":[{"id":prefix,"label":"Codex session decision review","nodes":b.nodes,"edges":b.edges}]});
    crate::validate_bundle(&serde_json::to_vec(&bundle)?).map_err(crate::invalid_bundle)?;
    Ok(bundle)
}

pub(super) fn run(path: &Path, excerpts: bool) -> Result<Value, CliError> {
    let meta = std::fs::metadata(path)
        .map_err(|_| cli_error("input_unreadable", "Selected session cannot be read"))?;
    if !meta.is_file() {
        return Err(invalid_input("Select one regular JSONL file"));
    }
    if meta.len() > LIMIT {
        return Err(cli_error(
            "input_too_large",
            "Selected session exceeds 16 MiB",
        ));
    }
    let mut input = String::new();
    File::open(path)
        .map_err(|_| cli_error("input_unreadable", "Selected session cannot be read"))?
        .take(LIMIT + 1)
        .read_to_string(&mut input)
        .map_err(|_| invalid_input("Selected session is not readable UTF-8"))?;
    if input.len() as u64 > LIMIT {
        return Err(cli_error(
            "input_too_large",
            "Selected session exceeds 16 MiB",
        ));
    }
    project(&input, excerpts)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn attachment_only_requests_are_paired_privately_and_link_later_actions() {
        let input = r#"{"type":"event_msg","payload":{"type":"task_started"}}
{"type":"event_msg","payload":{"type":"user_message","message":"Earlier request"}}
{"type":"event_msg","payload":{"type":"user_message","message":"","images":["data:image/png;base64,PRIVATE-IMAGE"]}}
{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_image","image_url":"data:image/png;base64,PRIVATE-IMAGE"}]}}
{"type":"event_msg","payload":{"type":"exec_command_end","call_id":"a","exit_code":0}}
{"type":"event_msg","payload":{"type":"task_complete"}}
{"type":"event_msg","payload":{"type":"task_started"}}
{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_image","file_id":"PRIVATE-FILE-ID"}]}}
{"type":"event_msg","payload":{"type":"user_message","message":" ","images":[]}}
{"type":"event_msg","payload":{"type":"exec_command_end","call_id":"b","exit_code":0}}
{"type":"event_msg","payload":{"type":"task_complete"}}"#;
        let bundle = project(input, true).unwrap();
        let version = &bundle["versions"][0];
        let nodes = version["nodes"].as_array().unwrap();
        let requests: Vec<_> = nodes.iter().filter(|n| n["kind"] == "decision").collect();
        assert_eq!(requests.len(), 3);
        for (request, line) in [(&requests[1], 5), (&requests[2], 10)] {
            let action = nodes.iter().find(|n| {
                n["kind"] == "action" && n["source"] == format!("JSONL line {line}")
            }).unwrap();
            assert!(version["edges"].as_array().unwrap().iter().any(|edge| {
                edge["from"] == request["id"] && edge["to"] == action["id"]
                    && edge["type"] == "documentedBy" && edge["inferred"] == true
            }));
        }
        assert!(!bundle.to_string().contains("PRIVATE-"));
    }
    #[test]
    fn mixed_rollout_preserves_fallback_requests_and_pairs_mirrors_per_turn() {
        let input = r#"{"type":"event_msg","payload":{"type":"task_started"}}
{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"Same   request"}]}}
{"type":"event_msg","payload":{"type":"user_message","message":"Same request"}}
{"type":"event_msg","payload":{"type":"exec_command_end","call_id":"a","exit_code":0}}
{"type":"event_msg","payload":{"type":"task_complete"}}
{"type":"event_msg","payload":{"type":"task_started"}}
{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"<environment_context>VISIBLE-NOT-A-REQUEST</environment_context>"}]}}
{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"Same request"}]}}
{"type":"response_item","payload":{"type":"reasoning","text":"HIDDEN"}}
{"type":"event_msg","payload":{"type":"exec_command_end","call_id":"b","exit_code":0}}
{"type":"event_msg","payload":{"type":"task_complete"}}"#;
        let bundle = project(input, true).unwrap();
        let version = &bundle["versions"][0];
        let nodes = version["nodes"].as_array().unwrap();
        let decisions: Vec<_> = nodes.iter().filter(|n| n["kind"] == "decision").collect();
        assert_eq!(decisions.len(), 2);
        let action = nodes.iter().find(|n| n["label"].as_str().unwrap().ends_with("line 10")).unwrap();
        assert!(version["edges"].as_array().unwrap().iter().any(|e|
            e["from"] == decisions[1]["id"] && e["to"] == action["id"]
                && e["type"] == "documentedBy" && e["inferred"] == true));
        assert!(!bundle.to_string().contains("VISIBLE-NOT-A-REQUEST"));
        assert!(!bundle.to_string().contains("HIDDEN"));
        assert!(!project(input, false).unwrap().to_string().contains("Same request"));
    }
    #[test]
    fn rollout_has_candidate_and_scoped_evidence() {
        let input = r#"{"type":"event_msg","payload":{"type":"task_started"}}
{"type":"event_msg","payload":{"type":"user_message","message":"Change color"}}
{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"Change color"}]}}
{"type":"event_msg","payload":{"type":"exec_command_end","call_id":"a","exit_code":1}}
{"type":"event_msg","payload":{"type":"exec_command_end","call_id":"a","exit_code":1}}
{"type":"event_msg","payload":{"type":"task_complete"}}
{"type":"event_msg","payload":{"type":"task_started"}}
{"type":"event_msg","payload":{"type":"exec_command_end","call_id":"a","exit_code":0}}
"#;
        let b = project(input, false).unwrap();
        assert_eq!(b, project(input, false).unwrap());
        let nodes = b["versions"][0]["nodes"].as_array().unwrap();
        let edges = b["versions"][0]["edges"].as_array().unwrap();
        assert_eq!(nodes.iter().filter(|n| n["kind"] == "decision").count(), 1);
        assert_eq!(
            edges.iter().filter(|e| e["type"] == "documentedBy").count(),
            2
        );
        assert!(edges
            .iter()
            .filter(|e| e["type"] == "documentedBy")
            .all(|e| e["inferred"] == true));
        assert!(nodes
            .iter()
            .any(|n| n["label"] == "Recorded outcome: failed"));
        assert!(nodes[0]["label"].as_str().unwrap().contains("partial"));
        assert!(!b.to_string().contains("Change color"));
    }
    #[test]
    fn exec_has_no_fabricated_decision_and_no_raw_text() {
        let input = r#"{"type":"turn.started"}
{"type":"item.completed","item":{"type":"command_execution","id":"a","command":"SECRET","aggregated_output":"PRIVATE","exit_code":0}}
{"type":"item.completed","item":{"type":"reasoning","text":"HIDDEN"}}
bad
{"type":"turn.completed"}"#;
        let b = project(input, true).unwrap();
        assert!(!b.to_string().contains("SECRET"));
        assert!(!b.to_string().contains("PRIVATE"));
        assert!(!b.to_string().contains("HIDDEN"));
        assert!(!b["versions"][0]["nodes"]
            .as_array()
            .unwrap()
            .iter()
            .any(|n| n["kind"] == "decision"));
        assert!(b["versions"][0]["nodes"][0]["label"]
            .as_str()
            .unwrap()
            .contains("1 malformed"));
    }
    #[test]
    fn fixture_keeps_artifact_count_and_omits_private_fields() {
        let input = include_str!("../examples/adapters/codex-session-decisions.jsonl");
        let b = project(input, true).unwrap();
        let repr = b.to_string();
        assert!(repr.contains("Change the submit label"));
        assert!(repr.contains("1 listed artifact entries"));
        assert!(!repr.contains("SYNTHETIC-PRIVATE-OUTPUT"));
        assert!(!repr.contains("SYNTHETIC-PRIVATE-FILE"));
        let edges = b["versions"][0]["edges"].as_array().unwrap();
        assert_eq!(
            edges.iter().filter(|e| e["type"] == "documentedBy").count(),
            4
        );
        assert!(edges
            .iter()
            .filter(|e| e["type"] == "documentedBy")
            .all(|e| e["inferred"] == true));
    }

    #[test]
    fn many_requests_only_latest_preceding_is_associated() {
        let input = r#"{"type":"event_msg","payload":{"type":"task_started"}}
{"type":"event_msg","payload":{"type":"user_message","message":"First choice"}}
{"type":"event_msg","payload":{"type":"user_message","message":"Second choice"}}
{"type":"event_msg","payload":{"type":"exec_command_end","exit_code":0}}
"#;
        let b = project(input, true).unwrap();
        let nodes = b["versions"][0]["nodes"].as_array().unwrap();
        let edges = b["versions"][0]["edges"].as_array().unwrap();
        let second = nodes
            .iter()
            .find(|n| n["label"] == "User request candidate: Second choice")
            .unwrap();
        let associations: Vec<_> = edges
            .iter()
            .filter(|e| e["type"] == "documentedBy")
            .collect();
        assert_eq!(associations.len(), 1);
        assert_eq!(associations[0]["from"], second["id"]);
    }

    #[test]
    fn terminal_turn_does_not_certify_an_unfinished_action_or_stream_error() {
        let input = r#"{"type":"turn.started"}
{"type":"item.started","item":{"id":"orphan","type":"command_execution"}}
{"type":"turn.completed"}"#;
        let b = project(input, false).unwrap();
        let nodes = b["versions"][0]["nodes"].as_array().unwrap();
        assert!(nodes[0]["label"].as_str().unwrap().contains("partial"));
        assert!(!nodes.iter().any(|n| n["label"]
            .as_str()
            .is_some_and(|x| x.starts_with("Command"))));
        let b = project(
            r#"{"type":"turn.started"}
{"type":"turn.completed"}
{"type":"error"}"#,
            false,
        )
        .unwrap();
        assert!(b["versions"][0]["nodes"][0]["label"]
            .as_str()
            .unwrap()
            .contains("partial"));
    }

    #[test]
    fn excerpts_are_bounded_and_sensitive_messages_suppressed() {
        assert!(excerpt("token=abc").is_none());
        assert!(excerpt("open /home/user/file").is_none());
        assert_eq!(excerpt(&"x".repeat(200)).unwrap().len(), 160);
    }
}
