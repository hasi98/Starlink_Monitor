fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let mut res = winres::WindowsResource::new();
        res.set_icon("assets/icon.ico");
        res.set("ProductName", "Starlink Monitor");
        res.set("FileDescription", "Starlink Desktop Monitor");
        res.compile().expect("compile windows resource");
    }
}
