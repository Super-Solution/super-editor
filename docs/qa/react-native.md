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

The outstanding platform checks are iOS runtime, a bare React Native
consumer, CJK IME composition, and a complete TalkBack and VoiceOver
walkthrough. Windows/POSIX and independent Word-reader tests depend on
locally available tools and permissions.
