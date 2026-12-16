# Syntax review in Edge on macOS, 2026-12-16

In the existing Vue benchmark, open the saved run in Activity and expand the file review. Compare the before and after snapshots with TypeScript createSourceFile using ScriptTarget.Latest and inspect parseDiagnostics. The provider was CantorServe with gpt-oss-120b-4080x2 and default permissions.

* Run `34890f9dcea644edaf93faa64fed9d44` proposed an invalid registry declaration. Edge showed a new TypeScript syntax error at line 208, column 49 and identified the missing initializer. TypeScript also returned TS1005. The original parsed.
* Run `f724bbac738b45558a2247a55c6f446e` requested a corrected assignment with feature detection and a guard against a missing dependency or zero count. While approval was pending, Edge showed the syntax pass and explained that types and behavior were unchecked. TypeScript parsed both snapshots. The proposed callback skipped the decrement at zero but could still delete the entry. Deny cancelled the run. Neither edit was applied. The tracked Vue file digest remained `26bc7a232ffdef5906f0357e3c7a50dce86dd7adf03c09139e14450a33fb9c71`. The GC test remains unresolved.

The bundled Babel parser checks JS, JSX, TS and TSX snapshots without running workspace code. Review skips combined snapshots above 262144 UTF-16 code units. Diagnostics are advisory. Development hosts without the bundle report the missing parser.

The first focused test failed before implementation. The focused rerun passed. Trial 825 ran Node tests serially over extensions/vscode/tests/*.test.js and views/browser/tests/*.test.cjs with prebuilt browser assets and the native fixture. All 990 working-tree tests passed with matching before and after hashes. Browser and four external macOS and Linux packages included the generated review asset. The live asset SHA-256 was `6419bf6addd52c325f074d6cb6fd440d937f3105bdb47a187153d380f2660938`.

The inventory check initially failed on the new build helper. After adding it and tracking the parser and license in CI, both tests in Tools/view-contract-inventory.test.mjs passed. Counting staged test registrations gave 696 extension and 248 browser cases. The local run also included 39 native route cases and seven unstaged cases. Installed VS Code, Windows and isolated CI runs remain unverified.
