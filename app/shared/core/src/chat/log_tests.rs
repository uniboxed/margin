use super::*;
use serde_json::json;

const NOW: f64 = 1_798_600_000_000.0;
const DAY: f64 = 86_400_000.0;

fn talk(words: &str, at: f64) -> Talk {
    let mut t = Talk::new(at);
    t.turns = vec![
        Turn { n: 1, who: "person".into(), text: words.into(), about: vec!["t-plan".into()], at, ..Turn::default() },
        Turn {
            n: 2,
            who: "claude".into(),
            model: Some("small".into()),
            model_name: Some("Small".into()),
            thinking: Some("low".into()),
            text: "Closing them.".into(),
            did: vec![Did {
                id: "d1".into(),
                step: "close".into(),
                say: "Closed 2 tabs".into(),
                things: vec!["Plan".into()],
                state: "done".into(),
                back: vec![("theme.back".into(), json!({ "to": "row-1" }))],
                group: Some("c-x-2".into()),
            }],
            end: Some("done".into()),
            at,
            ..Turn::default()
        },
    ];
    t
}

#[test]
fn a_talk_is_there_again_as_it_was() {
    let dir = tempfile::tempdir().unwrap();
    let mut log = Log::beside(dir.path(), NOW);
    let mut t = talk("close the  ones\nI don't need", NOW);
    log.write(&mut t).unwrap();
    let log = Log::beside(dir.path(), NOW + DAY);
    assert_eq!(log.read(&t.id), Some(t.clone()));
    assert_eq!(log.list(), [(t.id.clone(), "close the ones I don't need".to_owned(), NOW)]);
    assert_eq!(t.next(), 3);
}

#[test]
fn gone_after_ninety_days_and_past_two_hundred() {
    let dir = tempfile::tempdir().unwrap();
    let mut log = Log::beside(dir.path(), NOW);
    let mut old = talk("old", NOW - 89.0 * DAY);
    log.write(&mut old).unwrap();
    let ids: Vec<String> = (0..TALKS)
        .map(|i| {
            let mut t = talk("new", NOW + i as f64);
            log.write(&mut t).unwrap();
            t.id
        })
        .collect();
    assert_eq!(log.list().len(), TALKS);
    assert_eq!(log.read(&old.id), None, "the oldest went first");
    let log = Log::beside(dir.path(), NOW + 90.0 * DAY + 100.0);
    assert_eq!(log.list().len(), TALKS - 100, "a day past its last word");
    assert_eq!(log.read(&ids[0]), None);
    let log = Log::beside(dir.path(), NOW + 91.0 * DAY);
    assert!(log.list().is_empty());
    assert_eq!(std::fs::read_dir(dir.path().join(FOLDER)).unwrap().count(), 1, "only the list's own file");
}

#[test]
fn a_broken_or_missing_list_is_made_from_the_files() {
    let dir = tempfile::tempdir().unwrap();
    let mut log = Log::beside(dir.path(), NOW);
    let (mut a, mut b) = (talk("first", NOW), talk("second", NOW + 5.0));
    log.write(&mut a).unwrap();
    log.write(&mut b).unwrap();
    let index = dir.path().join(FOLDER).join(INDEX);
    for broken in ["", "{", "[]", r#"{"talks":[{"id":"../x"}]}"#] {
        std::fs::write(&index, broken).unwrap();
        let names: Vec<String> = Log::beside(dir.path(), NOW + 9.0).list().iter().map(|r| r.1.clone()).collect();
        assert_eq!(names, ["second", "first"], "{broken}");
    }
    std::fs::remove_file(&index).unwrap();
    std::fs::write(dir.path().join(FOLDER).join(format!("{}.json", a.id)), "cut in the mid").unwrap();
    let log = Log::beside(dir.path(), NOW + 9.0);
    assert_eq!(log.list().len(), 1);
    assert_eq!(log.read(&a.id), None);
}

#[test]
fn no_id_leaves_its_folder() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join("secret.json"), "{}").unwrap();
    let mut log = Log::beside(dir.path(), NOW);
    for id in ["../secret", "c-../secret", "c-a/b", "", "c-"] {
        assert_eq!(log.read(id), None);
        log.delete(id);
    }
    assert!(dir.path().join("secret.json").exists());
    assert_eq!(Talk::from_json(&json!({ "id": "../x", "turns": [] })), None);
}

#[test]
fn a_talk_that_grows_too_big_loses_its_oldest_turns() {
    let dir = tempfile::tempdir().unwrap();
    let mut log = Log::beside(dir.path(), NOW);
    let mut t = talk("begin", NOW);
    for n in 3..43 {
        t.turns.push(Turn { n, who: "person".into(), text: "x".repeat(10_000), at: NOW, ..Turn::default() });
    }
    log.write(&mut t).unwrap();
    let file = dir.path().join(FOLDER).join(format!("{}.json", t.id));
    assert!(std::fs::metadata(file).unwrap().len() as usize <= TALK_MAX);
    assert_eq!(t.turns.last().unwrap().n, 42);
}

#[test]
fn cleared_with_the_history_and_nothing_on_disk_in_memory() {
    let dir = tempfile::tempdir().unwrap();
    let mut log = Log::beside(dir.path(), NOW);
    let mut t = talk("a", NOW);
    log.write(&mut t).unwrap();
    log.clear();
    assert!(log.list().is_empty() && !dir.path().join(FOLDER).exists());
    log.write(&mut t).unwrap();
    assert_eq!(log.list().len(), 1);

    let mut log = Log::in_memory();
    log.write(&mut t).unwrap();
    assert_eq!(log.read(&t.id), Some(t.clone()));
    log.delete(&t.id);
    assert!(log.list().is_empty() && log.read(&t.id).is_none());
}

#[test]
fn clear_history_leaves_earlier_talks_alone() {
    let dir = tempfile::tempdir().unwrap();
    let mut log = Log::beside(dir.path(), NOW);
    let mut old = talk("Last week", NOW - DAY * 7.0);
    let mut recent = talk("Now", NOW);
    log.write(&mut old).unwrap();
    log.write(&mut recent).unwrap();
    log.clear_since(NOW - DAY);
    let again = Log::beside(dir.path(), NOW);
    assert!(again.read(&old.id).is_some() && again.read(&recent.id).is_none());
}

#[test]
fn a_single_answer_can_exceed_the_limit_when_written() {
    let dir = tempfile::tempdir().unwrap();
    let mut log = Log::beside(dir.path(), NOW);
    let mut t = talk("Keep this question", NOW);
    t.turns[1].text = "🛶\n".repeat(48_000);
    log.write(&mut t).unwrap();
    let file = dir.path().join(FOLDER).join(format!("{}.json", t.id));
    assert!(std::fs::metadata(file).unwrap().len() as usize <= TALK_MAX);
    let kept = log.read(&t.id).unwrap();
    assert_eq!(kept.turns[0].text, "Keep this question");
    assert!(kept.turns[1].text.ends_with('…'));
    assert!(!kept.turns[1].did[0].back.is_empty());
}
