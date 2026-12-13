fn main() {
    // `sqlx::migrate!` embeds the migration directory at compile time. Watch the
    // directory itself so adding or removing a migration rebuilds that embedded list.
    println!("cargo:rerun-if-changed=migrations");
    tauri_build::build()
}
