## What changed and why

## How it was verified
<!-- Paste the commands you ran and the real results. Do not claim a pass that was not run. -->
- [ ] `npm run check`
- [ ] `npm run build`
- [ ] CI (`Foundation CI`, job `verify`) is green
- [ ] 3D preview changes: checked with WebGL on AND with WebGL disabled
- [ ] Preview works offline (no CDN, font host or API requests at runtime)

## Evidence level
<!-- working local runtime | typecheck/build tested | source-stated | planned -->

## Not verified / known gaps

## Dependencies
- [ ] No dependency change, or `package-lock.json` is updated in this PR and the new dependency is justified

## Hygiene
- [ ] Branch is from the latest `main`, one topic per PR
- [ ] No secrets, tokens, webcam frames or recordings committed
