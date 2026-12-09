# Human reviewer timing and handoff protocol

Status: human timing and an independent real-project handoff are pending.

## What the reviewer needs to accomplish

Measure whether an unfamiliar reviewer can start from a screenshot and matching source, confirm the correct symptom-to-source link, and export a finding that verifies against the same bundle within ten minutes. Reading the documentation counts toward the ten minutes.

An unfamiliar reviewer has never used the workbench, CLI, or bundle format and has not inspected the task implementation or seen the answer. Project and fixture authors may run pilots. Record only the participant's ordinal and prior familiarity with the target stack.

## Prepare the session

- Freeze the workbench revision and two authorized task packages at a recorded source revision. Include a PNG, the selected source slice, and a single user-facing symptom sentence. Keep the expected object, source path and symbol, and the reason under a private proctor key. Use a control for one task and a status, row, or banner for the other. Alternate the task order across reviewers.
- Start from the capture and source files. Keep prelinked bundles and previously prepared answers out of the timed inputs. Start with synthetic orders-style material to check the exercise, then repeat with real project material to assess V1.
- Use the same workbench build and first-use documentation for all reviewers in each cohort. Have the workbench available at the start and record the setup provided. Aim for at least two unfamiliar reviewers.
- Record the tooling available before the clock starts. The default is the local workbench, `scan` and source inspection. If testing the opt-in Codex workflow, run it as a separately reported cohort and provide only an explicitly selected export or selected inputs for assistance. Keep any tool use outside the agreed boundary as a crossover event with the tool and elapsed time.

## Run the timed task

1. Give the reviewer the symptom and input locations. Start the clock at the first opening of either the inputs or documentation. All setup the reviewer performs after this point is timed.
2. In the workbench choose **Prototype** → **Map a local PNG**, then **Map region**. Draw the region and name the visual target, or choose an existing target that has no region yet. Use `scan <source-dir> <revision> --into <new-file.json>` to write the static graph to a separate file, or save the scan command's JSON. The scan reads the selected source tree and does not modify it. In **Join a selected scan**, choose that file, its snapshot, and the source node, then **Export joined draft**. The workbench accepts the bundle and a scan success envelope. The export is one new snapshot that contains the selected region and the selected scan. The proposed link is unconfirmed. Record the export. Do not edit the bundle by hand to insert the edge, and do not treat the snapshot as a confirmed mapping. Confirmation is the later act in step 4.
3. When using Codex decision evidence, run `preview-provenance session-decisions codex <selected-session.jsonl>` on the selected file. Record any referenced event ID and whether its role is direct, candidate, or missing. Check the selected source and revision independently of the decision graph. For the proposed link, verify the exact path and symbol recorded by `codeLinks` against the source, using `validate <bundle> --source-root <source-dir> --source-revision <revision>` where applicable.
4. Use `confirm <bundle> <snapshot> <object> <source-node> --type <relation>` or the link's confirm control when serving the bundle. Record when a correct link first reaches `confirmed` and check it against the proctor key. If the source remains ambiguous, leave the link unresolved and record why.
5. Open or reload the confirmed bundle in the workbench. Select the object and use the Inspector's **Finding** tab → **Download finding JSON**. Run `review <bundle> <finding>` and require `bundleVerification: "verified"` and the same snapshot and object. Record the elapsed time from the original clock start when this succeeds. Continue up to 15 minutes total for diagnostic results. A link can succeed even if export times out. If a correct link is never reached and export is skipped, record the finding as `not-attempted`.

The proctor answers operational questions only. Record each intervention with its elapsed time and cause. The proctor never identifies or evaluates a candidate for the reviewer during the task.

## Independent real-project handoff

Select a real symptom, its matching source revision and capture, and a real user-selected agent export. Keep the raw materials and the finding in a private local workspace. Give a second reviewer the symptom, the exact final bundle and finding, the selected source slice, and the permitted agent export or relevant evidence references. The second reviewer must not have authored the mapping or fixture and receives the proctor key only after reporting their result.

Ask the reviewer to run `review` on the supplied files, reopen the anchored object in the workbench, and report the source path and symbol, link state, direct evidence, and gaps. Repeat `review` with a modified copy of the bundle and require digest rejection. Record any later reproduction separately with its own conditions and observations. A confirmed link is a reviewer's source association. A verified digest establishes which bundle bytes the finding used.

## Record the result

Store raw notes privately and keep only sanitized conclusions under `docs/reviews/`. Record the workbench revision, build/platform, source and task revisions, timing conditions, input digests where safe to share, and the permitted tooling.

| Field | Definition |
| --- | --- |
| `runKind`, `tooling`, `taskKind`, `reviewerIndex` | Pilot, human timing, or independent handoff; allowed and actual tools; control or non-control; participant ordinal |
| `timeToConfirmedLinkSeconds`, `timeToUsableFindingSeconds` | Elapsed from the same start; null if the milestone was not reached |
| `linkOutcome`, `findingOutcome` | `success`, `assisted-success`, `failed`, or `timeout` for each milestone; `not-attempted` is also available for the finding |
| `wrongConfirmations`, `corrections`, `candidatesInspected` | Incorrect approvals, abandoned candidate choices, and candidates inspected in source |
| `assistanceEvents`, `crossover`, `notes` | Operational interventions, out-of-scope tooling, and the furthest state reached |
| `handoff` | Independent reviewer result for digest validation, object reopen, source and evidence agreement, and altered-bundle rejection |

Report every task, including failures and timeouts. Count a task toward the ten-minute V1 target only when an unfamiliar human achieves both milestones on real inputs within the budget and the finding contains no wrong confirmation. Report assisted and crossover tasks separately from unassisted first-use results. Any wrong confirmation that survives into the finding requires investigation. Synthetic and automated pilots exercise the workflow and reveal friction. V4 requires the real-project handoff and the second reviewer's independently recorded result.
