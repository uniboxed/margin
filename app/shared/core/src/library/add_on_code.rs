//! The shared library may keep an add-on's code only once its own checks are in place.
pub fn check(_code: &serde_json::Value) -> Result<(), String> {
    Err("This version can’t run that add-on.".into())
}
