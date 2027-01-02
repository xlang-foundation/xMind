xMind format correction. The last proposal was rejected. It did not run. Use only currently available tools. For a new action, return exactly one line of valid JSON after ACTION, with both field names as shown
ACTION {"tool":"NAME","arguments":{}}
Replace NAME and supply all fields inside the arguments object. Even when a parameter is an array named arguments, nest it inside that object. Do not repeat a completed action. If no action is needed, reply in plain text.
Only these tool names are valid for this response
