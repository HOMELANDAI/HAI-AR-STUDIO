# HAI ARcore - Persistent Cloud Anchors Codelab Source Analysis

**Review date:** 2026-11-29  
**Source:** Google Codelabs, [ARCore Cloud Anchors with Persistent Cloud Anchors](https://codelabs.developers.google.com/codelabs/arcore-cloud-anchors)  
**Upstream sample:** [google-ar/codelab-cloud-anchors](https://github.com/google-ar/codelab-cloud-anchors) (archived; repository redirects from historical googlecodelabs name)  
**Target:** Native Android Java; ARCore sample **1.23.0**, `minSdkVersion 26`, `targetSdkVersion 29`; Firebase Realtime Database sample **19.6.0**.  
**Knowledge base:** HAI ARcore -> **SK-015** (Host/Resolve Shared Cloud Anchors); **SK-016** (Cloud Authorization and Deployment).  
**Evidence:** User-provided codelab excerpt; original codelab page; inspected upstream `part2`, `part3`, `part4`, `StorageManager.java`, `FirebaseManager.java`, and `build.gradle`; current Google developer API reference. **No Android build, credentialed API call, or hardware test performed.**

## Scope and architectural boundary

This document is a **SOURCE ANALYSIS and candidate canonical-KB delta**, not application runtime code. It does **not** authorize adding the Android ARCore library to HAI AR Studio's browser-first React/Three.js/MediaPipe/OBS runtime. Native Android Cloud Anchors may become a future independently tested mobile provider, but must not silently replace WebXR, MediaPipe or OBS services.

**Capability:** make locally tracked anchors resolvable across Android AR sessions/devices by storing and distributing the cloud-generated identifier. A Cloud Anchor supplies a shared spatial frame, **not** the 3D scene assets, permissions, synchronized collaboration state, or user identity.

## Original source's reproducible steps (historical sample)

### 1. Prepare

1. Connect one ARCore-compatible Android device with USB debugging; verify via `adb devices`.
2. Open the sample `work` module in Android Studio. Legacy project has `helpers`, `part1` through `part4`, and `work` modules.
3. Permit camera use. Detect a plane, tap to create a local anchor, confirm visible Android figure stays at place, and use CLEAR to detach it.
4. In `AndroidManifest.xml`, declare `android.permission.INTERNET` alongside camera permission.
5. Enable Google Cloud **ARCore API**. For persistent TTL over one day, use keyless/OAuth authorization; the codelab illustrates an **Android OAuth client** tied to package `com.google.ar.core.codelab.cloudanchor` and the app signing certificate SHA-1 obtained from Gradle `signingReport`. Debug signing fingerprint is not a release signature.

### 2. Host asynchronously

Configure the native Android AR session before hosting:

```java
Config config = new Config(session);
config.setCloudAnchorMode(Config.CloudAnchorMode.ENABLED);
session.configure(config);
```

After a successful hit-test has produced the local `currentAnchor`, the historical sample invokes:

```java
future = session.hostCloudAnchorAsync(currentAnchor, 300, this::onHostComplete);
```

The `300` is **ttlDays** (300 days), **not seconds**. This requires appropriate persistent/keyless authorization and must be verified for the selected SDK, credentials and deployment. Callback parameters are `String cloudAnchorId` and `CloudAnchorState cloudState`. Store the callback-provided ID **only after SUCCESS**, not the local anchor reference. Google recommends capturing the area from multiple viewpoints and assessing feature-map quality; no measurement is given in this codelab.

### 3. Local lookup via SharedPreferences

`StorageManager.nextShortCode(activity)` allocates a human-readable integer. `storeUsingShortCode(activity, shortCode, cloudAnchorId)` maps it to the long cloud ID on that device. `getCloudAnchorId(activity, shortCode)` retrieves it across application restarts. These integers are **application lookup keys**, not Cloud Anchor IDs and not user authentication.

**Confirmed upstream bug** in `part3/.../CloudAnchorFragment.java` (inside `onHostComplete`):

```java
storageManager.storeUsingShortCode(getActivity(), shortCode, anchor.getCloudAnchorId());
```

`anchor` is undefined in that callback. Moreover, current ARCore `Anchor.getCloudAnchorId()` is deprecated and returns empty for anchors hosted through async methods. Correct fragment:

```java
storageManager.storeUsingShortCode(getActivity(), shortCode, cloudAnchorId);
```

This is a verified source-code correction, **not** a compiled application fix.

### 4. Resolve and clean up

With a code obtained from storage, the sample uses:

```java
String cloudAnchorId = storageManager.getCloudAnchorId(getActivity(), shortCode);
future = session.resolveCloudAnchorAsync(
    cloudAnchorId,
    (anchor, cloudState) -> onResolveComplete(anchor, cloudState, shortCode));
```

Gate resolution on a valid nonempty ID, enabled cloud session, camera permission, network, and the original physical environment. Only a SUCCESS result may replace `currentAnchor` and drive world-anchored rendering. On CLEAR, call `currentAnchor.detach()`, clear the reference, and cancel/remove an in-flight `Future`. A robust production implementation must additionally guard delayed callbacks and Fragment lifecycle after a cancellation or screen exit.

### 5. Shared lookup via Firebase

`part4` replaces `StorageManager` with `FirebaseManager`. `nextShortCode()` executes a Realtime Database transaction on `next_short_code` to allocate integers atomically. `storeUsingShortCode()` writes `anchor;<code>` -> Cloud Anchor ID, and `getCloudAnchorId()` reads that mapping for another device.

**Security:** The original codelab instructs a Firebase test-mode database with permissive rules. **Never copy world-readable/world-writable test rules into production**. Add Firebase Authentication, authorization rules, tenant/session scoping, expiry and rate controls as appropriate. Firebase Cloud ID records do **not** confer authorization or protect 3D assets. Review Google's Realtime Database security rules and test mode guidance.

**Upstream correctness risks:**

- `FirebaseManager.getCloudAnchorId()` calls `String.valueOf(dataSnapshot.getValue())`. If the snapshot is missing, this produces the nonempty literal `"null"`. Treat a missing snapshot as `null` instead; reject `"null"` when reading older data.
- `storeUsingShortCode()` calls `setValue` without awaiting write completion; the sample displays a short code immediately. A resolver on a second device may race the write, and failed writes are not surfaced. Production should acknowledge a code only after persistence is confirmed.
- The published tutorial has duplicated section text and a garbled copy of the `onResolveButtonPressed()` snippet in user-provided pasted text. The archived `part3`/`part4` sources use `dialog.show(getActivity().getSupportFragmentManager(), "Resolve");`; use code source for the method, not damaged paste formatting.

## Decision rules

| Condition | Action |
|---|---|
| Need anchor beyond one day | Select platform-appropriate keyless auth; API-key-backed anchors max one day |
| Cloud host state is not SUCCESS | Do not persist or share a candidate ID |
| Resolver does not recognize room | Move through original scene viewpoints, improve lighting and check environment changes |
| Device must revisit after force-stop | Keep short-code -> ID in SharedPreferences or authorized backend; verify nonexpired TTL |
| Users on different devices must retrieve same ID | Use authorized shared backend (Firebase is one option), not device-local SharedPreferences |
| User presses CLEAR during host/resolve | Cancel future, detach anchor, guard stale callbacks |
| Firebase node does not exist | Return not-found; do not pass `"null"` to ARCore |
| Host success but model absent on other client | Load and bind separate asset/scene metadata relative to resolved pose |
| Need desktop AR helmet | Use MediaPipe + Three.js; **do not** add native Android ARCore to Windows runtime |

## Failure modes and diagnostic checks

| Symptom | Test | Correction |
|---|---|---|
| `ERROR_NOT_AUTHORIZED` | ARCore API enablement, OAuth package/signing SHA-1, TTL/auth method | Repair platform-matched authorization |
| Host succeeded, but short code unknown on other device | Firebase write completion and security rules | Persist result with write acknowledgment; authenticate clients |
| Resolving a code yields not found | Missing/expired ID, wrong database or literal `"null"` | Validate storage value and anchor TTL |
| Anchor not spatially recovered | Compare observed visual area with host scene; inspect tracking/light | Reobserve original place with better viewpoint coverage |
| Local anchor disappears after restart | Is the ID actually in persistent storage? | Add retrieval layer; local anchors alone do not persist |
| Stale anchor after CLEAR | Pending Future and callback lifecycle | Cancel/detach, ignore late callbacks, clean UI |
| Build fails on modern Android | Historical ARCore 1.23.0, target 29, old Gradle/Firebase/plugin versions and dynamic `play-services-auth:16+` | Port deliberately to pinned modern SDK/dependency versions and compile on target Android |

## Additive canonical-KB proposals (no duplicate skills)

Maintain SK-015 and SK-016 IDs. Existing units on cloud mode, host/resolve, mapping quality, TTL, auth and cloud-ID-vs-content **remain valid**; do not recreate them.

| Update | Capability delta | Target |
|---|---|---|
| EXPAND | Async `hostCloudAnchorAsync(anchor, 300, callback)` example; clarify `ttlDays` | SK-015/KU-075, KU-077 |
| METHOD | Local short-code lookup via Android SharedPreferences | SK-015 |
| METHOD | Shared short-code lookup via Firebase with atomic transaction allocation | SK-015 |
| CORRECT | Async callback ID replaces invalid `anchor.getCloudAnchorId()` in historical Part 3 | SK-015 |
| TROUBLESHOOT | Missing Firebase snapshot can generate `"null"`; storage write race | SK-015 |
| EXPAND | CLEAR cancellation/detach and UI state flow | SK-015 |
| VALIDATE | Same-device restart test and cross-device spatial resolve test | SK-015 |
| EXPAND | Android OAuth client package and debug SHA-1 `signingReport` example | SK-016 |
| WARNING | Firebase test rules are not an acceptable production access policy | SK-016 |
| VERSION | Historical ARCore 1.23.0 / Android target 29 / database 19.6.0; archived repository | SK-015, SK-016 |

Candidate source identifier is **S130**, subject to conflict-free allocation in the canonical source registry. Do not claim these proposed entries have been integrated into the packaged HAI ARcore skill references: they require an explicit registry update and validation.

## Acceptance matrix (NOT executed)

1. Android app builds with selected pinned SDK and clean dependency graph.
2. Host with correctly configured keyless OAuth and 300-day TTL on a supported physical device; record returned Cloud Anchor ID.
3. CLEAR, resolve through locally saved short code, validate pose from varied viewpoints.
4. Force-stop and reopen app; resolve the same unexpired ID.
5. Authenticate a second device; read committed shared mapping, resolve at physical site and verify virtual alignment.
6. Input nonexistent short code, revoked Firebase access, no network, and expired/invalid ID; verify distinct and safe errors.
7. Cancel host/resolve while navigating away; ensure no delayed callback restores a stale scene.
8. Verify Firebase rules deny unauthenticated access and unrelated users' anchor records.
9. Confirm that scene assets/relative transforms are stored independently from Cloud Anchor IDs.

**Runtime status:** no Android SDK compilation, Firebase setup, Cloud operation, camera test, or multiuser device test was performed.

## Sources and provenance

- User-provided Google Cloud Anchors codelab excerpt (Sections 1-5, supplied 2026-11-29).
- Google codelab: https://codelabs.developers.google.com/codelabs/arcore-cloud-anchors
- Archived Java sample: https://github.com/google-ar/codelab-cloud-anchors
- Part 3: https://github.com/google-ar/codelab-cloud-anchors/blob/master/part3/src/main/java/com/google/ar/core/codelab/cloudanchor/CloudAnchorFragment.java
- Part 4: https://github.com/google-ar/codelab-cloud-anchors/blob/master/part4/src/main/java/com/google/ar/core/codelab/cloudanchor/CloudAnchorFragment.java
- Firebase Manager: https://github.com/google-ar/codelab-cloud-anchors/blob/master/helpers/src/main/java/com/google/ar/core/codelab/cloudanchor/helpers/FirebaseManager.java
- Google Android Cloud Anchor guide: https://developers.google.com/ar/develop/java/cloud-anchors/developer-guide
- Google Java Session API: https://developers.google.com/ar/reference/java/com/google/ar/core/Session
- Google Anchor API: https://developers.google.com/ar/reference/java/com/google/ar/core/Anchor
- Firebase Realtime Database: https://firebase.google.com/docs/database/android/start

## Unresolved research targets

- Pin the current compatible Android Gradle/ARCore/Firebase stack and compile a modernized replacement of the historical codelab.
- Design/verify authenticated Firebase rules, access scope, TTL expiry propagation, persistence acknowledgment, and failed-network recovery.
- Test positional revisit accuracy under moved furniture, light variation, device rotation and one-/two-device conditions.
- Evaluate if an independent native Android spatial installation app is actually required for HAI's production roadmap before adding any mobile adapter.
