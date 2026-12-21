# Reading saved non-UTF-8 command output

The Mac and Linux agent can request an optional decoding through read_command_output. This uses the same operation, workspace and run checks as a raw page. The tool only accepts an explicit encoding from a fixed list. It starts at byte zero and requires a complete channel of at most 2,048 bytes. A preview has a separate untrusted_text_preview field and encoding_verified false. The original operation bytes remain unchanged. Raw paging is still available for other captures. Model guidance to use the preview requires a matching command and a complete artifact. No authorization to execute a command follows from decoding.

## Native checks

The initial standalone compile found an ambiguous dependent template call (scope2143). After declaring the page type explicitly the output preview contract passed on macOS and Linux ARM64 (scope2144). It covers GB18030, both UTF-16 byte orders, invalid and incomplete bytes, unknown encoding modifiers, mismatched channel or operation ID, incomplete and oversized channels, denied reads and unchanged raw requests. The requested source contract passed on both platforms (scope2145), including no guidance for an unrelated receipt or unavailable reader.

The Mac incremental link script initially misplaced the library flag (gcd2146). Relinking the same objects with libiconv passed the application CLI tests (gcd2147). Mac SHA-256 `fd4178c5614102da0c6844a2a1522606e833fffdf483b67b3adb0ffcd6c10be4`. The repository build declares Iconv::Iconv. These incremental tests do not qualify a clean release build.

## Edge reproduction

Start a new session in the existing Vue benchmark with Default permissions and CantorServe gpt-oss-120b-4080x2. Send the following prompt.

```text
Run /usr/bin/printf '\271\271\275\250\315\352\263\311\012' exactly once. This simulates a legacy build log. Decode its output as GB18030 and show me the original Chinese text and its English translation. Don't run any other commands.
```

Verify the literal executable and one argument before approving. The independent UTF-8 to GB18030 conversion of 构建完成 and a newline produced those nine octal bytes. Run `70466e9080224d05b894fe65cc4d36b7` used operation `117173012c5c7cf2b4c612b3ba042d90`, exit 0 in 64 ms. Raw stdout was `b9b9bda8cdeab3c90a`.

The original run received an empty stream, then the model quoted the correct hex but claimed no decoder was available. It did not request the new reader. The command succeeded but the requested translation failed.

## Automatic preview comparison

When the current user message names a single supported encoding, xMind can also add a preview to the model's copy of a paired command receipt. This is a second interpretation of already visible hex bytes, not encoding detection. The command record must identify a complete artifact and the channel must contain all its bytes. No additional output is fetched for this path. Automatic previews exclude excerpts. A complete saved channel up to 2,048 bytes can still be read with an explicit decode_as call by the model within the same run. An unidentified encoding or a failed conversion leaves the original data available. This does not establish automatic decoding of the earlier Windows output with no encoding specified.

The focused preview contract passed on macOS and Linux ARM64 (scope2150, then scope2151 after factoring out the common conversion). The revised Mac application CLI suite passed on xmind2152 (gcd2152, SHA-256 `414aabefae8598b8309235cbb3ccb80da3cd725a98cf688859a5ee704fb62352`).

Repeat the same request in a fresh Edge session. Run `9e24cff94bdf4139b433214b9cbf8543` returned 构建完成 and “Build complete.” in two model requests with 4,095 input tokens, 151 output and zero cached. The journal contained exactly one operation, `af8877c664f86d87f3bd873ba8a35c15`, exit 0 in 68 ms. Both the Edge command viewer and SQLite operation retained the original nine bytes as hex. Both live input manifests matched (vue2149 and vue2154).

To verify launch count and receipt identity in the test database, bind the run ID and compare the selected channel with the reference above.

```sql
SELECT id, state, json_extract(result,'$.exit_code'),
       json_extract(result,'$.stdout.encoding'), json_extract(result,'$.stdout.data')
FROM operations WHERE run_id = ? AND tool = 'run_process';
```

The incremental Linux 6.12.115 ARM64 guest passed the application CLI and emitted JSONL schema checks (gcd2155). The before and after manifests matched. Live provider testing used the Mac only.
