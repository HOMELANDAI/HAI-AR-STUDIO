# HOMELANDAI AR Studio

Windows 11 browser-first AR production studio, built with React, TypeScript, Three.js, MediaPipe, an optional Azure Kinect native bridge, and OBS Studio.

This repository is the **source of truth for executable code**. The HAI KNOWLEDGE project provides source-grounded implementation research; research findings are not automatically accepted as runtime dependencies.

## Current milestone

**M0 — Foundation bootstrap.** First application is a 3D **procedural schematic** of the HAI Verse Helmet, with editable effect presets and local draft persistence. It is not yet a face-tracked, imported, production-ready helmet.

## M1 review integration candidate

The root route remains the procedural design workspace. `/program` is an experimental, separate, consent-controlled webcam + single opaque composite candidate. It uses the pinned MediaPipe 0.10.21 task and schematic helmet, not an approved imported GLB. See [program preflight](docs/acceptance/PROGRAM_PREFLIGHT.md) for setup, fallback and release gates. Browser/CEF/OBS tests are outstanding. The included readback and QR security modules are standalone primitives, not live production controls.

## Quick start

1. Install Node.js 22.16+ and Git.
2. Run `npm install`.
3. Run `npm run setup:vision` to prepare the local pinned vision assets, then `npm run dev`. Open the displayed localhost URL for design, or `/program` for preflight.
4. Run `npm run check`, `npm test`, and `npm run build`.

The initial bootstrap does not include an npm lockfile because dependency installation was not available in the authoring environment. Generate and commit `package-lock.json` using a trusted local install before changing CI to `npm ci`.

## Project principles

- Functionality before SDK proliferation.
- Explicit interfaces for tracking providers, renderer, assets and OBS.
- Source concept images are not treated as production GLB assets.
- Demo controls never imply real camera tracking, hardware connection or broadcast state.
- Never expose OBS WebSocket credentials, secret keys or native privileged endpoints in browser code.
- Store published presets separately from mutable drafts.
- Verify Kinect, camera, GPU and OBS features on actual Windows 11 hardware.

Read [AGENTS.md](AGENTS.md), [Master Build Specification](docs/MASTER_BUILD_SPEC.md), and [Architecture](docs/ARCHITECTURE.md) before changing the stack.

**Status:** Initial implementation in progress; no hardware, webcam tracking, OBS, livestream or Kinect functionality has been certified.
