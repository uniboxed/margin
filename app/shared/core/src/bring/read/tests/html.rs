// A bookmarks file, as the browsers write one.

use super::super::html::read;
use super::*;
use crate::bring::plan::LeftWhy;

/// A list as a file: folders `(name, marks, inside)`, links.
pub(super) enum Html<'a> {
    Folder(&'a str, &'a str, Vec<Html<'a>>),
    Link(&'a str, &'a str),
}
use Html::{Folder, Link as A};

/// As Chromium's and Firefox's exports are laid out.
pub(super) fn export(top: &[Html]) -> Vec<u8> {
    fn level(list: &[Html], by: usize, out: &mut String) {
        let tab = "    ".repeat(by);
        out.push_str(&format!("{tab}<DL><p>\n"));
        for x in list {
            match x {
                Folder(name, marks, inside) => {
                    out.push_str(&format!(
                        "{tab}    <DT><H3 ADD_DATE=\"1700000000\" LAST_MODIFIED=\"0\"{marks}>{name}</H3>\n"
                    ));
                    level(inside, by + 1, out);
                }
                A(title, url) => {
                    out.push_str(&format!("{tab}    <DT><A HREF=\"{url}\" ADD_DATE=\"1700000000\" ICON=\"data:image/png;base64,iVBO=\">{title}</A>\n"));
                }
            }
        }
        out.push_str(&format!("{tab}</DL><p>\n"));
    }
    let mut out = String::from(
        "<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<!-- This is an automatically generated file.\n     It will be read and \
         overwritten.\n     DO NOT EDIT! -->\n<META HTTP-EQUIV=\"Content-Type\" CONTENT=\"text/html; charset=UTF-8\">\n\
         <TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n",
    );
    level(top, 0, &mut out);
    out.into_bytes()
}

pub(super) const BAR: &str = " PERSONAL_TOOLBAR_FOLDER=\"true\"";

fn usual() -> Vec<Html<'static>> {
    vec![
        Folder(
            "Bookmarks bar",
            BAR,
            vec![
                A("Mail &amp; more", "https://mail.test/?a=1&amp;b=2"),
                Folder("Docs", "", vec![A("Guide", "https://docs.test/guide"), Folder("Empty", "", vec![])]),
                A("", "https://www.icon.test/"),
            ],
        ),
        A("Loose", "https://loose.test/"),
        Folder("Recipes &#39;26", "", vec![A("Bread", "https://bread.test/")]),
    ]
}

#[test]
fn a_usual_file() {
    let plan = read("chrome", &export(&usual())).expect("a plan");
    sound(&plan);
    let [s] = plan.spaces.as_slice() else { panic!("{:?}", plan.spaces) };
    assert_eq!((s.key.as_str(), s.name.as_str(), s.emoji.as_str(), &s.profile), ("Default", "Personal", "", &None));
    assert_eq!(
        lines(&s.rows),
        [
            "Mail & more https://mail.test/?a=1&b=2",
            "[Docs]",
            "  Guide https://docs.test/guide",
            "icon.test https://www.icon.test/",
        ]
    );
    assert_eq!(lines(&s.other), ["Loose https://loose.test/", "[Recipes '26]", "  Bread https://bread.test/"]);
}

#[test]
fn without_a_bar_all_of_it_comes() {
    let plan =
        read("file", &export(&[A("One", "https://one.test/"), Folder("F", "", vec![A("Two", "https://two.test/")])]));
    let plan = plan.expect("a plan");
    assert_eq!(lines(&plan.spaces[0].rows), ["One https://one.test/", "[F]", "  Two https://two.test/"]);
    assert!(plan.spaces[0].other.is_empty());
    // A bar with nothing in it: the others, as their folder.
    let plan = read("file", &export(&[Folder("Bar", BAR, vec![]), A("One", "https://one.test/")])).expect("a plan");
    assert_eq!(lines(&plan.spaces[0].rows), ["[Other Bookmarks]", "  One https://one.test/"]);
}

#[test]
fn as_safari_and_firefox_write_one() {
    // Safari: the bar isn't marked, no paragraphs, the Reading List at the end.
    let safari = "<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<HTML>\n<META HTTP-EQUIV=\"Content-Type\" CONTENT=\"text/html\">\n\
        <Title>Bookmarks</Title>\n<H1>Bookmarks</H1>\n<DT><H3 FOLDED>Favorites</H3>\n<DL><p>\n\
        <DT><A HREF=\"https://bar.test/\">Bar</A>\n</DL><p>\n<DT><H3 FOLDED>Bookmarks Menu</H3>\n<DL><p>\n\
        <DT><A HREF=\"https://menu.test/\">Menu</A>\n</DL><p>\n<DT><A HREF=\"https://loose.test/\">Loose</A>\n\
        <DT><H3 FOLDED id=\"com.apple.ReadingList\">Reading List</H3>\n<DL><p>\n\
        <DT><A HREF=\"https://later.test/\">Later</A>\n</DL><p>\n</HTML>\n";
    let plan = read("safari", safari.as_bytes()).expect("a plan");
    assert_eq!(lines(&plan.spaces[0].rows), ["Bar https://bar.test/"]);
    assert_eq!(lines(&plan.spaces[0].other), ["Menu https://menu.test/", "Loose https://loose.test/"]);
    // Firefox: its own searches and tags, the unsorted ones in a folder of their own.
    let firefox = export(&[
        A("Most visited", "place:sort=8&maxResults=10"),
        Folder("Bookmarks Toolbar", BAR, vec![A("Bar", "https://bar.test/")]),
        Folder("Other Bookmarks", " UNFILED_BOOKMARKS_FOLDER=\"true\"", vec![A("Loose", "https://loose.test/")]),
    ]);
    let plan = read("firefox", &firefox).expect("a plan");
    assert_eq!(lines(&plan.spaces[0].rows), ["Bar https://bar.test/"]);
    assert_eq!(lines(&plan.spaces[0].other), ["Loose https://loose.test/"], "no folder in the folder");
}

