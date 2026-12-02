//! Builds the vendored mimalloc (mimalloc/UPSTREAM.md) as one unit, as upstream's static build does.

fn main() {
    println!("cargo:rerun-if-changed=mimalloc");
    cc::Build::new()
        .file("mimalloc/src/static.c")
        .include("mimalloc/include")
        .include("mimalloc/src")
        // Implies MI_DEBUG=0 and drops C asserts, in every profile: mimalloc's own checks are not ours to pay for.
        .define("NDEBUG", None)
        // The allocator is linked into the executable, so its thread-local heap is reached without a lookup.
        .flag("-ftls-model=initial-exec")
        .compile("mimalloc");
}
