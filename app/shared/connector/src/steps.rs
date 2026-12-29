//! The connector's other job. An AI may ask for a list of steps or for one step to be
//! carried out. The running app decides both. Never start the app, and never take a pass,
//! a request id or an event kind from the arguments of a step.

use serde_json::{Value, json};
use std::io::{self, BufRead, BufReader, Read, Write};

const MAX: u64 = 512 * 1024;

fn line(input: &mut impl BufRead) -> Option<Value> {
    let mut bytes = vec![];
    input.take(MAX).read_until(b'\n', &mut bytes).ok()?;
    (bytes.last() == Some(&b'\n')).then(|| serde_json::from_slice(&bytes).ok())?
}

fn request(msg: &Value, pass: &str, mut ask: impl FnMut(Value) -> Option<Value>) -> Option<Value> {
    let id = msg.get("id")?;
    let error = |code, why: &str| json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": why } });
    let params = &msg["params"];
    let result = match msg["method"].as_str()? {
        "initialize" => json!({
            "protocolVersion": "2025-06-18", "capabilities": { "tools": {} },
            "serverInfo": { "name": "margin", "version": env!("CARGO_PKG_VERSION") }
        }),
        "ping" => json!({}),
        "tools/list" => {
            let reply = ask(json!({ "pass": pass, "list": true }))?;
            json!({ "tools": reply.get("list")?.as_array()? })
        }
        "tools/call" => {
            let Some(name) = params["name"].as_str() else { return Some(error(-32602, "Missing step")) };
            let args = params.get("arguments").cloned().unwrap_or_else(|| json!({}));
            if !args.is_object() {
                return Some(error(-32602, "Expected step arguments"));
            }
            let reply = ask(json!({ "pass": pass, "name": name, "args": args }))?;
            json!({ "content": [{ "type": "text", "text": reply.get("text")?.as_str()? }] })
        }
        _ => return Some(error(-32601, "Unknown request")),
    };
    Some(json!({ "jsonrpc": "2.0", "id": id, "result": result }))
}

#[cfg(unix)]
fn ask(message: Value) -> Option<Value> {
    let socket = std::env::var("MARGIN_CONNECTOR_SOCKET").unwrap_or_else(|_| crate::os::socket_path());
    let path = std::path::PathBuf::from(socket).with_file_name("steps.sock");
    let mut stream = std::os::unix::net::UnixStream::connect(path).ok()?;
    writeln!(stream, "{message}").ok()?;
    line(&mut BufReader::new(stream))
}

#[cfg(windows)]
fn ask(_: Value) -> Option<Value> {
    None
}

pub fn run(args: &[String]) {
    let [flag, pass] = args else { return };
    if flag != "--pass" || pass.len() != 24 || !pass.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return;
    }
    let (mut input, mut output) = (io::stdin().lock(), io::stdout().lock());
    while let Some(message) = line(&mut input) {
        if message.get("id").is_none() {
            continue;
        }
        let Some(reply) = request(&message, pass, ask) else { break };
        if writeln!(output, "{reply}").and_then(|()| output.flush()).is_err() {
            break;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_step_arguments_reach_the_app_and_the_pass_is_the_connectors() {
        let msg = json!({
            "id": 42, "method": "tools/call", "page": "ask.send", "pass": "guessed",
            "params": { "name": "open", "arguments": { "page": "ai.setup", "pass": "wrong" } }
        });
        let reply = request(&msg, "ours", |event| {
            assert_eq!(event, json!({ "name": "open", "pass": "ours", "args": msg["params"]["arguments"] }));
            Some(json!({ "text": "Done" }))
        })
        .unwrap();
        assert_eq!(reply["id"], 42);
        assert_eq!(reply["result"]["content"][0]["text"], "Done");
        let list = json!({ "id": "a", "method": "tools/list" });
        let reply = request(&list, "ours", |event| {
            assert_eq!(event, json!({ "list": true, "pass": "ours" }));
            Some(json!({ "list": [{ "name": "open" }] }))
        })
        .unwrap();
        assert_eq!(reply["result"]["tools"][0]["name"], "open");
        assert!(request(&json!({ "method": "tools/call" }), "", |_| panic!()).is_none());
        assert!(request(&json!({ "method": "other", "id": 1 }), "", |_| panic!()).unwrap()["error"].is_object());
    }

    #[test]
    fn a_line_is_whole_and_bounded() {
        let mut both = &b"{}\n{}"[..];
        assert_eq!(line(&mut both), Some(json!({})));
        assert_eq!(line(&mut both), None);
        assert_eq!(line(&mut format!("{}{{}}\n", " ".repeat(MAX as usize)).as_bytes()), None);
    }
}
