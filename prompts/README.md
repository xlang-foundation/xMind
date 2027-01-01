# Native agent instructions

These Markdown files ship inside the native executable. Changing a listed file triggers CMake configuration on the next build. A running backend keeps the prompts it was built with.

- **core** defines the default assistant identity.
- **goals** tells the model how to interpret follow-ups using the admitted conversation.
- **coding** covers workspace tools and coding workflows.
- **context** explains retained history, incomplete observations and evidence.
- **tools** describes process, browser and task scheduling interfaces.
- **protocols** defines provider wire formats.
- **recovery** explains what the model may correct after a rejected reply.

Add each file to `manifest.cmake` without its extension. Use a unique base name across folders. Reference it as `@xm_name@` in the relevant header template under `Native/src` (`session_prompts.hpp.in`, `context_prompts.hpp.in` or `browser_prompts.hpp.in`). Keep significant separators in the header template for trimmed fragments. The goals and protocols folders preserve boundary whitespace. Rebuild and run `native_chat_context_contract` after changes.

C++ chooses instructions from structured state such as tool availability, message roles and validated outcomes. Leave interpretation of natural language to the model. Do not insert conversation content, tool output, credentials or workspace files into a trusted template. Keep permission checks, schema validation and execution limits in the native runtime.
