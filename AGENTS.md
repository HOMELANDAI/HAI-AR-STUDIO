# Engineering Instructions for AI Coding Agents

Applies to every contributor to this repository: Codex, Claude (Claude Code and chat), ChatGPT, and humans. `CLAUDE.md` imports this file, so there is one shared rulebook.

## Mission
Build **HOMELANDAI AR Studio**, a professional Windows 11 browser-first AR performance production application. Protect the ability to livestream AND record simultaneously via OBS. Prioritize quality, correct tracking and resilient real-time operation over optional vendors.

## Baseline architecture
- React + TypeScript + Vite front-end.
- Three.js + React Three Fiber renderer and reusable GLB assets.
- MediaPipe Face Landmarker for the first real rigid head-pose tracking (separate from Pose/Holistic).
- MediaPipe Pose/Holistic for body and gestures. Do not mix 33 MediaPipe joints with 32 Kinect joints without an explicit retargeter.
- Kinect via native Windows C++/C# bridge AFTER device/SDK acceptance, never assume getUserMedia exposes Kinect depth/IMU.
- OBS 28+ WebSocket via private authenticated producer bridge; never expose credentials in browser bundles.
- Producer QR payloads must identify signed/authorized prepublished effect revisions, never arbitrary URLs or scripts.
- Portable assets: immutable source + validated GLB derivatives + tracking profiles + metadata + published revision.
- WebXR, NVIDIA, 8th Wall, ViroReact and native ARCore are optional future adapters. Do not add them as mandatory runtime dependencies.

## Required development discipline
1. Identify evidence level: working local runtime, typecheck/build tested, source-stated, or planned.
2. Before introducing a dependency, show which acceptance test it enables and why the existing stack cannot do so.
3. Favor small tested increments and clear package boundaries.
4. Do not present design-prototype effects as imported approved 3D assets.
5. No fake livestream indicators, fabricated readiness, or decorative buttons claiming functionality.
6. Respect user camera permissions and clean up tracks/workers/sessions.
7. Maintain fallback preview without a camera and clean passthrough on tracking loss.
8. No private keys, API tokens, webcam frames, or production recordings committed to Git.
9. Preserve the current architecture decisions in docs/MASTER_BUILD_SPEC.md and add any new decision to docs/ARCHITECTURE.md.
10. After editing, run npm run check and npm run build; log any unavailable tools explicitly instead of claiming success.

## Git and pull request workflow (main is protected)
`main` is protected by a repository ruleset: no direct pushes, no force pushes, no deletion. Every change lands through a pull request.
1. Branch from the latest `main` using `feat/<topic>`, `fix/<topic>`, `docs/<topic>` or `chore/<topic>`. One topic per branch and per PR.
2. Never push to `main`, never force-push, and never delete or rewrite another contributor's branch. If a push is rejected, open a PR. Do not look for a workaround and do not edit the ruleset.
3. Use Conventional Commit prefixes (`feat:`, `fix:`, `docs:`, `test:`, `chore:`). Group related edits into meaningful commits instead of one commit per file, because every push runs CI.
4. Open the PR once the branch holds a coherent change. The description states what changed, why, how it was verified (commands and results), the evidence level, and what was NOT verified.
5. Do not merge your own PR. The owner reviews and merges. If the branch falls behind `main`, merge or rebase `main` into it.
6. Before starting, check open PRs and remote branches so two agents do not edit the same files. If another open PR touches the same files, build on its branch or wait. Do not duplicate the work.
7. Add a `Co-Authored-By:` trailer naming the agent on AI-authored commits where the tooling supports it.

## Quality gates (a PR is not ready until all pass)
- `npm run check` (typecheck and unit tests) and `npm run build` pass. Quote the real result. Never claim a pass that was not run.
- CI (`Foundation CI`, job `verify`) is green on the PR.
- New behavior has a test, or the PR explains why it cannot be unit-tested.
- Any change to the 3D preview is checked in a real browser with WebGL on AND with WebGL disabled (for example Chrome with `--disable-3d-apis`). The workspace must never go blank. Show the fallback panel instead.
- The preview works offline: no runtime requests to CDNs, font hosts or third-party APIs. Bundle assets locally.

## Dependencies and lockfile
- `package-lock.json` is committed and is the source of truth. Install with `npm ci`. Run `npm install <package>` only when intentionally changing dependencies, and commit the updated lockfile in the same PR. Until the lockfile lands (M0 release gate, issue #2), `npm install` is the temporary fallback.
- Never hand-edit the lockfile. Never commit `node_modules/`, `dist/`, or `.env*` files other than `.env.example`.
- Upgrade `three`, `@react-three/fiber` and `@react-three/drei` together and re-verify in a browser, including the WebGL-disabled path.
- Every new dependency needs the acceptance test it enables (see discipline rule 2).

## Security and repository protections
- Never commit secrets, tokens, API keys, OBS WebSocket credentials, webcam frames or recordings. If a scanner blocks a push, remove the secret from the commit. Do not bypass the block.
- Do not weaken repository protections: the branch ruleset, Actions permissions, required checks, Dependabot or secret scanning. Ask the owner first.

## First gated deliverable
Live HAI Verse Helmet with a verified GLB, calibrated 4x4 face transform, aligned webcam, and an OBS-composited test recording. The current procedural helmet is ONLY a graphics prototype.

## Definition of done
- Code checked in, reproducible dependency lockfile, clean install/build/tests.
- Demo behavior matches labels; no hidden simulated connectivity.
- Measured tracking stability and capture performance on Windows 11 hardware.
- Functional livestream AND recording, separately and simultaneously, verified with saved files.
- Security review for QR commands and OBS control.
- Test reports retained with versions, hardware, source assets and reproduction steps.
