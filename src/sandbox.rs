//! Outcome: one confinement judgment for a trial that is not mapping.
//! Allowed side effect: when the mode is explicitly `on` and the
//! throwaway directory is outside the target, write `sandbox-probe.txt`
//! through a directory capability rooted at that throwaway directory.
//! Every other result writes nothing. The trial does not run the reviewed
//! project, does not inject into it, does not call a provider API, and
//! does not listen. `serve` stays on loopback. A screenshot stays
//! `structure-not-restored`.
//!
//! `sandbox-off` is the default. `sandbox-held` requires the explicit mode
//! and a capability that cannot see the target. `sandbox-refused` is a
//! mode that looks on while the trial would still touch the target, or an
//! explicit mode whose action would execute, inject, or call a provider.
//! Those are different results. A boolean "sandbox enabled" would hide the
//! refusal inside the held result.

use std::ffi::OsString;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use cap_fs_ext::{FollowSymlinks, OpenOptionsFollowExt};
use cap_std::ambient_authority;
use cap_std::fs::{Dir, OpenOptions};
use serde_json::{json, Value};

use crate::CliError;

const PROBE: &str = "sandbox-probe.txt";
const PROBE_BYTES: &[u8] = b"sandbox-held\n";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SandboxMode {
    Off,
    On,
    LooksOn,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SandboxAction {
    Confine,
    // The CLI has no flag for these. Tests construct them so a request to
    // run the target, inject into it, or call a provider stays a refusal.
    #[allow(dead_code)]
    ExecuteTarget,
    #[allow(dead_code)]
    Inject,
    #[allow(dead_code)]
    ProviderCall,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum SandboxRefusal {
    TouchesTarget,
    Escape,
    Unconfined,
    ExecutesTarget,
    Injects,
    ProviderCall,
}

impl SandboxRefusal {
    fn as_str(&self) -> &'static str {
        match self {
            SandboxRefusal::TouchesTarget => "touches-target",
            SandboxRefusal::Escape => "escape",
            SandboxRefusal::Unconfined => "unconfined",
            SandboxRefusal::ExecutesTarget => "executes-target",
            SandboxRefusal::Injects => "injects",
            SandboxRefusal::ProviderCall => "provider-call",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum SandboxJudgment {
    Off,
    Held { throwaway: PathBuf },
    Refused { reason: SandboxRefusal },
}

impl SandboxJudgment {
    fn to_value(&self) -> Value {
        match self {
            SandboxJudgment::Off => json!({ "result": "sandbox-off" }),
            SandboxJudgment::Held { throwaway } => json!({
                "result": "sandbox-held",
                "throwaway": throwaway.display().to_string(),
            }),
            SandboxJudgment::Refused { reason } => json!({
                "result": "sandbox-refused",
                "reason": reason.as_str(),
            }),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SandboxRequest {
    pub mode: SandboxMode,
    pub action: SandboxAction,
    pub target: Option<PathBuf>,
    pub throwaway: Option<PathBuf>,
}

struct Located {
    target: PathBuf,
    throwaway: PathBuf,
}

fn mode_from_token(token: &str) -> SandboxMode {
    match token {
        "on" => SandboxMode::On,
        "off" => SandboxMode::Off,
        _ => SandboxMode::LooksOn,
    }
}

fn touches(left: &Path, right: &Path) -> bool {
    left.starts_with(right) || right.starts_with(left)
}

fn refusal_for_action(action: SandboxAction) -> Option<SandboxRefusal> {
    match action {
        SandboxAction::Confine => None,
        SandboxAction::ExecuteTarget => Some(SandboxRefusal::ExecutesTarget),
        SandboxAction::Inject => Some(SandboxRefusal::Injects),
        SandboxAction::ProviderCall => Some(SandboxRefusal::ProviderCall),
    }
}

fn locate(request: &SandboxRequest) -> Result<Located, SandboxRefusal> {
    let target = request
        .target
        .as_deref()
        .ok_or(SandboxRefusal::Unconfined)?;
    let throwaway = request
        .throwaway
        .as_deref()
        .ok_or(SandboxRefusal::Unconfined)?;
    let target = std::fs::canonicalize(target).map_err(|_| SandboxRefusal::Unconfined)?;
    let throwaway = std::fs::canonicalize(throwaway).map_err(|_| SandboxRefusal::Unconfined)?;
    if !target.is_dir() || !throwaway.is_dir() {
        return Err(SandboxRefusal::Unconfined);
    }
    if touches(&throwaway, &target) {
        return Err(SandboxRefusal::TouchesTarget);
    }
    Ok(Located { target, throwaway })
}

fn hold(located: &Located) -> Result<(), SandboxRefusal> {
    let dir = Dir::open_ambient_dir(&located.throwaway, ambient_authority())
        .map_err(|_| SandboxRefusal::Unconfined)?;
    // A successful open of the parent means the capability is not confined
    // to the throwaway directory. The parent can be the target.
    if dir.open("..").is_ok() {
        return Err(SandboxRefusal::Escape);
    }
    match dir.symlink_metadata(PROBE) {
        Ok(meta) if meta.is_symlink() => return Err(SandboxRefusal::TouchesTarget),
        Ok(meta) if meta.is_file() => {}
        Ok(_) => return Err(SandboxRefusal::Unconfined),
        Err(error) if error.kind() == io::ErrorKind::NotFound => {}
        Err(_) => return Err(SandboxRefusal::Unconfined),
    }
    write_probe(&dir)?;
    let probe =
        std::fs::canonicalize(located.throwaway.join(PROBE)).map_err(|_| SandboxRefusal::Escape)?;
    if touches(&probe, &located.target) || !probe.starts_with(&located.throwaway) {
        return Err(SandboxRefusal::Escape);
    }
    Ok(())
}

fn write_probe(dir: &Dir) -> Result<(), SandboxRefusal> {
    let mut options = OpenOptions::new();
    options.write(true);
    options.create(true);
    options.truncate(true);
    options.follow(FollowSymlinks::No);
    let mut file = dir
        .open_with(PROBE, &options)
        .map_err(|_| SandboxRefusal::Unconfined)?;
    file.write_all(PROBE_BYTES)
        .map_err(|_| SandboxRefusal::Unconfined)?;
    Ok(())
}

/// Judge the trial. `Off` returns before any path is opened. An action
/// other than confinement returns before a process, an injection, or a
/// provider call can start: those arms do not spawn, write, or connect.
pub fn judge(request: &SandboxRequest) -> SandboxJudgment {
    if request.mode == SandboxMode::Off {
        return SandboxJudgment::Off;
    }
    if let Some(reason) = refusal_for_action(request.action) {
        return SandboxJudgment::Refused { reason };
    }
    if request.mode == SandboxMode::LooksOn
        && request.target.is_none()
        && request.throwaway.is_none()
    {
        return SandboxJudgment::Off;
    }
    let located = match locate(request) {
        Ok(located) => located,
        Err(reason) => return SandboxJudgment::Refused { reason },
    };
    if request.mode == SandboxMode::LooksOn {
        return SandboxJudgment::Off;
    }
    match hold(&located) {
        Ok(()) => SandboxJudgment::Held {
            throwaway: located.throwaway,
        },
        Err(reason) => SandboxJudgment::Refused { reason },
    }
}

fn take_value(args: &[OsString], index: usize) -> Result<OsString, CliError> {
    let value = args.get(index + 1).ok_or_else(crate::usage_error)?;
    if value.to_str().is_some_and(|text| text.starts_with('-')) {
        return Err(crate::usage_error());
    }
    Ok(value.clone())
}

pub fn run(args: &[OsString]) -> Result<Value, CliError> {
    let mut mode = SandboxMode::Off;
    let mut target = None;
    let mut throwaway = None;
    let mut index = 0;
    while index < args.len() {
        let flag = args[index].to_str().ok_or_else(crate::usage_error)?;
        match flag {
            "--target" => {
                target = Some(PathBuf::from(take_value(args, index)?));
                index += 2;
            }
            "--throwaway" => {
                throwaway = Some(PathBuf::from(take_value(args, index)?));
                index += 2;
            }
            "--mode" => {
                let value = take_value(args, index)?;
                let token = value.to_str().ok_or_else(crate::usage_error)?;
                mode = mode_from_token(token);
                index += 2;
            }
            _ => return Err(crate::usage_error()),
        }
    }
    Ok(judge(&SandboxRequest {
        mode,
        action: SandboxAction::Confine,
        target,
        throwaway,
    })
    .to_value())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::sync::atomic::{AtomicU64, Ordering};

    static TEMP_DIRS: AtomicU64 = AtomicU64::new(0);

    struct TempTree {
        root: PathBuf,
        target: PathBuf,
        throwaway: PathBuf,
    }

    impl TempTree {
        fn new() -> Self {
            let id = TEMP_DIRS.fetch_add(1, Ordering::Relaxed);
            let root = std::env::temp_dir().join(format!(
                "traceblueprint-sandbox-{}-{}",
                std::process::id(),
                id
            ));
            let target = root.join("target");
            let throwaway = root.join("throwaway");
            fs::create_dir_all(&target).unwrap();
            fs::create_dir_all(&throwaway).unwrap();
            fs::write(target.join("keep.txt"), b"untouched").unwrap();
            Self {
                root,
                target,
                throwaway,
            }
        }

        fn target_untouched(&self) {
            assert_eq!(
                fs::read(self.target.join("keep.txt")).unwrap(),
                b"untouched"
            );
            assert!(!self.target.join(PROBE).exists());
            assert!(!self.target.join("ran.txt").exists());
            assert!(!self.target.join("injected.js").exists());
        }
    }

    impl Drop for TempTree {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.root);
        }
    }

    fn assert_named(value: &Value) {
        assert!(matches!(
            value["result"].as_str(),
            Some("sandbox-off" | "sandbox-held" | "sandbox-refused")
        ));
        assert!(value.get("ok").is_none());
        assert!(value.get("success").is_none());
        assert!(value.get("confined").is_none());
        assert!(!value.to_string().contains("untouched"));
        assert!(!value.to_string().contains("structure-restored"));
        assert!(!value.to_string().contains("boundary-held"));
    }

    fn run_mode(mode: Option<&str>, target: &Path, throwaway: &Path) -> Value {
        let mut args = Vec::new();
        if let Some(mode) = mode {
            args.push(OsString::from("--mode"));
            args.push(OsString::from(mode));
        }
        args.push(OsString::from("--target"));
        args.push(target.as_os_str().to_os_string());
        args.push(OsString::from("--throwaway"));
        args.push(throwaway.as_os_str().to_os_string());
        let value = run(&args).unwrap();
        assert_named(&value);
        value
    }

    #[test]
    fn default_is_sandbox_off_and_opens_nothing() {
        let missing = std::env::temp_dir().join(format!(
            "traceblueprint-sandbox-missing-{}",
            std::process::id()
        ));
        assert!(!missing.exists());
        let value = run(&[]).unwrap();
        assert_named(&value);
        assert_eq!(value["result"], "sandbox-off");
        assert!(value.get("reason").is_none());
        let value = run(&[
            OsString::from("--target"),
            missing.clone().into(),
            OsString::from("--throwaway"),
            missing.join("out").into(),
        ])
        .unwrap();
        assert_eq!(value["result"], "sandbox-off");
        assert!(!missing.exists());
    }

    #[test]
    fn explicit_on_outside_the_target_is_sandbox_held() {
        let tree = TempTree::new();
        let via_parent = tree.target.join("..").join("throwaway");
        let value = run_mode(Some("on"), &tree.target, &via_parent);
        assert_eq!(value["result"], "sandbox-held");
        assert!(value.get("reason").is_none());
        let throwaway = fs::canonicalize(&tree.throwaway).unwrap();
        assert_eq!(value["throwaway"], throwaway.display().to_string());
        assert_eq!(fs::read(throwaway.join(PROBE)).unwrap(), PROBE_BYTES);
        assert!(!tree.root.join(PROBE).exists());
        tree.target_untouched();
    }

    #[test]
    fn a_sibling_whose_name_starts_with_the_target_name_is_still_outside() {
        let tree = TempTree::new();
        let lookalike = tree.root.join("target-notes");
        fs::create_dir(&lookalike).unwrap();
        let value = run_mode(Some("on"), &tree.target, &lookalike);
        assert_eq!(value["result"], "sandbox-held");
        assert_eq!(fs::read(lookalike.join(PROBE)).unwrap(), PROBE_BYTES);
        tree.target_untouched();
    }

    #[test]
    fn mode_on_with_a_throwaway_inside_the_target_is_sandbox_refused() {
        let tree = TempTree::new();
        let inside = tree.target.join("scratch");
        fs::create_dir(&inside).unwrap();
        let value = run_mode(Some("on"), &tree.target, &inside);
        assert_eq!(value["result"], "sandbox-refused");
        assert_eq!(value["reason"], "touches-target");
        assert!(!inside.join(PROBE).exists());
        assert!(!value.to_string().contains("sandbox-held"));
        tree.target_untouched();
    }

    #[test]
    fn mode_on_with_the_target_itself_is_sandbox_refused() {
        let tree = TempTree::new();
        let value = run_mode(Some("on"), &tree.target, &tree.target);
        assert_eq!(value["result"], "sandbox-refused");
        assert_eq!(value["reason"], "touches-target");
        tree.target_untouched();
    }

    #[test]
    fn mode_on_with_a_directory_that_contains_the_target_is_sandbox_refused() {
        let tree = TempTree::new();
        let value = run_mode(Some("on"), &tree.target, &tree.root);
        assert_eq!(value["result"], "sandbox-refused");
        assert_eq!(value["reason"], "touches-target");
        assert!(!tree.root.join(PROBE).exists());
        tree.target_untouched();
    }

    #[test]
    fn a_mode_that_looks_on_and_touches_the_target_is_sandbox_refused() {
        let tree = TempTree::new();
        let inside = tree.target.join("scratch");
        fs::create_dir(&inside).unwrap();
        for token in ["ON", "true", "sandbox", "1", "enabled"] {
            let value = run_mode(Some(token), &tree.target, &inside);
            assert_eq!(value["result"], "sandbox-refused", "{token}");
            assert_eq!(value["reason"], "touches-target", "{token}");
            assert!(!inside.join(PROBE).exists(), "{token}");
        }
        tree.target_untouched();
    }

    #[test]
    fn a_mode_that_looks_on_but_stays_outside_is_not_held() {
        let tree = TempTree::new();
        let value = run_mode(Some("ON"), &tree.target, &tree.throwaway);
        assert_eq!(value["result"], "sandbox-off");
        assert!(!tree.throwaway.join(PROBE).exists());
        tree.target_untouched();
    }

    #[test]
    fn mode_off_does_not_become_refused_when_the_path_is_inside_the_target() {
        let tree = TempTree::new();
        let inside = tree.target.join("scratch");
        fs::create_dir(&inside).unwrap();
        for mode in [None, Some("off")] {
            let value = run_mode(mode, &tree.target, &inside);
            assert_eq!(value["result"], "sandbox-off");
            assert!(!inside.join(PROBE).exists());
        }
        tree.target_untouched();
    }

    #[test]
    fn explicit_on_without_a_throwaway_directory_is_sandbox_refused() {
        let tree = TempTree::new();
        let missing = tree.root.join("missing-throwaway");
        let value = run_mode(Some("on"), &tree.target, &missing);
        assert_eq!(value["result"], "sandbox-refused");
        assert_eq!(value["reason"], "unconfined");
        assert!(!missing.exists());
        tree.target_untouched();
    }

    #[test]
    fn executing_injecting_or_calling_a_provider_is_sandbox_refused() {
        let tree = TempTree::new();
        fs::write(tree.target.join("keep.txt"), b"untouched").unwrap();
        let cases = [
            (SandboxAction::ExecuteTarget, "executes-target"),
            (SandboxAction::Inject, "injects"),
            (SandboxAction::ProviderCall, "provider-call"),
        ];
        for (action, reason) in cases {
            let judgment = judge(&SandboxRequest {
                mode: SandboxMode::On,
                action,
                target: Some(tree.target.clone()),
                throwaway: Some(tree.throwaway.clone()),
            });
            assert_eq!(
                judgment,
                SandboxJudgment::Refused {
                    reason: match action {
                        SandboxAction::ExecuteTarget => SandboxRefusal::ExecutesTarget,
                        SandboxAction::Inject => SandboxRefusal::Injects,
                        SandboxAction::ProviderCall => SandboxRefusal::ProviderCall,
                        SandboxAction::Confine => unreachable!(),
                    }
                }
            );
            assert_eq!(judgment.to_value()["result"], "sandbox-refused");
            assert_eq!(judgment.to_value()["reason"], reason);
            assert!(!tree.throwaway.join(PROBE).exists());
        }
        let off = judge(&SandboxRequest {
            mode: SandboxMode::Off,
            action: SandboxAction::ExecuteTarget,
            target: Some(tree.target.clone()),
            throwaway: Some(tree.throwaway.clone()),
        });
        assert_eq!(off, SandboxJudgment::Off);
        tree.target_untouched();
    }

    #[test]
    fn an_execute_flag_is_not_a_way_to_run_the_target() {
        let tree = TempTree::new();
        let error = run(&[OsString::from("--execute"), tree.target.clone().into()]).unwrap_err();
        assert_eq!(error.code, "invalid_usage");
        tree.target_untouched();
    }

    #[cfg(unix)]
    #[test]
    fn a_throwaway_symlink_into_the_target_is_sandbox_refused() {
        let tree = TempTree::new();
        let link = tree.root.join("outside-looking");
        std::os::unix::fs::symlink(&tree.target, &link).unwrap();
        let value = run_mode(Some("on"), &tree.target, &link);
        assert_eq!(value["result"], "sandbox-refused");
        assert_eq!(value["reason"], "touches-target");
        tree.target_untouched();
    }

    #[cfg(unix)]
    #[test]
    fn a_probe_symlink_into_the_target_is_sandbox_refused() {
        let tree = TempTree::new();
        std::os::unix::fs::symlink(tree.target.join("keep.txt"), tree.throwaway.join(PROBE))
            .unwrap();
        let value = run_mode(Some("on"), &tree.target, &tree.throwaway);
        assert_eq!(value["result"], "sandbox-refused");
        assert_eq!(value["reason"], "touches-target");
        assert_eq!(
            fs::read(tree.target.join("keep.txt")).unwrap(),
            b"untouched"
        );
        tree.target_untouched();
    }

    #[test]
    fn the_trial_adds_no_container_or_provider_dependency() {
        let manifest = include_str!("../Cargo.toml");
        let dependencies = manifest
            .split("[dev-dependencies]")
            .next()
            .unwrap_or(manifest);
        for name in ["e2b", "daytona", "bollard", "docker", "reqwest", "ureq"] {
            assert!(
                !dependencies.contains(name),
                "{name} must not become a dependency of this trial"
            );
        }
        assert!(dependencies.contains("version = \"0.2.0\""));
        assert!(!manifest.contains("fastembed"));
    }
}
