//! The mimalloc allocator (vendored C, see mimalloc/UPSTREAM.md) and eager memory collection for BRK.
//!
//! Binaries choose mimalloc themselves:
//! `#[global_allocator] static GLOBAL: brk_alloc::MiMalloc = brk_alloc::MiMalloc;`.
//! This crate never installs an allocator, so libraries depending on it leave the choice to the
//! final binary. [`collect`] only affects memory mimalloc manages.

use std::alloc::{GlobalAlloc, Layout};

unsafe extern "C" {
    safe fn mi_collect(force: bool);
    fn mi_malloc_aligned(size: usize, alignment: usize) -> *mut u8;
    fn mi_zalloc_aligned(size: usize, alignment: usize) -> *mut u8;
    fn mi_realloc_aligned(ptr: *mut u8, new_size: usize, alignment: usize) -> *mut u8;
    fn mi_free(ptr: *mut u8);
}

pub struct MiMalloc;

unsafe impl GlobalAlloc for MiMalloc {
    #[inline]
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        unsafe { mi_malloc_aligned(layout.size(), layout.align()) }
    }

    #[inline]
    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        unsafe { mi_zalloc_aligned(layout.size(), layout.align()) }
    }

    #[inline]
    unsafe fn dealloc(&self, ptr: *mut u8, _layout: Layout) {
        unsafe { mi_free(ptr) }
    }

    #[inline]
    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        unsafe { mi_realloc_aligned(ptr, new_size, layout.align()) }
    }
}

/// Eagerly returns mimalloc's free memory to the OS.
/// Only call at natural pause points.
#[inline]
pub fn collect() {
    mi_collect(true)
}
