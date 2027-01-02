//! What margin.exe answers the session's commands it can't carry out yet (docs/HOSTED-WINDOWS-CHROMIUM.md §11 step
//! 6a): the engine's operations it has none of yet, a copy's request with no links (links.rs answers the rest), no
//! Mac jobs (`Run`, the Swift flows not yet in the core). Each answered at once, in the shape the core reads
//! (session/hosting.rs, layouts.rs, start.rs), as a failure the session lives with, and said in the log. OS-neutral.

use margin_core::session::Command;
use margin_core::session::engine_op::EngineOp;
use serde_json::{Value, json};

/// Why the engine's operations fail here (until step 6b's engine).
pub const NO_ENGINE: &str = "Windows hosts nothing yet (step 6b)";

/// A command's answer, and the log line it's said with (None: nothing worth a line).
pub fn answer(c: &Command) -> (Value, Option<String>) {
    match c {
        // (The Mac's link says "not linked" for a profile with no copy: the session waits for a link, `Linked`.)
        Command::Ask { profile, kind, .. } => (
            json!({ "result": null, "error": "not linked" }),
            Some(format!("{kind} for {profile}: not linked (no links)")),
        ),
        Command::Cancel { .. } | Command::Reply { .. } | Command::Done { .. } => (json!({}), None),
        Command::Run { job } => {
            (json!({}), Some(format!("the Mac's job {job}: none on Windows (until its flow is the core's)")))
        }
        Command::Engine { op, .. } => match op {
            EngineOp::Open | EngineOp::Show | EngineOp::Prepare => (
                json!({ "failed": "window", "why": NO_ENGINE }),
                Some(format!("the engine's {}: {NO_ENGINE}", op.name())),
            ),
            EngineOp::SetLayout => (json!({ "results": [] }), None),
            EngineOp::PageRectChanged => (json!({ "placed": false }), None),
            EngineOp::Start => (json!({ "started": false }), Some(format!("the engine's start: {NO_ENGINE}"))),
            _ => (json!({}), None),
        },
        Command::Waker { op, .. } => match op.as_str() {
            "ensureLinked" => (json!({ "linked": false }), None),
            _ => (json!({}), None),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Map;

    fn engine(op: EngineOp) -> Command {
        Command::Engine { op, args: Map::new() }
    }

    #[test]
    fn a_copys_request_is_not_linked() {
        let (v, line) = answer(&Command::Ask { profile: "p-1".into(), kind: "hostShow".into(), payload: Map::new() });
        assert_eq!(v, json!({ "result": null, "error": "not linked" }));
        assert!(line.unwrap().contains("hostShow"));
        let (v, line) = answer(&Command::Cancel { profile: "p-1".into(), id: 4 });
        assert_eq!((v, line), (json!({}), None));
    }

    #[test]
    fn a_mac_job_is_none_and_said() {
        let (v, line) = answer(&Command::Run { job: 7 });
        assert_eq!(v, json!({}));
        assert!(line.unwrap().contains("job 7"));
    }

    #[test]
    fn the_engines_operations_fail_or_do_nothing() {
        for op in [EngineOp::Open, EngineOp::Show, EngineOp::Prepare] {
            let (v, line) = answer(&engine(op));
            assert_eq!(v, json!({ "failed": "window", "why": NO_ENGINE }), "{op:?}");
            assert!(line.is_some(), "{op:?}");
        }
        assert_eq!(answer(&engine(EngineOp::SetLayout)).0, json!({ "results": [] }));
        assert_eq!(answer(&engine(EngineOp::PageRectChanged)).0, json!({ "placed": false }));
        assert_eq!(answer(&engine(EngineOp::Start)).0, json!({ "started": false }));
        for op in [EngineOp::Close, EngineOp::ParkShown, EngineOp::FocusPages] {
            assert_eq!(answer(&engine(op)), (json!({}), None), "{op:?}");
        }
    }

    #[test]
    fn safaris_waker_isnt_here() {
        let mut args = Map::new();
        args.insert("profile".into(), json!("s-1"));
        let (v, _) = answer(&Command::Waker { op: "ensureLinked".into(), args: args.clone() });
        assert_eq!(v, json!({ "linked": false }));
        assert_eq!(answer(&Command::Waker { op: "closeWoken".into(), args }).0, json!({}));
    }

    #[test]
    fn replies_and_dones_have_no_caller_here() {
        assert_eq!(answer(&Command::Reply { to: 3, value: json!(1) }), (json!({}), None));
        assert_eq!(answer(&Command::Done { then: 3 }), (json!({}), None));
    }
}