#[test]
fn html_that_never_was_proper() {
    let odd = "<!doctype netscape-bookmark-file-1><dl><dt><h3 personal_toolbar_folder='TRUE'>Bar<dl>\
        <dt><a href='https://a.test/?q=\"x\">y'>A <b>bold</b> one</a><dt><a href=https://b.test/ add_date=1>B\
        <dt><A name=x>No address</A><dt><a HREF = \"https://c.test/\">C</a>< a <<>";
    let plan = read("file", odd.as_bytes()).expect("a plan");
    sound(&plan);
    assert_eq!(
        lines(&plan.spaces[0].rows),
        ["A <b>bold</b> one https://a.test/?q=%22x%22%3Ey", "B https://b.test/", "C https://c.test/"]
    );
    let bytes =
        [&b"<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><A HREF=\"https://a.test/\">\xff\xfe\xe9</A>"[..], &[0xf0]].concat();
    assert!(read("file", &bytes).is_ok(), "bytes that are no text");
}

#[test]
fn another_file_isnt_one() {
    for no in [
        "",
        "hello",
        "<html><a href=\"https://a.test/\">A</a></html>",
        "{\"roots\":{}}",
        "<!DOCTYPE NETSCAPE-Bookmark-file-1>",
    ] {
        assert_eq!(read("file", no.as_bytes()), Err(Why::NoBookmarks), "{no}");
    }
    assert_eq!(read("file", &export(&[Folder("Bar", BAR, vec![])])), Err(Why::NoBookmarks), "nothing in it");
}

#[test]
fn deep_many_and_strange() {
    let mut deep = vec![A("Last", "https://last.test/")];
    for i in (0..40).rev() {
        deep = vec![A("L", ["https://a.test/", "https://b.test/"][i % 2]), Folder("Same", "", deep)];
    }
    let plan = read("file", &export(&deep)).expect("a plan");
    sound(&plan);
    assert_eq!(depth(&plan.spaces[0].rows), 16);
    let many: Vec<String> = (0..=LINKS_MAX).map(|i| format!("https://n{i}.test/")).collect();
    let plan = read("file", &export(&many.iter().map(|u| A("N", u)).collect::<Vec<_>>())).expect("a plan");
    assert_eq!(
        (links_in(&plan.spaces[0].rows), plan.left_of_other.n(LeftWhy::TooMany) + plan.left.n(LeftWhy::TooMany)),
        (LINKS_MAX, 1)
    );
    let plan = read(
        "file",
        &export(&[Folder(
            "Bar",
            BAR,
            vec![
                A("\u{202e}evil\u{0}", "https://tilda:secret@a.test/"),
                A("Script", "javascript:void(0)"),
                A("File", "file:///etc/hosts"),
                A("&#0;&#x202e;&#99999999;&bogus;&", "https://b.test/"),
            ],
        )]),
    )
    .expect("a plan");
    sound(&plan);
    assert_eq!(lines(&plan.spaces[0].rows)[0], "evil https://a.test/");
    assert_eq!(plan.left.n(LeftWhy::NotWeb), 2);
}

#[test]
fn a_file_cut_off_anywhere_gives_what_was_before() {
    let whole = export(&usual());
    for at in 0..whole.len() {
        if let Ok(plan) = read("file", &whole[..at]) {
            sound(&plan);
        }
    }
    let half = String::from_utf8(whole).unwrap();
    let half = &half[..half.find("<DT><A HREF=\"https://www.icon").unwrap()];
    assert_eq!(lines(&read("file", half.as_bytes()).expect("a plan").spaces[0].rows).len(), 3);
}

#[test]
fn a_big_file_takes_no_time_to_speak_of() {
    // (Unclosed quotes and tags from end to end: read once, not again from every one.)
    for part in ["<A HREF=\"", "<H3>", "<DL>", "<A>", "&", "< "] {
        let file = format!("<!DOCTYPE NETSCAPE-Bookmark-file-1><DL>{}", part.repeat(400_000 / part.len()));
        let t = std::time::Instant::now();
        let _ = read("file", file.as_bytes());
        assert!(t.elapsed().as_secs() < 20, "{part}");
    }
}

#[test]
fn a_toolbar_after_a_long_menu_still_comes_first() {
    let urls: Vec<_> = (0..LINKS_MAX).map(|i| format!("https://m{i}.test/")).collect();
    let mut file: Vec<_> = urls.iter().map(|u| A("Menu", u)).collect();
    file.push(Folder("Toolbar", BAR, vec![A("Bar", "https://bar.test/")]));
    let plan = read("file", &export(&file)).unwrap();
    sound(&plan);
    assert_eq!(lines(&plan.spaces[0].rows), ["Bar https://bar.test/"]);
    assert_eq!(links_in(&plan.spaces[0].other), LINKS_MAX - 1);
    assert_eq!(plan.left_of_other.n(LeftWhy::TooMany), 1);
}

#[test]
fn the_other_bookmarks_folder_counts_towards_the_depth_limit() {
    let mut file = vec![A("Last", "https://last.test/")];
    for _ in 0..40 {
        file = vec![Folder("Next", "", file)];
    }
    file.insert(0, Folder("Bar", BAR, vec![]));
    let plan = read("file", &export(&file)).unwrap();
    sound(&plan);
    assert_eq!(depth(&plan.spaces[0].rows), 16);
    assert_eq!(links_in(&plan.spaces[0].rows), 1);
}
