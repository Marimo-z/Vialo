fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=src/pdf.m");
        println!("cargo:rustc-link-lib=framework=WebKit");
        println!("cargo:rustc-link-lib=framework=CoreGraphics");
        cc::Build::new()
            .file("src/pdf.m")
            .flag("-fobjc-arc")
            .compile("vialo_pdf");
    }
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        println!("cargo:rerun-if-changed=src/recycle.cpp");
        cc::Build::new().cpp(true).file("src/recycle.cpp").compile("vialo_recycle");
    }
    tauri_build::build()
}
