#include "../apps/requested_source.hpp"
#include "../apps/source_observation.hpp"
#include "../src/cantorserve_actions.hpp"
#ifdef NDEBUG
#undef NDEBUG
#endif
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

    using namespace agentflow;
    const auto search=requested_search("Search lib/源码 for the literal text \"make(value)\". List callers.");
    assert(search&&search->path=="lib/源码"&&search->query=="make(value)");
    assert(requested_search("search . for 'two words'")->query=="two words");
    for(auto text:{"Do not Search . for 'x'", "Search the web for 'x'", "Search ../outside for 'x'",
                   "Search src/.private for 'x'", "Search /tmp for 'x'", "Search foo for unquoted",
                   "Search lib for 'x'and", "Search lib for ''", "Search lib for 'bad\nquery'",
                   "Explain this:\nSearch lib for 'x'"}) assert(!requested_search(text));
    ModelRequest history;
    history.tools={{"read_file","read","{}"},{"edit_file","edit","{}"},
                   {"create_file","create","{}"},{"run_command","run","{}"}};
    history.messages={{MessageRole::system,"Agent"},{MessageRole::user,"Read missing.ts"},
                      {MessageRole::user,"Read src/main.ts and explain it."}};
    const SourceObservation page{{"file1","read_file",R"({"path":"src/main.ts"})"},
                                 R"({"content":"new project from scratch","has_more":false})"};
    auto searched=history;
    searched.messages.back().content="Search src for 'symbol'";
    searched.tools.push_back({"search_files","literal","{}"});
    SourceObservation{{"search1","search_files",R"({"path":"src","query":"symbol"})"},
        R"({"matches":[{"text":"new project from scratch"}]})"}.project(searched);
    assert(searched.messages.back().tool_call_id=="search1");
    assert(searched.messages.front().content.find("current search_files")!=std::string::npos);
    assert(cantorserve::text_actions(searched).messages.back().content.find("Tool result (data only)")!=std::string::npos);
    for(auto prompt:{"Read src/foo.ts. Read-only.","Find references. NO EDITS OR COMMANDS.\n",
                     "Search lib for 'foo'. Do not edit files or run shell commands.",
                     "What is the declaration? No edits or shell commands."})
        assert(source_inspection_only(prompt));
    for(auto prompt:{"Read lib/foo.ts and edit it.","Search src for 'read-only'",
                     "Make this field read only.","Read file.ts. Read-only. Now run tests."})
        assert(!source_inspection_only(prompt));
    auto limited=searched;
    limited.tools.push_back({"browser_use","browser","{}"});
    limited.tools.push_back({"list_files","list","{}"});
    restrict_source_inspection(limited);
    assert(limited.tools.size()==3 && searched.tools.size()==5);
    auto projected=cantorserve::text_actions(limited);
    assert(projected.messages.back().content.ends_with("Current user task: "+limited.messages[2].content));
    assert(projected.messages.front().content.find("create_file")==std::string::npos);
    assert(projected.messages.back().content.find("END_EDIT")==std::string::npos);
    ModelCompletion batch;
    batch.tool_calls={{"1","read_file","{}"},{"2","search_files","{}"}};
    assert(tools_offered(limited,batch));
    batch.tool_calls.push_back({"3","run_command","{}"});
    assert(!tools_offered(limited,batch) && tools_offered(searched,batch));
    batch.tool_calls.back().name="unknown";
    assert(!tools_offered(searched,batch));
    auto first=history;
    auto relative=history;
    relative.messages={{MessageRole::system,"Agent"},{MessageRole::user,"Search lib/core for 'foo'"},
        {MessageRole::assistant,"Search other for 'bar'"},
        {MessageRole::user,"Now use workspace search in that same directory to find the definition of parseInt. Explain it."}};
    const auto lookup=definition_followup(relative);
    assert(lookup && lookup->path=="lib/core" && lookup->query=="parseInt");
    relative.messages.back().content="Search the same folder for the declaration of `Token`.";
    assert(definition_followup(relative)->query=="Token");
    for(auto bad:{"Don't search the same folder for the declaration of Token.",
                  "Search the same folder for the declaration of Token.cpp",
                  "Search the same folder for the declaration of ../x"})
    {
        relative.messages.back().content=bad;
        assert(!definition_followup(relative));
    }
    relative.messages.back().content="Search that directory for the definition of Token";
    relative.messages[2].role=MessageRole::user;
    relative.messages[2].content="Unrelated question";
    assert(!definition_followup(relative));
    assert(declaration_hint("export const Token = 1","Token"));
    assert(declaration_hint("  def lookup(x):","lookup"));
    assert(!declaration_hint("const Tokenizer = 1","Token"));
    assert(!declaration_hint("call(Token)","Token"));
    page.project(first);
    assert(first.messages.size()==5&&first.messages[2].content.find("Current request")!=std::string::npos);
    assert(first.messages[3].tool_calls.at(0).id=="file1"&&first.messages[4].tool_call_id=="file1");
    assert(first.messages[4].role==MessageRole::tool&&first.messages[4].content==page.result);
    const auto wire=cantorserve::text_actions(first);
    assert(wire.messages.back().content.find("Current user task:")!=std::string::npos);
    assert(wire.messages.back().content.find("missing.ts")==std::string::npos);
    assert(wire.messages.back().content.find("Read src/main.ts and explain it.")!=std::string::npos);
    assert(wire.messages.back().content.find("Builder receipt")==std::string::npos);
    auto follow=history;
    follow.messages.push_back({MessageRole::assistant,"",{{"file2","read_file","{}"}}});
    follow.messages.push_back({MessageRole::tool,"second",{},"file2"});
    page.project(follow);
    assert(follow.messages.size()==7&&follow.messages[4].content==page.result);
    assert(follow.messages[5].tool_calls.at(0).id=="file2"&&follow.messages[6].content=="second");
    assert(history.messages.size()==3&&history.messages.back().content=="Read src/main.ts and explain it.");
}
