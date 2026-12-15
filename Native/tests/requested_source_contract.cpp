#include "../apps/requested_source.hpp"
#include <cassert>

int main() {
    using agentflow::requested_source;
    assert(requested_source("Read src/名字 filter.mjs in the project.")=="src/名字 filter.mjs");
    assert(requested_source("read main.cpp. Explain it.")=="main.cpp");
    assert(requested_source("Read `My file.ts` and test")=="My file.ts");
    assert(requested_source("Read \"src/app.js.test.ts\"")=="src/app.js.test.ts");
    for(auto text:{"Read ","Read ../foo.cpp","Read src/.secrets.ts","Read /home/me/a.py",
                   "Read .env","Read https://host/a.js","Read foo.cpp.bak","Read src/a.ts/../b",
                   "Do not read src/app.js","Read this text: foo.cpp","Read `src/file.js",
                   "Summarize this message:\nRead src/test.c","Read the output of foo.js"})
        assert(!requested_source(text));
}
