# Application hosting · v1

[Approved descriptors](platform/catalog.json) must match the [closed schema](platform/APPLICATION-MANIFEST-SCHEMA.json) exactly. The host pins the schema digest. Adding a release requires reviewed constants, fixed build and launch adapters, license review and behavioral tests. No manifest command or general network proxy exists.

| State or action | Observable requirement |
|---|---|
| Catalog / registration | Only approved IDs. Register writes membership. |
| Install / recover | Verify bundle, commit, dependency lock, vendored runtime and generated metadata. Build offline in staging, hash every served asset and select a verified slot atomically. |
| Start / restart | Bind the dedicated loopback listener exclusively. Fail on an occupied port. Verify installed bytes, ownership and version. Close connections per response across listener changes. |
| Running / degraded | Sample HTTP and disk health on request. A bad asset blocks serving and degrades the observed state. |
| Open | Verify the expected entry page in a separate, restricted Chrome profile. Exercise real academic behavior separately. |
| Stop / Quit | Close the owned browser and listener. Quit also ends the bridge and its terminal sessions. |
| Failed | Recheck status. Preserve previous selection after failed rebuild. Check supply before retrying. |

The static server exposes only allowlisted assets. No source directory, approval endpoint or shell is served on the application origin. The synthetic fixture shares these adapter boundaries but uses a bundled HTML input. It demonstrates static hosting only.
