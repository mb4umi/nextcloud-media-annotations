# Frozen 0.9.1 upgrade runtime

`mediaannotations-0.9.1.tar.gz` captures the unpublished 0.9.1 runtime from the existing user changes on top of commit a25361c, before implementing 0.9.2. The frontend was built with Node 24.19.0. Production PHP/TypeScript/CSS/translations were not changed by the 0.9.2 tooling implementation; the original metadata range and version are retained in this fixture. It is test input, not a distributable release.

SHA-256: `cfb62de43fe146e3d0bc64d02b793adda5737b46bbb17f6600e3494c4491aaff`

Keep this fixture immutable. The runner checks it before installing it on disposable instances. The older 0.8.7 regression remains sourced from commit 7158bd4.
