# Native camera-host status

Copied the three exact files from the independent Kinect probe branch at 4f96ea9a4367cc54704c44a7a73c309c5014027e for Codex's consolidated handoff. Portable C++17 contract tests only; configure with HAI_WITH_KINECT=OFF. Enabling Kinect requires implementing src/probe.cpp and installing pinned Windows x64 Sensor SDK 1.4.2. No native capture, device, or body tracking pass is claimed. Do not add native dependencies to npm. Keep hardware evidence separate from unit tests. See docs/codex/BUILD_HANDOFF.md.
