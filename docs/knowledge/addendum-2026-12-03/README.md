# HAI KNOWLEDGE | AR Studio engineering addendum

Date: 2026-12-03. Status: source ingestion and proposed engineering decisions; not a runtime implementation.

## Scope
Windows 11, browser-first React/TypeScript/Three.js, MediaPipe, optional Azure Kinect native bridge, OBS. Native ARCore, WebXR, Unity and Niantic Spatial are optional independent runtimes. No new SDK is required by this addendum.

## Read in order
1. `MODULAR_PROVIDER_ARCHITECTURE.md` - provider boundaries, lifecycle, timing, backpressure and security.
2. `SPATIAL_CALIBRATION_ALIGNMENT.md` - transforms, camera models, registration and calibration.
3. `ACCEPTANCE_TESTS.md` - proposed tests and benchmark evidence requirements.
4. `SOURCE_AND_INTEGRATION_LEDGER.md` - provenance, corrections, deduplication and research queue.

## Integration status
The accessible installed HAI ARcore catalog is v1.7 (25 skills, 213 units, 130 sources); the earlier handoff reports v1.9 (26/267/150), whose complete registry is not available here. This is a merge-ready addendum, not a replacement skill archive, and does not invent new global SK/KU/source IDs or totals. Local MA/SC labels are stable within this addendum only. Reconcile the complete latest registry and run its validator before publishing a new canonical version. No GitHub changes were made; the current repository architecture described by the supplied research was not independently inspected in this operation.

## Proposed Codex placement
- Architecture document / ADR: provider contracts, coordinate boundaries, failure policy.
- Tracking engine specification: normalized tracking samples and calibration identifiers.
- Kinect integration specification: calibration and time mapping.
- Acceptance test specification: synthetic tests first, then hardware and recorded output.

Adopt these as proposed build requirements after repository reconciliation. Never imply that documentation is code or that a passed structural check proves hardware performance.
