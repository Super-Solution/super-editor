# React Native QA

2026-12-07 (UTC+8). The packed Expo example uses an in-memory report with
one anchored comment, one suggested change and two linked fields.

| Check | Result |
| --- | --- |
| Package and consumer | `npm run release:check` verified all eleven archives, licenses and exports and ran the independent ESM, HTTP, MCP, React SSR, declaration and CLI smoke. The standalone Expo consumer installed local tarballs and passed TypeScript. |
| Reader and editor | Focused checks covered the reader, annotations, fields, suggestions, Unicode edits, guarded updates, linked fields, undo, and operation without a global `structuredClone`. |
| Native card | The Editor document renderer was type-checked against the Protocol #18 renderer contract. |
| Hermes | Android and iOS Metro exported a bundle using the packed native library and packed Core. |
| Android API 37 x86_64 | Opened the anchored comment, accepted a suggestion, saved and undid a paragraph edit, and filled two linked fields in one update. |
| Existing regression suite | The package metadata and the two existing performance cases that failed during concurrent builds passed on focused retries. The 3,000-block DOCX case completed in 1.42 seconds on an isolated rerun. Thirteen existing host and tool-dependent cases were skipped. |

The native acceptance APK was a Hermes release variant with local signing
and R8 disabled for the Windows test host. APK SHA-256
`8a81fe017dfa26d4cbddea5818b896e34829d0626938fcfef9b0183b16d73454`.

Use [the example](../../examples/react-native/README.md) to reproduce the
native checks. From the reader, open the comment and accept the suggestion.
Open Edit report, edit the summary and use Undo. Fill Owner and confirm the
same value appears under Reporting owner.

The outstanding platform checks are iOS runtime, native CJK IME composition,
and a complete TalkBack and VoiceOver walkthrough. Windows/POSIX and
independent Word-reader tests depend on locally available tools and permissions.

## Review follow-up

The native sheet keeps an open annotation selected by ID when its quote moves
or becomes orphaned. Field writes check the field and its linked group inside
the serialized transaction. A stale draft now reports a conflict and leaves
the latest field values intact. Native inputs commit the text received in the
end-edit event after composition finishes.

- Eleven native reader and editor cases passed, including the annotation and
  queued field regressions. Chromium passed 29 tests, including the existing
  Web IME and axe cases.
- The full suite passed 628 cases and recorded 13 existing environment skips.
  The 3,000-block DOCX test exceeded its five-second budget during concurrent
  builds and passed an isolated replay in 3.33 seconds with the same budget.
- The final `npm run release:check` passed the eleven package archives and the
  independent consumer checks.

| Packed artifact | SHA-256 |
| --- | --- |
| `supersolutions-super-editor-core-0.13.0.tgz` | `96aff4caff9460de6559c834ea803530a89017cfa87aaace2330a9c00197b405` |
| `supersolutions-super-editor-react-native-0.13.0.tgz` | `6da9e2bf0e4e85920f911283e6501a668f9ee2f4c0b5b7544688b8007dba90a4` |

The final archives also passed Android and iOS Hermes export in Expo SDK 58.
The Android API 37 x86_64 emulator used the previous local release host with
the updated Hermes bundle and a QA signature. APK SHA-256
`ab711931f46f65dce5eb816d1214f0dca609865d261de23677d68620a6fb0a38`.
The emulator opened an anchored comment, accepted a suggestion, saved and undid
a paragraph edit, and updated both linked fields after entering Owner.
The reader and Edit report remained reachable at 1.6 system font scale.

A bare React Native 0.88.1 app with no Expo dependency also built a Hermes
release APK, installed, and opened the report and editing entry point. APK
SHA-256 `446c8182fce2eee26dabc09a5df3943137a63c8420904395c35a98b090432616`.
