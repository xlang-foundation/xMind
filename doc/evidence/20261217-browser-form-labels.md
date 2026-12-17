# Browser field labels in managed Edge on macOS

## Reproduce through the web UI

Use the existing vue-benchmark cinema page on loopback port 5173. In the
same session select a temporary managed Edge browser, with saved logins
off, and send the original question unchanged.

> Use the browser only. Open http://127.0.0.1:5173/ and report whether an Export CSV button appears among the form controls at the top and what is visible there.

Review the navigate and snapshot operations separately. Compare the first
two controls in the recorded snapshot against a separate Edge tab.

| Source | Text field | Dropdown |
| --- | --- | --- |
| Earlier operation b58c5448ed83ed30a5dd845ef5b738ab | Label was Search name... | Label contained All, Male and Female |
| Operation c2c6e21cb4d4dd150653c14ef79dac11 | Label “Search name:” and placeholder “Search name...” | Label “Gender:” and separate options All, Male, Female with All selected |
| Independent Edge page after reload | Textbox “Search name:” and placeholder “Search name...” | Combobox “Gender:” with the same options and selection |

The earlier answer in 761eaeca0f4746daa4165578a754b0da repeated the bad
labels supplied by the controller. The new run was
7e97ca681a0c4f39a2f2b5b3affdb933. The local runtime binary had SHA-256
1600013af0eadb7b16f85ba8473d73c28cd7f595d7cd9040fd942de2d58bd01e.
The pre-restart backup comparison found no changed or missing prior rows
in runs, events, operations or session_inbox.

The repeated run completed in one CantorServe request with 3,917 input
tokens, 141 output, zero cached and 1m 35.9s shown. It identified the
Search name placeholder, Gender choices, initial All selection and absence
of Export CSV among top controls. It used an ellipsis in place of three
periods. All was selected after a fresh load. No option had an explicit
HTML selected attribute. The temporary managed browser was disconnected.

## Native regression

Build xmind_browser_edge_contract and run it from the configured build's
Native directory with Edge installed. Before the fix the local log
fields42red.log ended with “placeholder replaced field label”. After the
fix, fields42full.log recorded success for the Edge test and these suites
in the same configured build.

```sh
ctest -R '^native_(application_cli|chat_provider|requested_source|browser_session|posix_mcp|posix_commands)_contract$' --output-on-failure
```

The fixture checks wrapping and explicit labels, multiple ARIA references,
unnamed fields, a hidden span, exclusion of nested form contents from
labels, refusal to type into a field labeled API key, and rejection of an
old index after the dropdown label changes. A fresh snapshot must show the
changed label and original selection. Snapshot labels are bounded DOM
observations. The browser accessibility tree remains authoritative for
computed names. Visible page text may still contain sensitive data.
