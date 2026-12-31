//! A reading has one owner, first the file worker and then the app thread. Only the latter sees a Library.
use crate::data::{MarginLibrary, answer, text};
use margin_core::bring::{
    self, Plan, Run, Why,
    read::{self, Given, Take, When},
};
use margin_core::browsers::sources::{self, Format, SOURCES};
use margin_core::session::{
    app_settings,
    bring::{failed, first_allowed},
};
use serde_json::{Value, json};

#[derive(Default)]
pub struct MarginReading {
    given: Vec<Given>,
    plan: Option<Plan>,
    bytes: usize,
}

#[unsafe(no_mangle)]
pub extern "C" fn margin_reading_new() -> *mut MarginReading {
    fn send<T: Send>() {}
    send::<MarginReading>();
    Box::into_raw(Box::default())
}

/// # Safety
/// A reading returned above, once, after all calls have finished.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_reading_free(ptr: *mut MarginReading) {
    if !ptr.is_null() {
        drop(unsafe { Box::from_raw(ptr) });
    }
}

/// # Safety
/// A live reading, exclusively, and the two readable buffers for this call.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_reading_add(
    ptr: *mut MarginReading,
    path: *const u8,
    n: usize,
    bytes: *const u8,
    len: usize,
    at: f64,
) -> bool {
    let Some(r) = (unsafe { ptr.as_mut() }) else { return false };
    let Some(path) = text(path, n) else { return false };
    if r.given.len() >= 1024
        || len > bring::UNPACKED_MAX
        || r.bytes + len > 2 * bring::UNPACKED_MAX
        || (len > 0 && bytes.is_null())
    {
        return false;
    }
    r.bytes += len;
    let bytes = if len == 0 { vec![] } else { unsafe { std::slice::from_raw_parts(bytes, len) }.to_vec() };
    r.given.push(Given { path: path.into(), bytes, at });
    true
}

/// # Safety
/// Exclusive live reading, readable source and writable length. Answer freed by margin_buffer_free.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_reading_plan(
    ptr: *mut MarginReading,
    source: *const u8,
    len: usize,
    html: bool,
    out: *mut usize,
) -> *mut u8 {
    let Some(r) = (unsafe { ptr.as_mut() }) else { return std::ptr::null_mut() };
    let id = text(source, len).unwrap_or_default();
    let result = if html && (sources::source(id).is_some() || id == bring::FROM_FILE) {
        r.given.first().ok_or(Why::NoBookmarks).and_then(|f| read::html::read(id, &f.bytes))
    } else {
        sources::source(id).ok_or(Why::Unknown).and_then(|s| read::read(s.format, id, &r.given))
    };
    match result {
        Ok(plan) => {
            r.plan = Some(plan);
            let reply = if html { json!({"icons": read::html::icons(&r.given[0].bytes)}) } else { json!({}) };
            r.given.clear();
            answer(&reply, out)
        }
        Err(why) => answer(&failed(id, why), out),
    }
}

fn catalog(lib: &margin_core::library::Library) -> Value {
    let rows = SOURCES.iter().map(|s| {
        let files = read::wanted(s.format).iter().map(|w| {
            let how = match w.take { Take::Bytes => "bytes", Take::PropertyList => "plist", Take::Rows(_) => "sql", Take::Facts => "facts" };
            let sql = if let Take::Rows(q) = w.take { q } else { "" };
            json!({"path": w.path, "how": how, "sql": sql, "spare": w.when == When::Spare})
        }).collect::<Vec<_>>();
        let icons = match s.format {
            Format::ArcSidebar => "User Data/*/Favicons",
            Format::ArdiaSession | Format::CraSidebar => "Chromium/*/Favicons",
            Format::ChromiumBookmarks => "*/Favicons",
            Format::ZenSession | Format::FirefoxPlaces => "Profiles/*/favicons.sqlite",
            Format::SafariBookmarks | Format::DuckDuckGoBookmarks => "",
        };
        let mut row = json!({"id": s.id, "name": s.name, "way": s.way.name(), "brings": s.brings.name(),
            "profiles": matches!(s.format, Format::ChromiumBookmarks | Format::FirefoxPlaces), "lockedPins": s.locked_pins()});
        if let Some(last) = lib.import_since(s.id) { row["last"] = last.to_json(); }
        json!({"row":row, "folder":s.mac.folder, "bundles":s.mac.bundles, "left":s.mac.left_behind,
            "guarded":s.mac.guarded, "files":files, "icons":icons})
    }).collect::<Vec<_>>();
    json!({"rows":rows, "first":first_allowed(lib)})
}

fn call(owner: &MarginLibrary, reading: Option<&mut MarginReading>, req: &Value) -> Result<Value, Why> {
    let name = req["name"].as_str().unwrap_or_default();
    let arg = &req["arg"];
    let at = req["at"].as_f64().unwrap_or_default();
    let s = |key: &str| arg[key].as_str().unwrap_or_default();
    let lib = &owner.library;
    match name {
        "catalog" => return Ok(catalog(lib)),
        "download" => return Ok(json!({"url": sources::source(s("browser")).and_then(|b| b.download())})),
        "readable" => return Ok(json!({"ok": lib.readable(),"different":lib.different_format()})),
        "begin" => return lib.first_start(arg["background"] == true, at, s("app")),
        "mark" => return margin_core::session::bring::mark(lib, s("action"), s("from")),
        "linked" => return lib.import_linked(s("browser"), s("folder"), s("profile")).map(|n| json!({"n":n})),
        "addresses" => {
            let run = lib
                .item("imports", s("run"))
                .and_then(|r| Run::from_json(&r))
                .filter(|r| r.undone.is_none())
                .ok_or(Why::Unknown)?;
            let mut urls = vec![];
            for (kind, ids) in
                [("pins", run.made.pins), ("favorites", run.made.favorites), ("archive", run.made.archive)]
            {
                for id in ids {
                    if let Some(v) = lib.item(kind, &id)
                        && let Some(url) = v["url"].as_str()
                    {
                        urls.push(url.to_owned());
                    }
                }
            }
            return Ok(json!({"urls":urls}));
        }
        "icons" => {
            if let Some(icons) = arg.as_object() {
                app_settings::merge_icons(lib, icons, at);
            }
            return Ok(json!({}));
        }
        _ => {}
    }
    let mut b = owner.bring.try_borrow_mut().map_err(|_| Why::Busy)?;
    if name == "finish" {
        let plan = reading.and_then(|r| r.plan.take()).ok_or(Why::Unknown)?;
        return b.look(lib, plan, arg["first"] == true, s("opensIn"), at);
    }
    b.request(lib, name, arg, at)
}

/// # Safety
/// App thread, live library, optional exclusive reading and the usual request/answer buffers.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_bring(
    ptr: *const MarginLibrary,
    reading: *mut MarginReading,
    request: *const u8,
    len: usize,
    out: *mut usize,
) -> *mut u8 {
    let Some(lib) = (unsafe { ptr.as_ref() }) else { return std::ptr::null_mut() };
    let req: Value = text(request, len).and_then(|t| serde_json::from_str(t).ok()).unwrap_or_default();
    let result = call(lib, unsafe { reading.as_mut() }, &req)
        .unwrap_or_else(|why| failed(req["arg"]["from"].as_str().unwrap_or_default(), why));
    answer(&result, out)
}
