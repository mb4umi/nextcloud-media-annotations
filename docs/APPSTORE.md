# App Store checklist

Use [RELEASE.md](RELEASE.md) for the complete build, signing, registration and publishing workflow. This file covers listing content only.

- `appinfo/info.xml`: app ID, name, English description, semantic version, `AGPL-3.0-or-later` SPDX license, author/contact, issue tracker and tested compatibility (currently Nextcloud 33 and 34).
- `CHANGELOG.md`: release notes included in the runtime package.
- Add documentation URLs and HTTPS screenshot URLs to the app metadata when preparing the listing. The Store imports metadata from the archive; do not assume portal-only fields or a direct archive upload.
- Screenshots should show timestamped feedback, drawings, guest review and the distinction between done comments and video approval. Recommended working size: 1920×1080; check legibility at smaller widths. Each hosted image must meet the Store's current limits (currently 2 MiB).
- Verify categories `multimedia` and `workflow`, source URL and support links.
- Verify the public release download is reachable and uses the exact signed archive whose detached signature was submitted.

An App Store listing does not automatically confer Nextcloud's “official” or “approved” status. Follow the [Store guidelines](https://docs.nextcloud.com/server/stable/developer_manual/app_publishing_maintenance/publishing.html) and [metadata specification](https://nextcloudappstore.readthedocs.io/en/stable/developer.html).
