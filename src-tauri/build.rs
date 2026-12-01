fn main() {
    // The Windows resource compiler embeds this icon when the build script runs.
    println!("cargo:rerun-if-changed=icons/icon.ico");
    tauri_build::build()
}
