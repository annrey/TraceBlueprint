use archunit::{
    Checkable, Edge, EmptyTestViolation, FileDependencyViolation, ImportKind, ProjectedEdge,
    Violation, project_files_in,
};

/// Result of one repository-boundary judgment.
///
/// `DirectionHeld` is the allowed direction. `DirectionViolated` is a `use`
/// or path across a forbidden pair. `CheckUnconfigured` is a selector that
/// matched nothing. A parent `mod` edge is not `DirectionViolated`.
#[derive(Debug, PartialEq, Eq)]
enum BoundaryDirection {
    DirectionHeld,
    DirectionViolated { evidence: String },
    CheckUnconfigured { evidence: String },
}

// A parent `mod` declaration owns a command module inside this one binary.
// It is not a dependency of scan, confirm, capture, or findings on assets.
fn is_parent_mod_only(edge: &Edge) -> bool {
    edge.import_kinds.contains(ImportKind::Mod)
        && edge.import_kinds.iter().all(|kind| kind == ImportKind::Mod)
}

fn judge(violations: &[Violation]) -> BoundaryDirection {
    let mut violated = Vec::new();
    let mut unconfigured = Vec::new();
    for violation in violations {
        match violation {
            Violation::EmptyTest(empty) => unconfigured.push(empty.subject.clone()),
            Violation::FileDependency(found) => {
                if found.dependency.cumulated_edges.is_empty() {
                    violated.push(format!(
                        "{} -> {} (no import evidence)",
                        found.dependency.source_label, found.dependency.target_label
                    ));
                    continue;
                }
                violated.extend(
                    found
                        .dependency
                        .cumulated_edges
                        .iter()
                        .filter(|edge| !is_parent_mod_only(edge))
                        .map(|edge| {
                            format!(
                                "{} -> {} ({})",
                                edge.source, edge.target, edge.import_kinds
                            )
                        }),
                );
            }
            other => violated.push(format!("{other:?}")),
        }
    }
    if !unconfigured.is_empty() {
        BoundaryDirection::CheckUnconfigured {
            evidence: unconfigured.join("; "),
        }
    } else if !violated.is_empty() {
        BoundaryDirection::DirectionViolated {
            evidence: violated.join("; "),
        }
    } else {
        BoundaryDirection::DirectionHeld
    }
}

fn direction_between(source: &str, target: &str) -> BoundaryDirection {
    let rule = project_files_in(env!("CARGO_MANIFEST_DIR"))
        .in_file(source)
        .should_not()
        .depend_on_files()
        .in_path(target);
    match rule.check() {
        Ok(violations) => judge(&violations),
        Err(error) => BoundaryDirection::CheckUnconfigured {
            evidence: error.to_string(),
        },
    }
}

fn file_dependency(kinds: &[ImportKind]) -> Violation {
    let edge = Edge::new(
        "src/scan.rs",
        "src/assets.rs",
        false,
        kinds.iter().copied(),
    );
    Violation::from(FileDependencyViolation::new(
        ProjectedEdge::new("src/scan.rs", "src/assets.rs", [edge]),
        true,
    ))
}

#[test]
fn command_modules_do_not_depend_on_assets() {
    for module in [
        "src/scan.rs",
        "src/confirm.rs",
        "src/capture.rs",
        "src/findings.rs",
    ] {
        let direction = direction_between(module, "src/assets.rs");
        assert_eq!(
            direction,
            BoundaryDirection::DirectionHeld,
            "{module} crossed into assets"
        );
    }
}

#[test]
fn assets_does_not_depend_on_scan() {
    let direction = direction_between("src/assets.rs", "src/scan.rs");
    assert_eq!(direction, BoundaryDirection::DirectionHeld);
}

#[test]
fn parent_mod_edge_is_direction_held() {
    let direction = judge(&[file_dependency(&[ImportKind::Mod])]);
    assert_eq!(direction, BoundaryDirection::DirectionHeld);
}

#[test]
fn use_edge_is_direction_violated() {
    let direction = judge(&[file_dependency(&[ImportKind::Use])]);
    assert!(
        matches!(direction, BoundaryDirection::DirectionViolated { .. }),
        "{direction:?}"
    );
}

#[test]
fn mod_and_use_on_the_same_edge_is_direction_violated() {
    let direction = judge(&[file_dependency(&[ImportKind::Mod, ImportKind::Use])]);
    assert!(
        matches!(direction, BoundaryDirection::DirectionViolated { .. }),
        "{direction:?}"
    );
}

#[test]
fn dependency_without_import_evidence_is_direction_violated() {
    let direction = judge(&[file_dependency(&[])]);
    assert!(
        matches!(direction, BoundaryDirection::DirectionViolated { .. }),
        "{direction:?}"
    );
}

#[test]
fn empty_selector_is_not_direction_held() {
    let direction = judge(&[Violation::from(EmptyTestViolation::new(
        "files",
        std::iter::empty(),
    ))]);
    assert!(
        matches!(direction, BoundaryDirection::CheckUnconfigured { .. }),
        "{direction:?}"
    );
}

#[test]
fn missing_module_is_not_direction_held() {
    let direction = direction_between("src/not-a-module.rs", "src/assets.rs");
    assert!(
        matches!(direction, BoundaryDirection::CheckUnconfigured { .. }),
        "{direction:?}"
    );
}
