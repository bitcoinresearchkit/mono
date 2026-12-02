# Vendored mimalloc

microsoft/mimalloc v3.7.2, commit `d152301e379fd5040408a9a1f60b4b0db9811ab4` (MI_MALLOC_VERSION 30702), MIT
(LICENSE here). Only what `src/static.c` includes on Unix targets is kept (`clang -MM` for macOS, Linux and FreeBSD);
Bitview builds for Unix only. Files are unchanged from upstream.

3.7.1 was adopted from the alloc-ab2 A/B against 3.3.2 (the version libmimalloc-sys 0.1.49 ships): peak memory 0.81 GiB lower,
wall time 2.3% lower, no read route slower. That build used libmimalloc-sys 0.1.49's build.rs with 3.7.1's source;
`build.rs` here gives the same preprocessed code (NDEBUG, which implies MI_DEBUG 0, and initial-exec TLS; no MI_SECURE,
no override) and drops only what never applies to Bitview (Windows, MSVC, arm32 libatomic, `-Wno-error=date-time`
for a source with no `__DATE__`).

To update: copy upstream's `src/` and `include/` over these, run `clang -MM` on `src/static.c` per target, drop what
it never reaches, and measure before adopting.
