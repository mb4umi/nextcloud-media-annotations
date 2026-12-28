# App Store listing

Prepared 2026-12-28T17:49:00+01:00 for 0.9.14 from `b87d195` with local release changes. The package declares Nextcloud 33–35. The Light CI profile covers 33 and 34. Keep the Viewer limitation for NC35 visible until resolved.

- [Certificate request #1674](https://github.com/nextcloud/app-certificate-requests/pull/1674) covers the app ID `mediaannotations`.
- Check the metadata with the current [Store schema](https://apps.nextcloud.com/schema/apps/info.xsd) before signing. Download the XSD and run `xmllint --noout --schema info.xsd appinfo/info.xml`.
- The two [screenshots](screenshots/) show the local NC34.0.4 Viewer with original demo media and simulated comments and review state. They are hosted outside the runtime archive. Verify both public PNG links and the documentation links after pushing.
- The production build excludes the injected Node Buffer global previously pulled in by the unused SAX stream adapter. The SDK test exercises browser SVG validation.
- Follow [RELEASE.md](RELEASE.md) for CI evidence, registration and signing. Submit the public URL of the signed archive and its detached signature. Verify the download against the signed file before submission.

An App Store listing does not automatically confer Nextcloud's “official” or “approved” status. See the [Store guidelines](https://docs.nextcloud.com/server/stable/developer_manual/app_publishing_maintenance/publishing.html) and [metadata specification](https://nextcloudappstore.readthedocs.io/en/stable/developer.html).
