# Bundled third-party code

This folder holds **Google MediaPipe Face Mesh**, bundled so the extension works fully offline.

| | |
|---|---|
| Package | `@mediapipe/face_mesh` 0.4.1633559619 |
| Upstream | https://google.github.io/mediapipe/solutions/face_mesh |
| License | Apache License 2.0 |

## Changes made to the upstream files

Only `face_mesh_solution_simd_wasm_bin.js` was modified. Chrome extensions (Manifest V3) do not allow
building functions from strings at runtime, and the upstream WebAssembly glue code does that in three
places. They were replaced with equivalent plain closures. Nothing else was changed.

The change is reproducible: `tools/patch-mediapipe.py` in the repository root applies it to a fresh copy
of the upstream file and produces a byte-identical result.

The non-SIMD WebAssembly build was left out to keep the repository small. Chrome 116 and newer (the
minimum for this extension) always support the SIMD build.
