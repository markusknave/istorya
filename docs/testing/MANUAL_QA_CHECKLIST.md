# Manual QA checklist

Automated checks cover the Rust core, sync host/client, frontend build, browser
flows, and the headless Docker Android 13 (API 33) emulator. The emulator pass on
2026-12-26 covered onboarding, editing, wiki, map, graph, reader, real-payload QR
camera pairing, download, push, pull, conflict review, conflict-copy hiding, and
scanner cancel. This list keeps the checks that still need a physical Android
device, a real camera, or per-desktop-OS packaging.

Record the operating system, Istorya version, device model, Android version,
WebView version, and desktop host address for each run.

## Emulator tablet evidence recorded

On 2026-12-28, the Docker Android 13 (API 33) x86_64 emulator ran at 1600 x 2560
pixels and 240 dpi. Touch input completed onboarding, created a project, applied
the City map template, and drew a river feature at stylus pressure 0.9; the
stored pressure value was 90.

## Physical Android evidence recorded

On 2026-12-26, a physical Android device running the signed test-release APK
completed real-camera QR pairing with the Windows desktop host and automatic
project sync after creating a map in an Android story. The desktop host was
patched to prefer Wi-Fi/Ethernet over VPN adapters and to close the project
database before Windows directory replacement. Keep the remaining physical
checks below open until their own runs are recorded.

## Package and launch

- [ ] Install the universal release APK on a physical Android 7.0 or newer
      device.
- [ ] First launch reaches onboarding without a native crash.
- [ ] Complete onboarding, then reopen the app and confirm the project library
      loads.
- [ ] Rotate the device on the library, editor, settings, and conflict review
      screens. Confirm no control is clipped or hidden behind system bars.
- [ ] Run the same checks on an Android tablet, including the wider layout.
- [ ] Install the desktop package on Windows, Linux, and macOS, then confirm
      Settings opens and the device sync host reports running.

## QR camera pairing

- [ ] Desktop: Settings, Device sync, confirm all projects are shared by default,
      and select Start pairing. Confirm the QR code and pairing link appear.
- [ ] Android: Settings, Desktop sync, Scan QR code. Grant camera permission.
- [x] Scan the desktop QR code. Confirm the device pairs, downloads every
      desktop project, and publishes any local Android projects to the desktop.
      (Passed on the Docker emulator with an imagefile camera and on a physical
      Android device on 2026-12-26.)
- [x] Edit a downloaded project on Android and on the desktop separately. Confirm
      automatic sync pushes and pulls changes on both sides without manual
      project selection. (Physical Android and Windows host verified on
      2026-12-26, including creating a map on Android and syncing it.)
- [ ] Deny camera permission. Confirm the error explains how to paste the
      pairing link instead.
- [ ] Pair a second device while the first stays paired. Confirm both appear in
      Paired devices and both can download a project.
- [ ] Revoke one device. Confirm its next request fails and the other device
      still works.
- [ ] Unpair the Android device. Confirm server, token, and linked-project state
      clear while local projects remain.

## Pairing link fallback

- [ ] Copy the pairing link from desktop and paste it into Android.
- [ ] Pair with an expired link. Confirm the error is clear.
- [ ] Change one character in the certificate or fingerprint. Confirm pairing
      is refused.
- [ ] Pair over Wi-Fi with the phone and desktop on the same network but with
      the desktop firewall closed. Confirm the failure is understandable and
      does not corrupt local state.

## Project transfer

- [ ] Share a project on desktop, then download it on Android. Confirm it appears
      in the Android library with the expected title, chapters, wiki entries,
      maps, and word count.
- [ ] Link an existing Android project with the same identity using Pull or
      Push. Confirm an identity mismatch is refused.
- [ ] Pull while the project is open. Confirm the error asks to close it first.
- [ ] Push while the project is open. Confirm the desktop copy updates without
      corrupting the open editor.

## Sync and reconnect

- [ ] Edit on Android offline, reconnect, and confirm the edit reaches desktop.
- [ ] Edit on desktop, then press Sync now on Android. Confirm the local project
      updates and keeps a pre-sync backup.
- [ ] Relaunch Android after both sides are in sync. Confirm automatic sync does
      not create a conflict.
- [ ] Turn Wi-Fi off and on while the app is open. Confirm reconnect sync runs.
- [ ] Leave the app open beyond five minutes with changes on both sides, then
      confirm the next interval produces the expected sync or conflict result.
- [ ] Kill the desktop app during a bundle transfer. Confirm Android reports an
      error and its local project remains readable.

## Conflict review

- [ ] Change the same chapter on both devices without syncing. Sync and confirm
      a conflict banner appears with one Review conflict action.
- [ ] Confirm the conflict copy is hidden from the normal project list. (Passed
      on the Docker emulator on 2026-12-26.)
- [ ] Compare a chapter and a scene with different text. Confirm both panes show
      the correct copy.
- [ ] Use local, save and remove the conflict copy. Confirm local text, word
      count, and search index reflect the choice.
- [ ] Use desktop, save and remove the copy. Confirm the desktop text reaches
      the local project.
- [ ] Edit a merged result and save. Confirm exact line endings and Markdown
      survive.
- [ ] Save and keep the copy. Confirm the banner remains and a second review can
      reopen the same copy.
- [ ] Confirm a resolution record exists under
      `.istorya/conflict-resolutions/`.
- [ ] Add a chapter on one side and delete a scene on the other. Confirm the
      review reports one-sided documents and does not silently drop them.
- [ ] Open a resolution from the project while another project is open. Confirm
      the command refuses until the open project closes.

## Data safety

- [ ] Inspect the Android app-private settings and host store permissions on a
      rooted test device. Confirm `0600` where the platform enforces Unix modes.
- [ ] Confirm no project content, device token, or certificate is written outside
      the app config, app project root, or the project's `.istorya` folder.
- [ ] Restore a pre-sync backup and a conflict resolution record on a copy of the
      project. Confirm the original remains unchanged until explicitly replaced.

## Release

- [ ] Check the signed APK on a physical device with a production-like keystore,
      or confirm the GitHub Release uses the documented signing process.
- [ ] Check desktop release artifacts on all three desktop platforms.
- [x] Verify the changelog, version, NOTICE, and license files match the release.
      (Checked for `v0.1.0` on 2026-12-31: all three version files report
      `0.1.0`; changelog and release notes match; `LICENSE` and `NOTICE` are
      present.)
- [x] Verify no test certificate, host token, or scratch project is present in
      the repository or release assets. (Checked for `v0.1.0` on 2026-12-31:
      release assets contain only installers, updater signatures,
      `latest.json`, and `SHA256SUMS`; no tracked keystore, token, or scratch
      project files were found.)

## Automated release checks recorded

The `v0.1.0` release workflow run `52339487457` passed release preflight,
Windows, Linux, and combined macOS builds, signature verification for all 11
updater entries, release publication, and the rolling `updater-stable` manifest.
The CI run for commit `32c893e` passed run `52345830428`, including the
`macos-15-intel` desktop shell check.
