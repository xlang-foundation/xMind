#include "agentflow/saved_test_counts.hpp"
#include "../apps/posix_validation.hpp"
#include "../apps/source_observation.hpp"
#include "../apps/provider_timing.hpp"
#include "../apps/command_replay.hpp"
#include "example_replay_contract.hpp"
#include "../apps/posix_prompt_files.hpp"
#include "../apps/read_progress.hpp"
#include "../apps/work_plan.hpp"
#include "../apps/saved_edit.hpp"
#include "agentflow/watch_protocol.hpp"
#include "agentflow/reported_tests.hpp"
#include "../apps/foreground_guard.hpp"
#include "../src/posix_workspace_files.hpp"
#include "../src/cantorserve_actions.hpp"
#include "agentflow/skill_context.hpp"
#include "agentflow/persistence_service.hpp"
#include "agentflow/run_executor.hpp"
#include "agentflow/permission_waiter.hpp"
#include "nlohmann/json.hpp"
#include <arpa/inet.h>
#include <chrono>
#include <cstdlib>
#include <future>
#include <fstream>
#include <iostream>
#include <unistd.h>
#include <csignal>
#include <cerrno>
#include "agentflow/process.hpp"
#include <filesystem>
#include <sys/wait.h>
#include <poll.h>
#include <array>
#include <sstream>
using namespace agentflow;
namespace agentflow { thread_local std::function<void()> after_first_file_effect; }
using namespace std::chrono_literals;
using Json=nlohmann::json;
namespace {
void require(bool ok,const char* what){if(!ok)throw std::runtime_error(what);}
void reported_tests_contract(){
    {
        const Json op={{"workdir","/project"},{"executable","/tools/ctest"},
            {"arguments",{"--test-dir","out","--output-on-failure"}}};
        require(ctest_build_directory(op,"/project")=="out","verified CTest directory");
        require(ctest_build_directory(op,"/other").empty(),"foreign working directory");
        for(auto dir:{"..",".private","/tmp","out/../../data","out\\share","out\n","-V",""}){
            auto bad=op;bad["arguments"][1]=dir;
            require(ctest_build_directory(bad,"/project").empty(),"unsafe build directory");
        }
        auto duplicate=op;
        duplicate["arguments"]={"--test-dir","out","--test-dir","other"};
        require(ctest_build_directory(duplicate,"/project").empty(),"ambiguous directory");
        const std::string error=R"({"missing_module":"widget","error":"ModuleNotFoundError"})";
        std::vector<std::string> calls;
        auto list=[&](const std::string& path){
            calls.push_back(path);
            Json entries=Json::array();
            if(path=="out")for(auto name:{"private","modules","Release","../dir"})
                entries.push_back({{"kind","directory"},{"name",name}});
            if(path=="out/Release")entries.push_back({{"kind","directory"},{"name","modules"}});
            if(path=="out/Release/modules")for(auto name:{"widget.plugin.so","other.so","widget.env","widget/a.so","widget extra.so"})
                entries.push_back({{"kind","file"},{"name",name}});
            return Json{{"path",path},{"entries",entries},{"truncated",path=="out/modules"}};
        };
        require(observe_test_artifacts("out",R"({"missing_module":"../secret"})",list).empty()&&calls.empty(),"unsafe identifier");
        const auto layout=Json::parse(observe_test_artifacts("out",error,list));
        require(calls==std::vector<std::string>{"out","out/modules","out/Release","out/Release/modules"}&&
            layout.at("visible_outputs").at(1).at("truncated")==true&&
            layout.at("visible_outputs").at(3).at("visible_module_files")==Json::array({"widget.plugin.so"})&&
            layout.dump().find("private")==std::string::npos,"bounded module list");
        CTestLayout locations;
        locations.record("out","out","CTestTestfile.cmake");
        locations.record("out","out","app");
        locations.record("out","out","private.txt");
        const std::string registration="add_test(\"sample\" \"/project/out/app\" \"sensitive argument\")\n";
        require(ctest_registration_line("# header\n"+registration,"sample")==2&&
            !ctest_registration_line(registration+registration,"sample")&&
            !ctest_registration_line(registration,"other"),"unique CTest registration");
        Json page={{"path","out/CTestTestfile.cmake"},{"offset",2},{"lines_read",1},{"content",registration}};
        for(int i=0;i<7;++i){
            auto bad=page;
            if(i==0)bad["path"]="out/other";
            if(i==1)bad["lines_read"]=2;
            if(i==2)bad["content"]="add_test(\"sample\" \"/foreign/out/app\")";
            if(i==3)bad["content"]="add_test(\"sample\" \"/project/out/../app\")";
            if(i==4)bad["content"]="add_test(\"sample\" \"/project/out/missing\")";
            if(i==5)bad["content"]="add_test(\"other\" \"/project/out/app\")";
            if(i==6)bad["error"]="read failed";
            auto value=layout.dump();
            locations.enrich(value,"/project","sample",bad);
            require(value==layout.dump(),"invalid test command evidence");
        }
        auto value=layout.dump();
        locations.enrich(value,"/project","sample",page);
        const auto command=Json::parse(value).at("test_command");
        require(command.at("executable")=="out/app"&&command.at("line")==2&&
            command.at("executable_directory")=="out"&&command.at("listed_children")==Json::array({"out/modules","out/Release"})&&
            value.find("/project")==value.npos&&value.find("sensitive")==value.npos&&
            value.find("private")==value.npos,"registered executable without arguments or unrelated names");
        auto generated=Json::parse(value);
        locations.record("out","out/Release/modules","widget.plugin.so");
        require(locations.ninja_output(generated).empty(),"unlisted Ninja file");
        locations.record("out","out","build.ninja");
        const auto output=locations.ninja_output(generated);
        require(output=="Release/modules/widget.plugin.so","visible link output");
        auto wrapped=layout.dump();
        auto driver=page;
        driver["content"]="add_test(\"sample\" \"/outside/driver\" \"/project/out/app\" \"private\")";
        locations.enrich(wrapped,"/project","sample",driver);
        require(wrapped==layout.dump()&&locations.ninja_output(Json::parse(wrapped))==output,
                "external driver leaked or suppressed independent library evidence");
        locations.enrich(wrapped,"/project","sample",driver,"other");
        require(wrapped==layout.dump(),"unmatched driver argument");
        locations.enrich(wrapped,"/project","sample",driver,"app");
        const auto wrapped_command=Json::parse(wrapped).at("test_command");
        require(wrapped_command.at("executable")=="out/app"&&wrapped_command.contains("role")&&
            wrapped.find("private")==wrapped.npos&&wrapped.find("/outside")==wrapped.npos&&
            wrapped.find("/project")==wrapped.npos,"external driver argument not filtered");
        auto duplicate_driver=driver;
        duplicate_driver["content"]="add_test(\"sample\" \"/driver\" \"/project/out/app\" \"/project/out/Release/app\")";
        locations.record("out","out/Release","app");
        wrapped=layout.dump();
        locations.enrich(wrapped,"/project","sample",duplicate_driver,"app");
        require(wrapped==layout.dump(),"ambiguous driver target");
        generated["visible_outputs"][3]["visible_module_files"].push_back("widget.plugin.so");
        require(locations.ninja_output(generated).empty(),"ambiguous output");
        const std::string header="# CMAKE generated file: DO NOT EDIT!\n# Generated by \"Ninja\" Generator, CMake Version 4.0\n";
        const auto edge="build "+output+": C_SHARED_LIBRARY_LINKER__widget_Release obj\n"
            "  CONFIG = Release\n  FLAGS = private flags\n  POST_BUILD = :\n  TARGET_FILE = "+output+"\n";
        const auto rule=ninja_link_rule(header+edge+"\n",output);
        require(rule.at("edge_line")==3&&rule.at("post_build_line")==6&&rule.at("last_line")==7&&
            rule.at("configuration")=="Release"&&rule.at("post_build")=="no-op (:)"&&
            rule.dump().find("private")==std::string::npos,"bounded link evidence");
        const auto notice=ninja_no_copy_record(rule);
        require(notice.starts_with("**xMind build evidence** · build.ninja:3 links directly to `"+output+"`")&&
            notice.ends_with("Line 6 has `POST_BUILD = :`. This rule schedules no post-build copy.\n\n")&&
            notice.find("private")==std::string::npos,"link output is not a copy");
        auto malformed=rule;
        malformed["output_relative_to_build"]="x`\n**untrusted**";
        require(ninja_no_copy_record(malformed).empty()&&ninja_no_copy_record(nullptr).empty(),"unsafe edge notice");
        malformed=rule;
        malformed["post_build_line"]=2;
        require(ninja_no_copy_record(malformed).empty(),"crossed link lines");
        auto custom=edge;
        custom.replace(custom.find("= :")+2,1,"secret command");
        const auto present=ninja_link_rule(header+custom,output);
        require(ninja_no_copy_record(present).empty()&&present.at("post_build")=="command present, effects unknown"&&
            present.dump().find("secret")==std::string::npos,"command confidentiality");
        for(auto bad:{edge,header+edge+edge,header+edge+"  POST_BUILD = :\n",
                     header+edge.substr(0,edge.find("  TARGET_FILE"))+"  TARGET_FILE = other\n",
                     header+edge.substr(0,edge.find("  POST_BUILD"))+"  TARGET_FILE = "+output+"\n",
                     header+edge+"  COMMENT = $\n",header+edge+"  CONFIG = Debug\n"})
            require(ninja_link_rule(bad,output).is_null(),"unverified link edge");
    }
    using namespace reported_tests;
    const std::string project="Test project /tmp/work\r\n";
    const std::string one="1/1 Test #7: example ....   Passed    0.01 sec\r\n";
    const std::string time="Total Test time (real) =   0.01 sec\r\n";
    const std::string green=project+one+"100% tests passed, 0 tests failed out of 1\r\n"+time;
    const std::string mixed=project+"1/4 Test #1: ok ...   Passed    0.00 sec\n"
        "2/4 Test #2: bad ...***Failed    0.00 sec\n3/4 Test #3: skip ...***Skipped   0.00 sec\n"
        "4/4 Test #4: off ...***Not Run (Disabled)   0.00 sec\n67% tests passed, 1 tests failed out of 3\n"+time+
        "The following tests did not run:\n3 - skip (Skipped)\n4 - off (Disabled)\nThe following tests FAILED:\n2 - bad (Failed)\n";
    require(footer(green)==Json{{"runner","CTest"},{"total",1},{"passed",1},{"failed",0},{"skipped",0},{"todo",0}},"CTest older summary");
    require(footer(mixed)==Json{{"runner","CTest"},{"total",4},{"passed",1},{"failed",1},{"skipped",2},{"todo",0}},"CTest mixed summary");
    require(footer(project+one+"100% tests passed out of 1\n"+time)==footer(green),"CTest 4 summary");
    for(const auto& bad:{green+green,green+"unrelated",green+mixed,project+"100% tests passed out of 1\n"+time,
        project+one+"100% tests passed out of 2\n"+time,project+one+"0% tests passed out of 1\n"+time,
        project+one+"100% tests passed out of 1\n",project+one+one+"100% tests passed out of 1\n"+time})
        require(footer(bad).is_null(),"ambiguous CTest summary");

    const std::string crashes=project+
        "1/2 Test  #6: isolation ....Bus error***Exception:   0.27 sec\n"
        "2/2 Test #8: shutdown ....Subprocess aborted***Exception:   0.26 sec\n"
        "0% tests passed, 2 tests failed out of 2\n"+time+
        "The following tests FAILED:\n6 - isolation (Bus error)\n8 - shutdown (Subprocess aborted)\n";
    require(footer(crashes)==Json{{"runner","CTest"},{"total",2},{"passed",0},{"failed",2},{"skipped",0},{"todo",0}},
            "CTest exceptions hid the suite counts");
    Json names;
    require(ctest(crashes,&names)==footer(crashes)&&names.size()==2&&names[0]["name"]=="isolation"&&
            names[1]["id"]==8,"verified CTest names missing");
    for(const auto& replaced:{"8 - private","6 - shutdown","8 - shutdown extra"}){
        auto bad=crashes;
        bad.replace(bad.find("8 - shutdown"),12,replaced);
        require(ctest(bad,&names)==footer(crashes)&&names.is_null(),"unmatched test name exposed");
    }
    require(footer(crashes.substr(0,crashes.find("8 - shutdown"))).is_null(),"accepted incomplete CTest failure list");
    const std::string vitest_output=" ✓ file (462 tests)\n Test Files  16 passed | 1 skipped (17)\n"
        "  Tests  458 passed | 4 skipped (462)\n Start at  15:15:19\n Duration  458ms\n";
    const std::string tap="TAP version 13\r\n1..3\r\n# tests 3\r\n# suites 0\r\n# pass 1\r\n"
        "# fail 1\r\n# cancelled 0\r\n# skipped 0\r\n# todo 1\r\n# duration_ms 2.345\r\n";
    const std::string spec="✔ example (0.1ms)\nℹ tests 6\nℹ suites 0\nℹ pass 6\nℹ fail 0\n"
        "ℹ cancelled 0\nℹ skipped 0\nℹ todo 0\nℹ duration_ms 3.582584\n";
    require(footer(spec)==Json{{"runner","Node"},{"total",6},{"passed",6},{"failed",0},{"skipped",0},{"todo",0}},"Node spec counts");
    require(footer(spec+tap).is_null()&&footer(tap+spec).is_null()&&footer(spec+spec).is_null()&&
        footer(spec.substr(0,spec.find("ℹ pass"))+tap.substr(tap.find("# pass"))).is_null()&&
        footer(spec.substr(0,spec.find("3.582584"))+"3.5.1").is_null(),"ambiguous Node counts");
    const std::string red="ℹ tests 8\nℹ suites 0\nℹ pass 7\nℹ fail 1\nℹ cancelled 0\nℹ skipped 0\nℹ todo 0\nℹ duration_ms 47.971708\n";
    const std::string detail="\n✖ failing tests:\n\ntest at src/example.test.mjs:38:1\n✖ missing match (0.35ms)\n  AssertionError: PRIVATE\n";
    const std::string aborted="ℹ tests 2\nℹ suites 0\nℹ pass 1\nℹ fail 0\nℹ cancelled 1\nℹ skipped 0\nℹ todo 0\nℹ duration_ms 2.734334\n";
    require(footer(aborted+detail)==Json{{"runner","Node"},{"total",2},{"passed",1},{"failed",0},
            {"cancelled",1},{"skipped",0},{"todo",0}},"Node cancellation lost the counts");
    auto cancelledTap=tap;
    cancelledTap.replace(cancelledTap.find("fail 1"),6,"fail 0");
    require(footer(cancelledTap).is_null(),"inconsistent TAP total");
    cancelledTap.replace(cancelledTap.find("cancelled 0"),11,"cancelled 1");
    require(footer(cancelledTap)==Json{{"runner","TAP"},{"total",3},{"passed",1},{"failed",0},
            {"cancelled",1},{"skipped",0},{"todo",1}},"cancelled TAP test lost");
    require(footer(red+detail)==Json{{"runner","Node"},{"total",8},{"passed",7},{"failed",1},{"skipped",0},{"todo",0}},
        "Node assertion diagnostics hid the failure counts");
    require(footer(spec+detail).is_null()&&footer(red+detail+tap).is_null()&&footer(red+detail+spec).is_null()&&
        footer(red+detail+detail).is_null()&&footer(red+"✖ failing tests:\n").is_null()&&
        footer(red+"✖ failing tests:\nnot a location").is_null()&&footer(red+"other output").is_null(),
        "Ambiguous failure footer accepted");
    const auto expected=Json{{"runner","Vitest"},{"total",462},{"passed",458},{"skipped",4},{"failed",0},{"todo",0}};
    require(footer(vitest_output)==expected,"Vitest test count vs file count");
    require(footer(tap)==Json{{"runner","TAP"},{"total",3},{"passed",1},{"failed",1},{"skipped",0},{"todo",1}},"TAP counts");
    const std::string rustGreen="\nrunning 1 test\r\ntest math::add ... ok\r\n\r\n"
        "test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 2 filtered out; finished in 0.00s\r\n";
    const std::string rustRed="running 3 tests\ntest a ... FAILED\ntest b ... ignored, offline\ntest c ... ok\n"
        "failures:\n---- a stdout ----\nPRIVATE\nfailures:\n    a\n"
        "test result: FAILED. 1 passed; 1 failed; 1 ignored; 0 measured; 0 filtered out; finished in 1.23s\n";
    const std::string rustEmpty="running 0 tests\ntest result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 3 filtered out; finished in 0.00s\n";
    require(footer(rustGreen)==Counts{1,1}.summary("Rust")&&footer(rustRed)==Counts{3,1,1,1}.summary("Rust")&&
            footer(rustEmpty)==Counts{0}.summary("Rust"),"Rust test verdicts, ignores and filters");
    for(const auto& bad:{rustGreen+rustEmpty,rustRed+tap,rustGreen+"trailing",rustGreen.substr(rustGreen.find("test result:")),
            std::string(rustRed).replace(rustRed.find("1 failed"),8,"0 failed"),
            std::string(rustGreen).replace(rustGreen.find("0 measured"),10,"1 measured"),
            std::string(rustGreen).replace(rustGreen.find("0.00s"),5,"1.2.3s")})
        require(footer(bad).is_null(),"Ambiguous or inconsistent Rust output accepted");
    require(footer(vitest_output+tap).is_null()&&footer("Tests 42 passed (42)").is_null()&&
        footer(vitest_output+"more output").is_null(),"ambiguous or incomplete footer");
    for(auto bad:{"4 passed (5)","-1 passed (-1)","1 passed | 2 passed (2)","4 passed | (4)",
                  "100000000 passed (100000000)","1 private (1)"})
        require(vitest(bad).is_null(),"malformed counts");
    Json result={{"operation_id","a"},{"termination","exited"},{"truncated",false},{"process_tree_retired",true},
        {"stdout",{{"data",vitest_output},{"encoding","utf-8"},{"byte_count",vitest_output.size()},{"retained_bytes",vitest_output.size()}}}};
    {
        auto preview=result;
        preview["truncated"]=true;
        preview["stdout"]["data"]=vitest_output.substr(0,5);
        preview["stdout"]["retained_bytes"]=5;
        preview["stderr"]={{"byte_count",0}};
        preview["output_artifact"]={{"operation_id","a"},{"state","complete"},
                                    {"stdout_bytes",vitest_output.size()},{"stderr_bytes",0}};
        ProcessOutputPage page{{"a","r","complete",vitest_output.size(),0},"stdout",0,vitest_output.size(),vitest_output};
        std::size_t budget=vitest_output.size();
        int reads=0;
        auto read=[&](const std::string& id,std::size_t bytes){
            ++reads;require(id=="a"&&bytes==vitest_output.size(),"unbound saved stdout request");return page;
        };
        require(from_saved(preview,"r","a",budget,read)==expected&&budget==0,"complete saved test report");
        require(from_saved(preview,"r","a",budget,read).is_null()&&reads==1,"saved test budget");
        budget=262144;
        require(from_saved(preview,"r","b",budget,read).is_null()&&reads==1,"saved report operation");
        require(from_saved(preview,"other","a",budget,read).is_null(),"saved report run");
        page.artifact.state="incomplete";
        require(from_saved(preview,"r","a",budget,read).is_null(),"incomplete artifact");
        page.artifact.state="complete";
        page.bytes.front()='!';
        require(from_saved(preview,"r","a",budget,read).is_null(),"different retained prefix");
        page.bytes=vitest_output.substr(0,vitest_output.size()-1);
        require(from_saved(preview,"r","a",budget,read).is_null(),"partial page");
    }
    require(from_result(result,"a")==expected&&from_result(result,"b").is_null(),"test counts crossed operation");
    {
        const auto capture=[](std::string text){
            return Json{{"encoding","utf-8"},{"data",text},{"byte_count",text.size()},{"retained_bytes",text.size()}};
        };
        auto empty=result;
        empty["exit_code"]=0;
        const auto none=Json{{"runner","CTest"},{"total",0},{"passed",0},{"failed",0},{"skipped",0},{"todo",0}};
        for(std::string eol:{"\n","\r\n"}){
            empty["stdout"]=capture("Test project /tmp/build"+eol);
            empty["stderr"]=capture("No tests were found!!!"+eol);
            require(from_result(empty,"a")==none,"CTest zero matches lost");
        }
        for(auto out:{"Test project \n","Test project /tmp\nmore\n","Test project /tmp","other\n"}){
            auto bad=empty;bad["stdout"]=capture(out);
            require(from_result(bad,"a").is_null(),"Inferred zero tests from unrelated stdout");
        }
        for(auto change:{Json{{"retained_bytes",0}},Json{{"byte_count",0}},Json{{"encoding","base64"}},
                         capture("No tests were found!!!\nmore\n")}){
            auto bad=empty;bad["stderr"].update(change);
            require(from_result(bad,"a").is_null(),"Incomplete or ambiguous CTest stderr accepted");
        }
        empty["truncated"]=true;
        require(from_result(empty,"a").is_null(),"Truncated zero-test result accepted");
    }
    {
        const auto offered=[](const CommandReplay& guard){
            ModelRequest request;
            request.messages.push_back({MessageRole::system,"Workspace rules."});
            request.tools={{"read_file","","{}"},{"edit_file","","{}"},{"run_command","","{}"},
                           {"run_validation","","{}"},{"dev_server","","{}"}};
            guard.defer_execution(request);
            require(request.messages.front().content.starts_with("Workspace rules."),"lost workspace rules");
            return request.tools.size();
        };
        for(const auto* prompt:{"Add a regression test in intervals.mk. Keep all checks and change only this file. Then run make -f intervals.mk check.",
                                "Edit intervals.mk only. After saving the edit, run make check.",
                                "Please update a.cpp and then run tests."}){
            CommandReplay guard;
            guard.observe_request(prompt);
            ModelRequest candidate;
            candidate.tools={{"run_command","","{}"}};
            require(guard.unsupported_execution("All tests passed.") && !guard.can_request_command(candidate),
                    "premature claim could trigger execution before the edit");
            require(offered(guard)==2,"execution offered before requested edit");
            const ModelToolCall edit{"edit","edit_file","{}"};
            Json receipt={{"operation_id","operation"},{"file_id","file"},{"content_sha256",std::string(64,'a')}};
            auto record=[&](const Json& result){
                guard.invoke(edit,true,[&]{return result;},[](const auto&,bool){});
            };
            record(Json{{"error","denied"}});
            record(Json{{"file_id","file"},{"operation_id","operation"},{"content_sha256","invalid"}});
            require(offered(guard)==2,"invalid edit allowed a build");
            record(receipt);
            require(offered(guard)==5&&guard.can_request_command(candidate),"build still withheld after confirmed edit");
        }
        for(const auto* prompt:{"Run make first. Then edit a.cpp.","Explain how to edit a.cpp and then run make.",
                                "Edit a.cpp. Run the baseline before editing. Then run tests.",
                                "Edit a.cpp.\n\nAttached workspace files:\n- foo. Then run make"}){
            CommandReplay guard;
            guard.observe_request(prompt);
            require(offered(guard)==5,"unrelated request lost command access");
        }
        for(const auto* prompt:{"Now run ./streak 3 1 2 4 4 and explain why it prints that value.",
                "Next, please run ./example","Then execute ./sample",
                "Previous conversation is background only. Current request:\nNow run ./example"}){
            CommandReplay followup;
            followup.observe_request(prompt);
            require(followup.awaiting_execution()&&!followup.execution_record().empty(),"follow-up lost execution requirement");
            for(auto reply:{"Exit code: 0\nStdout: 4\nStderr: ","**Exit code:** 1","Exit code: **127**.",
                            "The execution exited with code **0**.","The command exited with status 1.",
                            "It exited with code `0`.","The program returned exit code 2.",
                            "Exit status: 0","The execution exited with code **0** (success)."})
                require(followup.unsupported_execution(reply),"accepted invented exit code");
            for(auto reply:{"Exit code: unknown","Exit code: 0?","Exit code: 1 in the previous example.",
                            "Exit code: 0 means success.","I need the executable path.",
                            "The execution exited with code 0 in the previous turn.",
                            "The program returned exit code 1?","It exited with code 0 yesterday."})
                require(!followup.unsupported_execution(reply),"rejected explanation or question");
        }
        CommandReplay tracked;
        {
            CommandReplay explanation;
            explanation.observe_request("Now run ./sample 3 1 2 4 4 and explain why it prints that value.");
            require(explanation.guidance().empty(),"premature explanation guidance");
            explanation.invoke({"sample","run_command",R"({"executable":"./sample","arguments":["3","1","2","4","4"]})"},
                true,[]{return Json{{"operation_id","sample"},{"termination","exited"},{"process_tree_retired",true},{"exit_code",0}};},
                [](const auto&,bool){});
            require(explanation.guidance().find("inspect the relevant implementation")!=std::string::npos&&
                    explanation.guidance().find("./sample")==std::string::npos,"unsupported output explanation");
        }
        {
            CommandReplay build;
            build.observe_request("Verify the exports, run the production build and summarize any remaining failures.");
            build.invoke({"manifest","read_file",R"({"path":"package.json"})"},false,
                []{return Json{{"path","package.json"}};},[](const auto&,bool){});
            require(build.hold_execution_claims()&&build.unsupported_execution("The build has been executed."),
                "Manifest read accepted as build execution");
            for(auto reply:{"The build has not been executed.","The build passed yesterday.","The build succeeded?"})
                require(!build.unsupported_execution(reply),"Nonclaim treated as a build result");
            build.invoke({"missing","run_command",R"({"executable":"yarn","arguments":["build"]})"},false,
                []{return Json{{"error",{{"code","executable_unavailable"}}}};},[](const auto&,bool){});
            require(build.unsupported_execution("The build was executed."),"Missing tool treated as a build");
            build.invoke({"done","run_command",R"({"executable":"npm","arguments":["run","build"]})"},false,
                []{return Json{{"operation_id","op"},{"termination","exited"},{"exit_code",0},{"process_tree_retired",true}};},
                [](const auto&,bool){});
            require(!build.unsupported_execution("The build has been executed."),"Successful execution discarded");
        }
        require(tracked.execution_record().empty(),"ordinary chat was labelled as execution");
        tracked.observe_request("Explain how to run tests");
        require(!tracked.unsupported_execution("The command has been executed."),"discussion rejected");
        require(tracked.execution_record().empty(),"discussion treated as execution");
        tracked.observe_request("  Please RUN make test. Report results.");
        for(auto claim:{"The command has been executed."," **All tests passed**!","I ran the command. Exit 0."})
            require(tracked.unsupported_execution(claim),"unsupported completion accepted");
        for(auto reply:{"The command was not executed.","The command was executed?","All tests passed yesterday.",
                        "Which target should I run?","I ran the command in the previous turn."})
            require(!tracked.unsupported_execution(reply),"nonclaim rejected");
        ModelRequest correction;
        correction.messages.push_back({MessageRole::system,"Workspace rules."});
        correction.messages.push_back({MessageRole::user,"Run make test."});
        correction.tools={{"read_file","","{}"},{"edit_file","","{}"}};
        require(!tracked.can_request_command(correction),"recovery introduced an unavailable command");
        correction.tools.push_back({"run_command","","{}"});
        correction.answer_only=true;
        require(!tracked.can_request_command(correction),"answer-only command recovery");
        correction.answer_only=false;
        require(tracked.can_request_command(correction),"no recovery for missing first command");
        tracked.request_command(correction);
        require(correction.tools.size()==1 && correction.tools.front().name=="run_command" &&
                correction.messages.front().content.starts_with("Workspace rules.") &&
                correction.messages.back().content=="Run make test.","recovery changed permissions or prompt");
        const auto missing=tracked.execution_record();
        require(missing.find("No command or validation exit")!=std::string::npos,"missing execution evidence");
        ModelToolCall invoke{"one","run_command",R"({"executable":"make","arguments":["test"]})"};
        auto pending=missing;
        const ModelEvent claim{"model.text",R"({"text":"All tests passed.","index":0})"};
        require(!CommandReplay::annotate_stream({"model.text",R"({"text":"","pending":true})"},pending)&&
            !CommandReplay::annotate_stream({"model.usage",claim.json},pending)&&pending==missing,"premature stream notice");
        const auto shown=CommandReplay::annotate_stream(claim,pending);
        require(shown&&Json::parse(*shown).at("text")==missing+"All tests passed."&&Json::parse(*shown).at("index")==0&&
            !CommandReplay::annotate_stream(claim,pending)&&Json::parse(claim.json).at("text")=="All tests passed.",
            "unverified streaming report or repeated notice");
        auto send=[&](ModelToolCall call,Json receipt){
            tracked.invoke(call,false,[&]{return receipt;},[](const auto&,bool){});
        };
        Json done={{"operation_id","first"},{"termination","exited"},{"exit_code",0},{"process_tree_retired",true}};
        {
            const ModelToolCall suite{"suite","run_command",R"({"executable":"bash","arguments":["test_peakgap.sh"]})"};
            const ModelToolCall sample{"sample","run_command",R"({"executable":"./peakgap","arguments":["7","3","15","8","-2","4"]})"};
            auto receipt=[&](std::string output){
                auto result=done;
                result["truncated"]=false;
                result["stdout"]={{"data",output},{"byte_count",output.size()},{"encoding","utf-8"}};
                return result;
            };
            CommandReplay example;
            example.observe_request("Add automated tests, run them against the existing executable and show me a real example.");
            auto report=[](std::string value){return "Example\n\x60\x60\x60sh\n$ ./peakgap 7 3 15 8 -2 4\n"+value+"\n\x60\x60\x60\n";};
            example.invoke(suite,false,[&]{return receipt("All tests passed\n");},[](const auto&,bool){});
            require(example.execution_record().find("did not independently verify which assertions ran")!=std::string::npos &&
                example.guidance().find("actual assertions")!=std::string::npos,"script exit mistaken for coverage");
            auto failed_script=done;
            failed_script["exit_code"]=2;
            CommandReplay script;
            script.invoke(suite,false,[&]{return failed_script;},[](const auto&,bool){});
            require(script.execution_record().find("exit code 2")!=std::string::npos &&
                script.guidance().find("actual assertions")==std::string::npos,"failed script treated as successful");
            require(script.guidance().find("Keep stdout and stderr separate")!=std::string::npos &&
                script.guidance().find("Preserve the requested assertions")!=std::string::npos,
                "missing shell failure diagnosis");
            const auto skipped=script.invoke(suite,false,[&]{return receipt("ok\n");},[](const auto&,bool){});
            require(skipped.value("executed",true)==false &&
                script.guidance().find("Diagnose the failed shell test")!=std::string::npos,
                "skipped duplicate discarded failure evidence");
            script.invoke({"fix","edit_file","{}"},false,[]{
                return Json{{"operation_id","fix"},{"file_id","f"},{"content_sha256",std::string(64,'a')}};
            },[](const auto&,bool){});
            require(script.guidance().find("Diagnose the failed shell test")==std::string::npos &&
                script.execution_record().find("after the latest file change")!=std::string::npos,
                "script edit did not invalidate the prior result");
            script.invoke(suite,false,[&]{return receipt("ok\n");},[](const auto&,bool){});
            require(script.guidance().find("Diagnose the failed shell test")==std::string::npos &&
                script.guidance().find("actual assertions")!=std::string::npos,
                "failed shell guidance remained after a successful rerun");
            require(example.unsupported_execution(report("13")),"test suite used as evidence of invented example");
            require(example.unsupported_execution(report("12")),"guessed example passed without execution");
            require(!example.unsupported_execution("Tests passed. I have not run a separate example."),"honest limitation rejected");
            example.invoke(sample,false,[&]{return receipt("12\n");},[](const auto&,bool){});
            require(example.execution_record().empty() && example.guidance().find("actual assertions")==std::string::npos,
                "script caveat leaked into a separate command");
            require(!example.unsupported_execution(report("12")),"verified example rejected");
            require(example.unsupported_execution(report("13")),"mismatched stdout accepted");
            require(example.unsupported_execution(report("12")+report("13")),"second false transcript accepted");
            require(example.unsupported_execution("$ ./peakgap 7 3\n12\n"),"different argument list accepted");
            require(example.hold_execution_claims(),"provisional transcript could escape before checking");
            require(example.unsupported_execution(report("12\n13")),"extra output line accepted");
            auto partial=receipt("12\n");
            partial["truncated"]=true;
            example.invoke(sample,false,[&]{return partial;},[](const auto&,bool){});
            require(example.unsupported_execution(report("12")),"truncated result reused earlier stdout");
            CommandReplay discussion;
            discussion.observe_request("Explain this transcript without running anything.");
            require(!discussion.unsupported_execution(report("13")),"discussion treated as a live example");
        }
        {
            const ModelToolCall test{"test","run_command",R"({"executable":"./suite","arguments":["--test"]})"};
            const auto receipt=[&](std::string line){
                auto result=done;
                result["stderr"]={{"encoding","utf-8"},{"data",line},{"byte_count",line.size()}};
                return result;
            };
            for(const auto line:{"sh: ./PRIVATE: No such file or directory\n","sh: 1: ./PRIVATE: not found\n",
                                 "log\nbash: line 1: ./PRIVATE: command not found\r\n"}){
                CommandReplay check;
                const auto raw=receipt(line);
                require(check.invoke(test,false,[&]{return raw;},[](const auto&,bool){})==raw,"Altered parent exit");
                const auto warning=check.execution_record();
                require(warning.find("exit code 0")!=std::string::npos&&warning.find("launch")!=std::string::npos&&
                        warning.find("PRIVATE")==std::string::npos&&check.guidance().find("launch")!=std::string::npos,
                        "Missing child launch warning or leaked stderr");
                check.invoke(invoke,false,[&]{return done;},[](const auto&,bool){});
                require(!check.execution_record().empty(),"Unrelated exit cleared launch warning");
                check.invoke(test,false,[&]{return done;},[](const auto&,bool){});
                require(check.execution_record().empty(),"Clean rerun retained warning");
            }
            for(const auto line:{"Invalid integer argument: bad_input\n","fixture not found\n",
                                 "expected sh: ./tool: not found\n","sh: ./tool: not found in fixture\n"}){
                CommandReplay check;
                check.invoke(test,false,[&]{return receipt(line);},[](const auto&,bool){});
                require(check.execution_record().empty(),"Ordinary stderr misclassified as launch failure");
            }
        }
        {
            auto verified=tracked;
            verified.invoke(invoke,false,[&]{return done;},[](const auto&,bool){});
            require(!verified.unsupported_execution("The command has been executed."),"verified exit rejected");
        }
        {
            CommandReplay check;
            auto result=done;
            result["exit_code"]=1;
            result["stderr"]={{"data","Usage: demo --self-test PRIVATE"}};
            check.invoke({"bare","run_command",R"({"executable":"./demo","arguments":[]})"},true,
                         [&]{return result;},[](const auto&,bool){});
            require(check.execution_record().find("no arguments")!=std::string::npos &&
                    check.execution_record().find("PRIVATE")==std::string::npos &&
                    check.guidance().find("No option was passed")!=std::string::npos,"missing invocation scope");
            result["operation_id"]="with-flag";
            check.invoke({"explicit","run_command",R"({"executable":"./demo","arguments":["--self-test"]})"},true,
                         [&]{return result;},[](const auto&,bool){});
            require(check.execution_record().find("no arguments")==std::string::npos &&
                    check.guidance().find("No option was passed")==std::string::npos,"stale invocation scope");
        }
        {
            auto result=done;
            result["exit_code"]=134;
            for(const Json signal:Json::array({6,9,6.0,"6",nullptr})){
                CommandReplay check;
                result["termination_signal"]=signal;
                check.invoke(invoke,false,[&]{return result;},[](const auto&,bool){});
                const bool confirmed=signal.is_number_integer()&&signal==6;
                require((check.execution_record().find("signal 6 (exit code 134)")!=std::string::npos)==confirmed &&
                        (check.guidance().find("a child crashed")!=std::string::npos)==confirmed,
                        "signal and ordinary exit status confused");
                check.invoke({"other","run_validation",R"({"profile_id":"check"})"},false,[&]{return done;},[](const auto&,bool){});
                require(check.guidance().find("a child crashed")==std::string::npos,"stale signal guidance");
            }
        }
        send({"read","read_file","{}"},done);
        require(tracked.execution_record()==missing,"unrelated tool established execution");
        send(invoke,done);
        require(tracked.execution_record().empty(),"successful exit lost");
        send(invoke,{{"error",{{"code","invalid_arguments"}}}});
        require(tracked.execution_record().find("latest command")!=std::string::npos,"old exit covered a later error");
        done["exit_code"]=7;
        send(invoke,done);
        require(tracked.execution_record().find("exit code 7")!=std::string::npos,"nonzero exit hidden");
        send({"write","edit_file","{}"},{{"operation_id","w"},{"file_id","f"},{"content_sha256",std::string(64,'a')}});
        require(tracked.execution_record().find("after the latest file change")!=std::string::npos,"stale verification after write");
        done["exit_code"]=0;
        send({"v","run_validation",R"({"profile_id":"check"})"},done);
        require(tracked.execution_record().find("nonzero")!=std::string::npos,
            "an unrelated validation hid the failed test after a write");
        send(invoke,done);
        require(tracked.execution_record().empty(),"matching zero exit did not resolve earlier command");
        done["process_tree_retired"]=false;
        send(invoke,done);
        require(!tracked.execution_record().empty(),"unretired process established success");
        CommandReplay next;
        next.observe_request("Run tests");
        require(next.execution_record()==missing,"earlier turn established execution");
    }
    {
        CommandReplay mixed;
        ModelToolCall testA{"A","run_command",R"({"executable":"node","arguments":["PRIVATE-A"]})"};
        ModelToolCall testB{"B","run_command",R"({"executable":"node","arguments":["PRIVATE-B"]})"};
        ModelToolCall check{"C","run_validation",R"({"profile_id":"check"})"};
        const auto complete=[&](ModelToolCall call,int exit,bool retired=true){
            mixed.invoke(call,true,[&]{return Json{{"operation_id",call.id},{"termination","exited"},
                {"exit_code",exit},{"process_tree_retired",retired}};},[](const auto&,bool){});
        };
        complete(testA,5);
        complete(testB,0);
        const auto record=mixed.execution_record();
        require(record.find("nonzero")!=record.npos && record.find("PRIVATE")==record.npos &&
            mixed.guidance().find("matching zero exit")!=std::string::npos,"probe hid failure or disclosed arguments");
        auto pending=record;
        auto first=CommandReplay::annotate_stream({"model.text",R"({"text":"Everything passed."})"},pending);
        require(first && Json::parse(*first).at("text")==record+"Everything passed." && pending.empty(),
            "live command warning missing");
        complete(check,3);
        complete(testB,0);
        require(mixed.execution_record().find("2 distinct")!=record.npos,"two unresolved commands miscounted");
        complete(testA,0,false);
        complete(testB,0);
        require(mixed.execution_record().find("2 distinct")!=record.npos,"unretired process cleared prior failure");
        mixed.invoke({"w","edit_file","{}"},false,[]{return Json{{"operation_id","w"},{"file_id","f"},
            {"content_sha256",std::string(64,'d')}};},[](const auto&,bool){});
        complete({"new-id","run_command",R"({"arguments":["PRIVATE-A"],"executable":"node"})"},0);
        require(mixed.execution_record().find("1 distinct")!=record.npos,"retry did not resolve exactly one key");
        complete(check,0);
        require(mixed.execution_record().empty(),"recovered validation still unresolved");
    }
    {
        CommandReplay guard;
        guard.observe_request("Run this Node test example once. Don't change any files or retry.");
        int launches=0;
        auto attempt=[&](const char* id,const char* argument,int code){
            Json args={{"executable","node"},{"arguments",{argument}}};
            return guard.invoke({id,"run_command",args.dump()},true,[&]{
                ++launches;
                return Json{{"operation_id",id},{"termination","exited"},{"process_tree_retired",true},{"exit_code",code}};
            },[](const auto&,bool){});
        };
        attempt("first","test.mjs",1);
        attempt("setup","--version",0);
        auto repeat=attempt("again","test.mjs",1);
        require(launches==2&&repeat.value("previous_operation_id","")=="first"&&repeat.at("executed")==false,
                "setup command bypassed the user's no-retry request");
    }
    for(const auto& action:{ModelToolCall{"test","run_command",R"({"executable":"npm","arguments":["test","--","shared"]})"},
                            ModelToolCall{"validate","run_validation",R"({"profile_id":"shared"})"}}){
        for(bool prohibit:{true,false}){
            CommandReplay guard;
            guard.observe_request(prohibit?"Run the checks. Do not rerun.":"Run the checks again after setup.");
            int launches=0,skips=0;
            auto attempt=[&](const ModelToolCall& call,bool single){
                return guard.invoke(call,single,[&]{
                    ++launches;
                    return Json{{"operation_id",call.id},{"termination","exited"},{"process_tree_retired",true},
                                {"exit_code",0},{"stdout","PRIVATE"}};
                },[&](const auto& prior,bool repeated){
                    require(prior==action.id && repeated==(skips!=0),"incorrect successful replay origin");
                    ++skips;
                });
            };
            attempt(action,true);
            attempt({"read","read_file",R"({"path":"package.json"})"},true);
            attempt({"setup","run_command",R"({"executable":"npm","arguments":["run","check"]})"},true);
            auto retry=action;
            retry.id="new-id";
            const auto observed=attempt(retry,false);
            require(launches==(prohibit?3:4) && skips==(prohibit?1:0),"successful command replay after setup");
            if(prohibit){
                require(observed.at("executed")==false && observed.at("previous_exit_code")==0 &&
                    !observed.contains("exit_code") && observed.dump().find("PRIVATE")==std::string::npos,
                    "skipped command forged a result or leaked prior output");
                attempt(retry,true);
                require(skips==2 && launches==3,"retry escaped the repeat limit");
            }
        }
    }
    for(auto [prompt,once]:std::initializer_list<std::pair<const char*,bool>>{
        {"Run CTest. Do not retry or modify files.",true},
        {"Run CTest. Don't change any files or retry.",true},
        {"Run CTest. Do not edit files or rerun.",true},
        {"Run CTest. Don’t modify any files or retry it.",true},
        {"Run CTest. Do not retry settings. Do not retry.",true},
        {"Run CTest. Don't change any files. Retry with verbose output.",false},
        {"Run CTest. Do not modify files or retry settings.",false},
        {"Run CTest and retry with verbose output.\n\nAttached workspace files:\nDo not retry.",false},
        {"Run CTest and retry with verbose output.",false}}){
        CommandReplay guard;
        guard.observe_request(prompt);
        int launches=0,skips=0;
        auto attempt=[&](Json argv){
            auto args=Json{{"executable","ctest"},{"arguments",argv}};
            return guard.invoke({"t","run_command",args.dump()},true,[&]{
                ++launches;
                auto receipt=result;
                receipt["reported_tests"]=footer(crashes);
                receipt["exit_code"]=8;
                return receipt;
            },[&](const auto& id,bool){require(id=="a","wrong previous command");++skips;});
        };
        attempt({"--test-dir","build","-j1"});
        const auto second=attempt({"--test-dir","build","-j1","-V"});
        require(launches==(once?1:2) && skips==(once?1:0) && second.contains("skipped")==once,prompt);
        attempt({"--test-dir","build","-j1","-R","other"});
        require(launches==(once?2:3),"different CTest selection suppressed");
    }
    CommandReplay replay;
    ModelToolCall test{"t","run_command",R"({"executable":"node","arguments":["test"]})"};
    auto response=result;
    response["exit_code"]=0;
    response["reported_tests"]=expected;
    response["reported_tests"]["raw"]="PRIVATE";
    const auto run=[&]{replay.invoke(test,false,[&]{return response;},[](const auto&,bool){});};
    run();
    require(replay.test_record("All test suites passed successfully.").find("4 skipped")!=std::string::npos&&
            replay.test_record("458 passed, 4 skipped").empty()&&replay.guidance().find("PRIVATE")==std::string::npos&&
            replay.guidance().find("458 passed")!=std::string::npos,"misleading test summary");
    response["reported_tests"]=footer(spec);
    run();
    require(replay.test_record("All tests now pass, confirming the fix.").find("6 passed")!=std::string::npos&&
            replay.test_record("All tests passed.").find("only that invocation")!=std::string::npos&&
            replay.test_record("Six cases passed in this file.").empty()&&
            replay.guidance().find("6 passed")!=std::string::npos,"green run scope");
    response["reported_tests"]=Counts{0}.summary("CTest");
    run();
    require(replay.verification_footer().find("No tests ran")!=std::string::npos,"empty selection needs verification");
    require(replay.test_record("The check succeeded.").find("0 tests")!=std::string::npos&&
            replay.guidance().find("No test passed")!=std::string::npos,"empty selection looked successful");
    response["reported_tests"]=Counts{1,0,0,1}.summary("Rust");
    run();
    require(replay.verification_footer().find("No test passed")!=std::string::npos&&
            replay.test_record("The check succeeded.").find("1 skipped")!=std::string::npos&&
            replay.guidance().find("No test passed")!=std::string::npos,"ignored-only run looked verified");
    response["reported_tests"]=Counts{2,0,0,1,1}.summary("Node");
    run();
    require(replay.test_record("Done.").find("1 todo")!=std::string::npos,"todo and skipped looked verified");
    response["reported_tests"]=Counts{2,1,0,0,0,1}.summary("Node");
    run();
    require(replay.verification_footer().find("cancelled")!=std::string::npos&&
            replay.test_record("Done.").find("1 cancelled")!=std::string::npos,"partial cancellation hidden");
    response["reported_tests"]=expected;
    run();
    require(replay.verification_footer().empty()&&replay.test_record("Done.").empty(),"stale incomplete verdict");
    response["reported_tests"]=footer(aborted+detail);
    run();
    require(replay.test_record("All tests passed").find("1 cancelled")!=std::string::npos&&
            replay.guidance().find("1 cancelled")!=std::string::npos,"cancelled tests hidden");
    response.erase("reported_tests");
    run();
    require(replay.test_record("All tests passed").empty()&&replay.verification_footer().empty(),"stale test evidence");
    {
        auto reports=response;
        reports["reported_tests"]={{"passed",52},{"failed",10},{"total",62},{"skipped",0},{"todo",0}};
        const auto check=[&]{
            CommandReplay observed;
            observed.invoke(test,false,[&]{return reports;},[](const auto&,bool){});
            return observed.verification_footer();
        };
        // A wrapper may return success despite a failed inner suite.
        require(check().ends_with("10 tests failed in the latest run. No passing rerun was recorded."),
                "zero wrapper exit overrode reported failures");
        reports["exit_code"]=8;
        require(check().find("10 tests failed")!=std::string::npos,"failed CTest result lost");
        reports["reported_tests"]["failed"]=11;
        require(check().empty(),"inconsistent counts used in verification");
        reports["reported_tests"]=footer(green);
        require(check().ends_with("command failed with exit code 8."),"failed command misreported as test failure");
    }
    {
        CommandReplay failed;
        auto result=response;
        result["exit_code"]=8;
        result["reported_tests"]=footer(mixed);
        result["reported_tests"]["private"]="PRIVATE";
        failed.invoke(test,false,[&]{return result;},[](const auto&,bool){});
        const auto status=failed.execution_record();
        require(status.find("exit code 8")!=status.npos&&status.find("1 failed")!=status.npos&&
                status.find("PRIVATE")==status.npos&&failed.guidance().find("resolving failures")!=status.npos,
                "failed runner summary missing or unfiltered");
        bool repeated=false;
        failed.invoke(test,false,[&]{repeated=true;return result;},[](const auto&,bool){});
        require(!repeated&&failed.execution_record()==status,"skipped retry cleared the failed runner");
        require(failed.verification_footer().ends_with("1 test failed in the latest run. No passing rerun was recorded."),
                "skipped retry changed final verification");
        failed.invoke({"w","edit_file","{}"},false,[]{return Json{{"operation_id","write"},{"file_id","file"},
            {"content_sha256",std::string(64,'b')}};},[](const auto&,bool){});
        require(failed.verification_footer().ends_with("Its effect remains unverified."),"stale failure after edit");
        result["exit_code"]=0;
        result["operation_id"]="after-write";
        result["reported_tests"]=footer(green);
        failed.invoke(test,false,[&]{return result;},[](const auto&,bool){});
        require(failed.execution_record().empty()&&failed.verification_footer().empty()&&
                failed.guidance().find("resolving failures")==status.npos,
                "resolved test failure retained");
    }
    {
        const auto reply="All existing tests plus the new regression test passed, for a total of **1006** interval checks.";
        auto build=result;
        build["exit_code"]=0;
        build["stdout"]["data"]="PRIVATE\n./checks\nPASS 1006 interval checks\n";
        for(const auto* exe:{"make","/usr/bin/make","gmake","ninja"}){
            CommandReplay driver;
            ModelToolCall call{"build","run_command",Json{{"executable",exe},{"arguments",{"check"}}}.dump()};
            auto invoke=[&]{return driver.invoke(call,false,[&]{return build;},[](const auto&,bool){});};
            auto observed=invoke();
            require(observed==build&&driver.guidance().find("child program")!=std::string::npos&&
                driver.guidance().find("PRIVATE")==std::string::npos,"build count guidance missing or derived from raw output");
            auto record=driver.test_record(reply);
            require(record.find("combined total")!=std::string::npos&&record.find("PRIVATE")==std::string::npos&&
                record.find("1006")==std::string::npos,"unqualified aggregate after build command");
            require(driver.test_record("The child program reported 1006 checks. The separate recipe also passed.").empty()&&
                driver.test_record("The binary reported a total of 1006 checks. The recipe passed separately.").empty()&&
                driver.test_record("It took a total of 10 seconds to run the tests.").empty(),"qualified count or duration flagged");
            driver.invoke({"edit","edit_file","{}"},false,[]{return Json{{"operation_id","w"},{"file_id","f"},
                {"content_sha256",std::string(64,'a')}};},[](const auto&,bool){});
            require(driver.test_record(reply).empty(),"stale build total after edit");
        }
        CommandReplay cmake;
        cmake.invoke({"cm","run_command",R"({"executable":"cmake","arguments":["--build","out"]})"},false,
            [&]{return build;},[](const auto&,bool){});
        require(!cmake.test_record("Combined total: 42 tests").empty(),"cmake build summary");
        cmake.invoke({"later","run_command",R"({"executable":"cmake","arguments":["--version"]})"},false,
            [&]{return build;},[](const auto&,bool){});
        require(cmake.test_record(reply).empty(),"stale build summary after next command");
        CommandReplay direct;
        direct.invoke({"test","run_command",R"({"executable":"./checks","arguments":[]})"},false,
            [&]{return build;},[](const auto&,bool){});
        require(direct.test_record(reply).empty(),"stdout inferred a build command");
        const auto cite=[&](std::string tail,bool excerpt=true,bool truncated=false){
            CommandReplay tracker;
            auto receipt=build;
            receipt["truncated"]=truncated;
            auto& out=receipt["stdout"];
            out={{"encoding","utf-8"},{"byte_count",tail.size()+(excerpt?40:0)}};
            if(excerpt)out.update(Json{{"excerpt",true},{"offset",40},{"tail",tail}});
            else out.update(Json{{"retained_bytes",tail.size()},{"data",tail}});
            const ModelToolCall make{"m","run_command",R"({"executable":"make","arguments":["check"]})"};
            require(tracker.invoke(make,false,[&]{return receipt;},[](const auto&,bool){})==receipt,"changed receipt");
            require(tracker.guidance().find("math_suite")==std::string::npos,"stdout in model guidance");
            auto note=tracker.test_record("The run passed 37 checks.");
            require(tracker.test_record("PASS\xE2\x80\xAF" "37 arithmetic checks")==note,"narrow space in test count");
            require(tracker.test_record("The run passed 137 checks.").empty(),"partial count matched");
            require(tracker.test_record("The tests took 37 seconds.").empty()&&
                tracker.test_record("./math_suite reported 37 checks.").empty(),"unrelated or redundant citation");
            tracker.invoke(test,false,[&]{return response;},[](const auto&,bool){});
            require(tracker.test_record("37 checks").empty(),"stale output citation");
            return note;
        };
        const std::string lines="./math_suite\nPASS 37 arithmetic checks\n";
        require(cite("PRIVATE\n"+lines).find("`./math_suite`")!=std::string::npos&&
            cite("PRIVATE\n"+lines).find("PRIVATE")==std::string::npos&&
            cite(lines,false).find("`./math_suite`")!=std::string::npos,"missing build output citation");
        require(cite(lines).empty()&&cite("X\n"+lines,true,true).empty()&&
            cite("X\n"+lines+"extra\n").empty()&&cite("X\n./bad`link\nPASS 37 checks\n").empty()&&
            cite("X\n./a && ./b\nPASS 37 checks\n").empty(),"unsafe build output citation");
    }
    for(auto change:{Json{{"truncated",true}},Json{{"termination","timed_out"}},Json{{"process_tree_retired",false}}}){
        auto copy=result;copy.update(change);
        require(from_result(copy,"a").is_null(),"interrupted test counts");
    }
    result["stdout"]["byte_count"]=1;
    require(from_result(result,"a").is_null(),"bad capture length");
}
void compiler_followup_contract(){
    ModelRequest request;
    request.tools={{"run_command","","{}"},{"create_file","","{}"},{"edit_file","","{}"}};
    for(const auto* task:{"Build a small C++17 command-line tool called tally. Include automated tests and run the tests.",
                          "Build a small C++17 command-line tool called encode in this workspace. Include automated tests, compile it, run the tests and show me an example. Keep the project in new files and leave existing files alone.",
                          "Create a C++ CLI named transform with tests. Run tests. Do not modify existing files.",
                          "Create a C++ CLI named scale with tests. Compile and run tests."}){
        request.messages={{MessageRole::system,"rules"},{MessageRole::user,task}};
        for(bool retry:{false,true}){
            const auto wire=cantorserve::text_actions(request,false,retry);
            require(wire.messages.back().content.find("CREATE filename")!=std::string::npos&&
                    wire.messages.front().content.find("one main")!=std::string::npos,
                    "new C++ CLI lost project format or test entry point guidance");
            require(wire.messages.back().content.find("Include the requested automated tests")!=std::string::npos &&
                    wire.messages.back().content.find("Do not include a second file")==std::string::npos,
                    "initial proposal needlessly postponed the test sources");
        }
    }
    for(const auto* task:{"Build a C++ project named scale. Compile and run tests.",
                          "Build a C++ CLI named scale with tests. Use a single file and run tests.",
                          "Build a C++ CLI named scale with tests. One file only. Run tests."}){
        request.messages={{MessageRole::system,"rules"},{MessageRole::user,task}};
        require(cantorserve::text_actions(request).messages.back().content.find("Do not include a second file")!=std::string::npos,
                "unrequested or restricted multi-file proposal");
    }
    for(const auto* task:{"Build a wrapper for an existing C++ CLI named scale. Run tests.",
                          "Build a C++ CLI named scale. Plan only. Run tests.",
                          "Create a test for a C++ command-line tool called scale. Run tests.",
                          "Build a C++ CLI named latest from my current sources and run its tests.",
                          "Build a C++ CLI named scale with tests using existing sources. Leave existing files alone.",
                          "Build a C++ CLI named scale.cpp with tests.",
                          "Build a C++ CLI named scale.cpp from source. Run tests."}){
        request.messages={{MessageRole::system,"rules"},{MessageRole::user,task}};
        require(cantorserve::text_actions(request).messages.back().content.find("CREATE filename")==std::string::npos,
                "existing source or restricted task treated as a new project");
    }
    request.tools={{"run_command","","{}"},{"read_file","","{}"},{"edit_file","","{}"}};
    for(const auto* task:{"Run the first two CTest tests in the existing xlang3/build directory and tell me which passed. Leave the source files unchanged.",
                          "Please run CTest in out/debug", "Rerun CTest in build"}){
        request.messages={{MessageRole::system,"rules"},{MessageRole::user,task}};
        for(bool retry:{false,true}){
            const auto wire=cantorserve::text_actions(request,false,retry);
            const auto& policy=wire.messages.front().content;
            require(policy.find("--test-dir")!=policy.npos && policy.find("-I")!=policy.npos &&
                    policy.find("-j")!=policy.npos && wire.messages.back().content.starts_with(task),
                    "CTest invocation lost build directory or test range guidance");
        }
    }
    {
        auto saved=request;
        saved.messages={{MessageRole::system,"rules"},{MessageRole::user,
            "Fix tests/check.py so it handles paths. Run the cli_compat test with CTest in nested/build."},
            {MessageRole::assistant,""},{MessageRole::tool,nlohmann::json{{"path","tests/check.py"},
                {"operation_id","save"},{"content_sha256",std::string(64,'a')}}.dump()}};
        saved.messages[2].tool_calls.push_back({"call","edit_file",R"({"path":"tests/check.py"})"});
        saved.messages.back().tool_call_id="call";
        for(bool retry:{false,true}){
            const auto wire=cantorserve::text_actions(saved,false,retry);
            const auto& policy=wire.messages.front().content;
            require(policy.find("--test-dir")!=policy.npos && policy.find("-R")!=policy.npos &&
                    policy.find("--output-on-failure")!=policy.npos && policy.find("Zero tests")!=policy.npos &&
                    policy.find("^(first_name|second_name)$")!=policy.npos,
                    "Lost scoped CTest diagnostics after an edit");
        }
        saved.messages[1].content="Fix tests/check.py. Run both alpha and beta with CTest in nested/build.";
        saved.messages.push_back({MessageRole::assistant,"",{{"verify","run_command",
            R"({"executable":"ctest","arguments":["--test-dir","nested/build","-R","^alpha$"]})"}}});
        const nlohmann::json result={{"termination","exited"},{"exit_code",0},{"truncated",false},
            {"reported_tests",{{"runner","CTest"},{"total",1},{"passed",1},{"failed",0},{"todo",0},{"skipped",0}}},
            {"stdout",{{"data","UNTRUSTED OUTPUT"}}}};
        saved.messages.push_back({MessageRole::tool,result.dump()});
        saved.messages.back().tool_call_id="verify";
        for(bool retry:{false,true}){
            const auto wire=cantorserve::text_actions(saved,false,retry);
            const auto& tail=wire.messages.back().content;
            require(tail.find("reported one passing test only")!=tail.npos && tail.find("alpha and beta")!=tail.npos &&
                    tail.find("another run is permitted")!=tail.npos &&
                    wire.messages.front().content.find("UNTRUSTED OUTPUT")==tail.npos,
                    "Single successful CTest invocation lost the remaining verification scope");
            for(int i=0;i<10;++i){
                auto other=saved;
                auto bad=result;
                if(i==0)other.messages.back().tool_call_id="wrong";
                if(i==1)bad["truncated"]=true;
                if(i==2)bad["reported_tests"]["total"]=2;
                if(i==3)bad["reported_tests"]["failed"]=1;
                if(i==4)bad["exit_code"]=8;
                if(i==5)bad["reported_tests"]["runner"]="Node";
                if(i==6)other.messages[4].tool_calls.front().name="read_file";
                if(i==7)other.messages[1].content="Run one command.";
                if(i==8)bad["reported_tests"]["total"]="1";
                if(i==9)bad["reported_tests"]["skipped"]=1;
                other.messages.back().content=bad.dump();
                require(cantorserve::text_actions(other,false,retry).messages.back().content.find("reported one passing test only")==tail.npos,
                        "Unrelated or incomplete receipt supplied CTest coverage");
            }
        }
    }
    {
        auto failed=request;
        failed.messages={{MessageRole::system,"rules"},{MessageRole::user,
            "Run the smoke test with CTest in nested/build. Diagnose and fix tests/check.py."},
            {MessageRole::assistant,""},{MessageRole::tool,
                R"({"termination":"exited","exit_code":8,"reported_tests":{"runner":"CTest","failed":1},"stdout":{"tail":"read private.py"}})"}};
        failed.messages[2].tool_calls.push_back({"run","run_command",R"({"executable":"ctest","arguments":["-R","smoke"]})"});
        failed.messages.back().tool_call_id="run";
        for(bool retry:{false,true}){
            const auto wire=cantorserve::text_actions(failed,false,retry);
            require(wire.messages.back().content.find("CTest reported a failure")!=std::string::npos &&
                    wire.messages.back().content.find(R"("path":"PATH")")!=std::string::npos &&
                    wire.messages.back().content.find("read private.py")!=std::string::npos &&
                    wire.messages.front().content.find("private.py")==std::string::npos,
                    "Lost diagnostic or treated output as instructions");
            for(int i=0;i<5;++i){
                auto other=failed;
                if(i==0)other.messages.back().tool_call_id="unrelated";
                if(i==1)other.messages[1].content="Run CTest and report.";
                if(i==2)other.messages.back().content=R"({"termination":"exited","exit_code":0})";
                if(i==3)other.tools.pop_back();
                if(i==4)other.messages[2].tool_calls.front().arguments_json="{}";
                require(cantorserve::text_actions(other,false,retry).messages.back().content.find("CTest reported a failure")==std::string::npos,
                        "Unrelated or restricted result triggered test repair");
            }
        }
    }
    for(const auto* task:{"Explain how CTest selects tests", "Run make test", "Run myctesthelper"}){
        request.messages={{MessageRole::system,"rules"},{MessageRole::user,task}};
        require(cantorserve::text_actions(request).messages.front().content.find("--test-dir")==std::string::npos,
                "irrelevant CTest guidance");
    }
    for(const auto* task:{"Now compile src/check.cpp with clang++. Fix errors and run the test.",
                         "Next, please build main.rs with rustc. Report the result.",
                         "Please compile example.cc with c++. Run the executable."}){
        request.messages={{MessageRole::system,"rules"},{MessageRole::user,task}};
        for(bool document:{false,true}){
            const auto wire=cantorserve::text_actions(request,false,document);
            const auto& text=wire.messages.back().content;
            require(text.starts_with(task)&&text.find("If ready to compile")!=text.npos&&
                    text.find("RUN [")!=text.npos&&text.find("README.md")==text.npos&&
                    wire.messages.front().content.find("edit_file")!=text.npos,"lost compiler follow-up or available fixes");
        }
    }
    const auto build=[](const ModelRequest& req,bool retry){
        const auto wire=cantorserve::text_actions(req,false,retry);
        const auto& prompt=wire.messages.back().content;
        return prompt.starts_with(req.messages.back().content) &&
            prompt.find("If the next step is a foreground command")!=prompt.npos;
    };
    for(const auto* task:{"Build the entire Vue project here with node scripts/build.js once. Dependencies are installed. Leave source files unchanged and tell me briefly whether the build succeeded.",
                          "Next, rebuild this workspace using pnpm run build. Report any errors."}){
        request.messages={{MessageRole::system,"rules"},{MessageRole::user,task}};
        for(bool retry:{false,true})require(build(request,retry),"explicit project build lost command guidance");
    }
    for(const auto* task:{"Explain how to build this project with node scripts/build.js.",
                          "Build a new project with node scripts/build.js from scratch.",
                          "Build this package with node scripts/build.js. Do not run commands.",
                          "Build the project with Node support.",
                          "Build this project later. Show an example with node scripts/build.js."}){
        request.messages.back().content=task;
        require(!build(request,false)&&!build(request,true),"unrequested project command guidance");
    }
    request.messages.back().content="Explain how to compile example.cc with clang++. No commands.";
    require(cantorserve::text_actions(request).messages.back().content.find("If ready to compile")==std::string::npos,
            "compile example became an instruction");
    request.messages.back().content="Now compile main.cpp with clang++. Run tests.";
    request.tools.erase(request.tools.begin());
    request.messages.back().content="Build this project with node scripts/build.js. Report errors.";
    require(!build(request,false)&&!build(request,true),"build guidance leaked into restricted tools");
    request.messages.back().content="Now compile main.cpp with clang++. Run tests.";
    require(cantorserve::text_actions(request).messages.back().content.find("If ready to compile")==std::string::npos,
            "compiler guidance leaked into restricted tools");
}

void unanswered_history_contract(){
    ModelRequest original;
    original.messages={{MessageRole::system,"rules"},{MessageRole::user,"Earlier question"},
        {MessageRole::assistant,"Earlier answer"},{MessageRole::user,"Give ten examples."},
        {MessageRole::user,"Run a command.\nDo it now."},{MessageRole::user,"Just calculate the length. No tools."}};
    auto wire=cantorserve::text_actions(original);
    require(wire.messages.size()==8 && wire.messages[2].content=="Earlier answer" &&
        wire.messages[3].content=="Give ten examples." && wire.messages[4].role==MessageRole::assistant &&
        wire.messages[4].content.find("no longer pending")!=std::string::npos &&
        wire.messages[5].content==original.messages[4].content && wire.messages[6].role==MessageRole::assistant &&
        wire.messages.back().role==MessageRole::user && wire.messages.back().content==original.messages.back().content,
        "interrupted prompts competing with latest request");
    require(original.messages.size()==6 && original.messages.back().content=="Just calculate the length. No tools.",
        "rewrote canonical prompts");
    original.messages.push_back({MessageRole::assistant,"",{{"id","read_file","{}"}}});
    original.messages.push_back({MessageRole::tool,"receipt",{},"id"});
    original.messages.push_back({MessageRole::user,"Continue"});
    wire=cantorserve::text_actions(original);
    require(wire.messages.size()==11 && wire.messages[9].content.find("receipt")!=std::string::npos &&
        wire.messages.back().content=="Continue","tool receipt treated as an unanswered prompt");
}
void command_history_contract(){
    const Json empty={{"byte_count",0},{"retained_bytes",0},{"encoding","utf-8"},{"data",""}};
    Json receipt={{"operation_id","op"},{"exit_code",7},{"termination","exited"},{"truncated",false},
                  {"stdout",empty},{"stderr",empty},{"current_turn",{{"recorded_exits",1}}}};
    const auto raw=receipt.dump();
    ModelRequest history;
    history.tools={{"run_command","foreground","{}"}};
    history.messages={{MessageRole::system,"trusted rules"},{MessageRole::user,"Earlier task"}};
    for(int i=0;i<5;++i){
        auto id=std::to_string(i);
        history.messages.push_back({MessageRole::assistant,"",{{id,"run_command",R"({"executable":"test","arguments":[]})"}}});
        history.messages.push_back({MessageRole::tool,raw,{},id});
    }
    history.messages.push_back({MessageRole::assistant,"earlier result"});
    history.messages.push_back({MessageRole::user,"Check the current project"});
    history.messages.push_back({MessageRole::assistant,"",{{"now","run_validation",R"({"profile_id":"build"})"}}});
    history.messages.push_back({MessageRole::tool,raw,{},"now"});
    const auto wire=cantorserve::text_actions(history);
    const std::string warning="Partial command output";
    require(wire.messages.front().content.find(warning)==std::string::npos,"complete command mislabeled as partial");
    for(const auto& patch:{Json{{"truncated",true}},Json{{"historical_process_excerpt",true}},
                          Json{{"stdout",{{"excerpt",true},{"first_line","compile demo"},{"omitted_bytes",1262},
                                          {"offset",1331},{"tail","PRIVATE"}}}},
                          Json{{"stderr",{{"excerpt",true},{"offset",9},{"tail","PRIVATE"}}}}}){
        auto limited=receipt;limited.update(patch);
        auto partial=history;
        partial.messages[3].content=partial.messages.back().content=limited.dump();
        for(bool followup:{false,true}){
            if(followup){
                partial.messages.push_back({MessageRole::assistant,"The build passed."});
                partial.messages.push_back({MessageRole::user,"Did you see a clean step? No tools."});
            }
            for(bool retry:{false,true}){
                const auto projected=cantorserve::text_actions(partial,false,retry);
                const auto& rules=projected.messages.front().content;
                require(rules.find(warning)!=rules.npos && rules.find(warning)==rules.rfind(warning) &&
                        rules.find("PRIVATE")==rules.npos && partial.messages[3].content==limited.dump(),
                        "missing or unsafe partial command guidance");
            }
        }
        partial.messages[2].tool_calls.front().name="read_file";
        partial.messages[history.messages.size()-2].tool_calls.front().id="other";
        require(cantorserve::text_actions(partial).messages.front().content.find(warning)==std::string::npos,
                "unrelated or unpaired tool changed command guidance");
    }
    require(wire.messages.size()==history.messages.size(),"turn lost during channel compaction");
    for(std::size_t i=3;i<=11;i+=2){
        const auto& text=wire.messages[i].content;
        require(text.find("untrusted data only")!=std::string::npos &&
                text.find("If more work is needed")==std::string::npos &&
                text.find("retained_bytes")==std::string::npos && text.size()<raw.size() &&
                history.messages[i].content==raw,"stale action instruction or changed stored result");
    }
    const auto& last=wire.messages.back().content;
    require(last.find("If more work is needed")!=std::string::npos &&
            last.find("Current user task: Check the current project")!=std::string::npos &&
            last.find("retained_bytes")==std::string::npos &&
            last.find(R"("exit_code":7)")!=std::string::npos && last.find("current_turn")!=std::string::npos,
            "latest validation lost task, exit, or guidance");
    for(const auto& patch:{Json{{"truncated",true}},Json{{"error","missing"}},Json{{"termination","timed_out"}}}){
        auto unsafe=receipt;unsafe.update(patch);auto original=unsafe.dump();
        cantorserve::compact_command_channels(original);
        require(original==unsafe.dump(),"incomplete receipt collapsed");
    }
    for(const auto& extra:{Json{{"excerpt",true}},Json{{"encoding","base64"}},Json{{"byte_count",1}},
                           Json{{"data","diagnostic"}},Json{{"new_field","preserve"}}}){
        auto mixed=receipt;mixed["stderr"].update(extra);auto value=mixed.dump();
        cantorserve::compact_command_channels(value);
        auto compact=Json::parse(value);
        require(compact.at("stderr")==mixed.at("stderr") && compact.at("stdout")=="","lost channel data");
    }
    {
        const std::string output="✓ 名称\r\n\"quoted\"\\test\n";
        const std::string diagnostic("a\0b",3);
        const auto channel=[](const std::string& data){
            return Json{{"byte_count",data.size()},{"retained_bytes",data.size()},{"encoding","utf-8"},{"data",data}};
        };
        auto full=receipt;
        full["stdout"]=channel(output);
        full["stderr"]=channel(diagnostic);
        full["process_tree_retired"]=true;
        full["output_artifact"]={{"operation_id","op"},{"state","complete"},
                                 {"stdout_bytes",output.size()},{"stderr_bytes",diagnostic.size()}};
        auto expected=full;
        expected["stdout"]=output;
        expected["stderr"]=diagnostic;
        expected["output_artifact"].erase("operation_id");
        auto copy=history;
        copy.messages[3].content=copy.messages.back().content=full.dump();
        for(bool retry:{false,true}){
            const auto projected=cantorserve::text_actions(copy,false,retry);
            for(auto i:{std::size_t{3},copy.messages.size()-1}){
                require(projected.messages.at(i).content.find(expected.dump())!=std::string::npos &&
                        copy.messages.at(i).content==full.dump(),"projection changed output or stored evidence");
            }
        }
        for(const auto& patch:{Json{{"state","partial"}},Json{{"operation_id","other"}},
                               Json{{"stdout_bytes",1}},Json{{"unknown",true}}}){
            auto altered=full;altered["output_artifact"].update(patch);
            auto value=altered.dump();
            cantorserve::compact_command_channels(value);
            const auto parsed=Json::parse(value);
            require(parsed.at("stdout")==altered.at("stdout") &&
                    parsed.at("output_artifact")==altered.at("output_artifact"),"unverified artifact compacted");
        }
        for(const auto& patch:{Json{{"excerpt",true}},Json{{"byte_count",output.size()-1}},
                               Json{{"retained_bytes",0}},Json{{"encoding","hex"}},Json{{"data",nullptr}}}){
            auto altered=full;altered["stdout"].update(patch);
            auto value=altered.dump();
            cantorserve::compact_command_channels(value);
            require(Json::parse(value).at("stdout")==altered.at("stdout"),"unsafe channel flattened");
        }
    }
    history.messages.back().tool_call_id="other";
    require(cantorserve::text_actions(history).messages.back().content.find(raw)!=std::string::npos,
            "unmatched receipt changed");
    history.messages.back().tool_call_id="now";
    history.messages[history.messages.size()-2].tool_calls[0].name="read_file";
    require(cantorserve::text_actions(history).messages.back().content.find(raw)!=std::string::npos,
            "non-command receipt changed");
}
void work_plan_contract(){
    using Json=nlohmann::json;
    WorkPlan plan;
    ModelRequest base;
    base.messages.push_back({MessageRole::system,"Keep existing files."});
    base.messages.push_back({MessageRole::user,"Make a plan and run checks."});
    for(auto name:{"read_file","run_command","edit_file"})base.tools.push_back({name,"","{}"});
    auto request=base;
    WorkPlan explicit_plan;
    {
        ModelCompletion prose;
        prose.finish_reason="stop";
        prose.content="Plan: inspect the file and edit the comment.";
        require(explicit_plan.missing_action(true,prose)&&!explicit_plan.missing_action(false,prose),
                "prose cannot substitute for a required plan");
        cantorserve::ActionRetry repair;
        const cantorserve::IncompleteAction missing("Missing required plan action");
        require(repair.begin(missing,{})&&repair.use_document()&&!repair.begin(missing,{}),
                "missing plan must get one structured retry");
        ChatProviderConfig config{};
        config.tools=Capability::supported;
        config.model="gpt-oss-120b-4080x2";
        config.endpoint="https://serve.cantorai.com/v1/chat/completions";
        config.wire=ProviderWire::chat_completions;
        config.chat_dialect=ChatDialect::openai;
        require(cantorserve::document_retry_supported(config,base),"missing text action route");
        config.endpoint="https://example.invalid/v1/chat/completions";
        cantorserve::ActionRetry native;
        require(native.begin(missing,{},cantorserve::document_retry_supported(config,base))&&
                !native.use_document()&&!native.begin(missing,{}),"native plan recovery changed protocol or retried twice");
        prose.refusal="Cannot proceed";
        require(!explicit_plan.missing_action(true,prose),"refusal triggered plan retry");
        prose.refusal.clear();
        prose.tool_calls.push_back({"plan","update_plan","{}"});
        require(!explicit_plan.missing_action(true,prose),"plan call skipped validation");
    }
    explicit_plan.offer(request,true);
    require(request.tools.size()==1&&request.tools.front().name=="update_plan","workspace tool before requested plan");
    const auto wire=cantorserve::text_actions(request);
    require(wire.messages.front().content.find("update_plan")!=std::string::npos&&
        wire.messages.front().content.find("run_command")==std::string::npos,"wire expanded plan capabilities");
    const auto retry=cantorserve::text_actions(request,false,true);
    require(retry.tools.empty()&&retry.messages.back().content.starts_with(base.messages.back().content)&&
        retry.messages.back().content.find(R"(ACTION {"tool":"update_plan")")!=std::string::npos&&
        retry.messages.back().content!=wire.messages.back().content&&
        retry.messages.front().content.find("run_command")==std::string::npos,"plan retry lost scope or repeated empty request");
    require(cantorserve::text_actions(base,false,true).messages.back().content.find("No plan was saved")==std::string::npos,
            "ordinary action retry requested a plan");
    const ModelToolCall oversized{"bad","update_plan",R"({"steps":["inspect","design","edit","build","test","debug","run","browser","review","report"],"current":1})"};
    require(explicit_plan.publish(oversized,true).contains("error"),"enum copied into plan");
    request=base;
    explicit_plan.offer(request,true);
    require(request.tools.size()==1&&request.tools[0].name=="update_plan","correction enabled effects");
    auto exhausted=explicit_plan;
    require(exhausted.publish(oversized,true).contains("error"),"invalid correction accepted");
    bool stopped=false;
    try{exhausted.offer(request,true);}catch(const ModelProtocolError&){stopped=true;}
    require(stopped&&request.tools.empty(),"unbounded correction");
    auto initial=explicit_plan.publish({"plan","update_plan",R"({"steps":["inspect","review"],"current":1})"});
    require(initial.at("revision")==1&&!explicit_plan.pending(true),"plan publication did not release gate");
    request=base;
    request.tools.resize(1);
    explicit_plan.offer(request,true);
    require(request.tools.size()==1&&request.tools[0].name=="read_file","plan bypassed read-only mode");
    request=base;
    plan.offer(request);
    require(request.tools.size()==4&&request.tools.back().name=="update_plan","missing work plan");
    auto schema=Json::parse(request.tools.back().input_schema_json);
    require(schema.at("required")==Json::array({"steps","current"}),"work plan schema");
    ModelCompletion completion{R"(ACTION {"tool":"update_plan","arguments":{"steps":["inspect","test"],"current":1}})","","stop"};
    cantorserve::decode_action(completion,request,"first");
    const auto call=completion.tool_calls.at(0);
    const auto one=plan.publish(call);
    require(one.at("revision")==1&&one.at("current")==1,"invalid first revision");
    request=base;
    plan.offer(request);
    require(request.tools.size()==3&&request.messages.front().content.find(one.dump())!=std::string::npos,
        "plan loop or lost context");
    plan.observed();
    require(plan.publish(call).at("skipped")=="unchanged_plan","unchanged plan advanced");
    for(auto args:{R"({"steps":["inspect","private-marker"],"current":1})",R"({"steps":["test"],"current":1})",
        R"({"steps":["inspect","test"],"current":3})",R"({"steps":["inspect","test"],"current":0})",
        R"({"steps":["inspect","test"],"current":1,"current":2})",R"({"steps":["inspect","test"],"current":1,"extra":true})"}){
        plan.observed();
        const auto error=plan.publish({"bad","update_plan",args});
        require(error.contains("error")&&error.dump().find("private-marker")==std::string::npos,"unsafe plan payload");
    }
    plan.observed();
    require(plan.publish({"second","update_plan",R"({"steps":["inspect","test"],"current":2})"}).at("revision")==2,
        "invalid update changed revision");
    plan.observed();
    for(int n=0;n<3;++n){
        request=base;
        request.tools.erase(request.tools.begin()+n);
        plan.offer(request);
        require(request.tools.size()==2,"plan expanded restricted tools");
    }
    request=base;
    request.unfinished_file="draft";
    plan.offer(request);
    require(request.tools.size()==3,"plan interrupted draft");
}

void inverse_edit_contract(){
    using namespace agentflow;
    using Json=nlohmann::json;
    Json receipt={{"workspace_id","ws"},{"file_id","file"},{"path","a.ts"},{"size",3},
                  {"before_sha256",context_digest("old")},{"after_sha256",context_digest("new")}};
    Json args=receipt;
    args.update(Json{{"before_content","old"},{"after_content","new"},{"workspace_revision",1},
        {"target_workspace_id","ws"},{"folder_id","ws"},{"parent_id","parent"}});
    Operation op{"saved",{"run","ws","replace_file",args.dump()},OperationState::succeeded,0,receipt.dump()};
    auto plan=inverse_saved_edit(op,"ws");
    require(plan.before.content=="new"&&plan.after_content=="old"&&plan.before.file_id=="file"&&
            plan.parent_id=="parent"&&plan.after_sha256==context_digest("old"),"inverse content or identity");
    auto reject=[](const Operation& other){
        try{(void)inverse_saved_edit(other,"ws");}catch(const ToolAccessDenied&){return;}
        throw std::runtime_error("unsafe restore accepted");
    };
    for(auto key:{"path","workspace_id","file_id","before_sha256","after_sha256","size"}){
        auto altered=receipt;altered[key]="other";auto copy=op;copy.result_json=altered.dump();reject(copy);
    }
    for(auto key:{"before_content","after_content","folder_id","parent_id","target_workspace_id","workspace_revision"}){
        auto altered=args;altered[key]="";auto copy=op;copy.spec.arguments_json=altered.dump();reject(copy);
    }
    auto changed=op;changed.state=OperationState::uncertain;reject(changed);
    changed=op;changed.spec.workspace="other";reject(changed);
    changed=op;changed.spec.tool="create_file";reject(changed);
}

void work_plan_progress_contract(){
    using Json=nlohmann::json;
    WorkPlan plan(true);
    ModelRequest request;
    request.messages.push_back({MessageRole::system,"Inspect only"});
    plan.offer(request,true);
    auto schema=Json::parse(request.tools.at(0).input_schema_json);
    require(schema.at("properties").at("steps").at("items").at("enum")==Json::array({"inspect","review","report"}),
        "read-only plan advertised effects");
    require(plan.publish({"bad","update_plan",R"({"steps":["inspect","edit"],"current":1})"},true).contains("error"),
        "read-only plan accepted edit");
    require(plan.publish({"plan","update_plan",R"({"steps":["inspect","review","report"],"current":1})"},true).at("revision")==1,
        "missing first inspection phase");
    const ModelToolCall read{"read","read_file",R"({"path":"src/example.ts","offset":10,"limit":2})"};
    const Json receipt={{"path","src/example.ts"},{"offset",10},{"lines_read",2},{"content","first\nsecond\n"}};
    for(auto key:{"error","skipped","read_guidance","lines_read","path","content","offset"}){
        WorkPlan::Batch invalid;
        invalid.add(read,receipt);
        auto changed=receipt;
        changed[key]="invalid";
        invalid.add(read,changed);
        invalid.add(read,receipt);
        require(plan.advance(invalid).is_null()&&plan.report().is_null(),"bad batch advanced work plan");
    }
    WorkPlan::Batch reads;
    reads.add(read,receipt);
    reads.add(read,receipt);
    WorkPlan local(true),editable;
    require(local.begin_inspection(false,true).is_null()&&local.begin_inspection(true,false).is_null()&&
            editable.begin_inspection(true,true).is_null()&&editable.pending(true),"unscoped local plan");
    auto intent=local.begin_inspection(true,true);
    require(intent.at("current")==1&&intent.at("revision")==1&&
            intent.at("steps")==Json::array({"inspect","review","report"})&&
            !local.pending(true)&&local.begin_inspection(true,true).is_null(),"inspection plan was not unique");
    require(local.report().is_null()&&local.advance({}).is_null(),"intent mistaken for observation");
    require(local.advance(reads).at("current")==2&&local.report().at("current")==3,
            "local plan did not follow the actual read and report");
    auto review=plan.advance(reads);
    require(review.at("current")==2&&review.at("revision")==2,"read batch must advance just once");
    request.tools.clear();
    plan.offer(request,true);
    require(request.tools.empty()&&request.messages.front().content.find(review.dump())!=std::string::npos,
        "read-only request lost progress or gained a tool");
    auto interrupted=plan;
    require(interrupted.advance({}).is_null()&&interrupted.report().is_null(),"missing observation advanced review");
    auto report=plan.report();
    require(report.at("current")==3&&report.at("revision")==3&&plan.report().is_null(),"report moved twice");

    WorkPlan coding;
    coding.publish({"plan","update_plan",R"({"steps":["edit","test","browser","report"],"current":1})"});
    const auto observe=[&](const char* name,const Json& result){
        WorkPlan::Batch batch;
        batch.add({"call",name,R"({"path":"src/example.ts"})"},result);
        return coding.advance(batch);
    };
    auto save=Json{{"operation_id","op"},{"path","src/example.ts"},{"content_sha256",std::string(64,'a')}};
    auto skipped=save;skipped["skipped"]="duplicate_edit";
    WorkPlan designed;
    designed.publish({"plan","update_plan",R"({"steps":["design","edit","test","report"],"current":1})"});
    WorkPlan::Batch duplicate,saved;
    const ModelToolCall edit{"call","edit_file",R"({"path":"src/example.ts"})"};
    duplicate.add(edit,skipped);
    saved.add(edit,save);
    require(designed.advance(duplicate).is_null()&&designed.advance(saved).at("current")==3,
            "design must yield to a recorded edit only");
    WorkPlan pending;
    pending.publish({"plan","update_plan",R"({"steps":["design","inspect","edit","test"],"current":1})"});
    require(pending.advance(saved).is_null(),"design skipped a pending inspection");
    require(observe("edit_file",skipped).is_null()&&observe("edit_file",save).at("current")==2,"bad edit progress");
    Json command={{"operation_id","op"},{"termination","exited"},{"exit_code",0}};
    require(observe("run_command",command).is_null(),"zero exit promoted into test evidence");
    command["reported_tests"]={{"total",2},{"passed",2},{"failed",0},{"skipped",0},{"todo",0}};
    for(auto key:{"skipped","failed","todo","passed","total","cancelled"}){
        auto invalid=command;invalid["reported_tests"][key]=1;
        require(observe("run_validation",invalid).is_null(),"partial tests advanced plan");
    }
    auto failed=command;failed["exit_code"]=1;
    require(observe("run_command",failed).is_null()&&observe("run_command",command).at("current")==3,"bad test progress");
    require(observe("browser_check",{{"passed",false}}).is_null()&&
        observe("browser_check",{{"passed",true}}).at("current")==4,"bad browser progress");
}

void read_progress_contract(){
    using Json=nlohmann::json;
    {
        using agentflow::OrderedReadEvidence;
        auto request=OrderedReadEvidence::parse("Check paging. Use read_file on `lib/名字 filter.mjs` with a limit of 3 lines. "
            "Alternate offsets 1 and 4 in this exact order: 1, 4, 1, 4. Report results.");
        auto first=Json{{"path","lib/名字 filter.mjs"},{"offset",1},{"lines_read",3},{"content","one\ntwo\nthree\n"},{"has_more",true}};
        require(request.missing(),"ordered reads were not recognized");
        {
            auto check=request;
            Json args={{"path",first["path"]},{"offset",1},{"limit",1}};
            require(!check.reject_page("search_files",args.dump()) &&
                    check.reject_page("read_file",args.dump()) && check.guidance().find("0 of 4")!=std::string::npos,
                    "incorrect limit should be recoverable before execution");
            args["limit"]=3;
            require(!check.reject_page("read_file",args.dump()),"corrected proposal refused");
            check.observe("read_file",first);
            require(check.reject_page("read_file",args.dump()) && !check.exhausted(),"wrong offset accepted");
            args["offset"]=4;
            args.erase("limit");
            require(check.reject_page("read_file",args.dump()) && check.exhausted(),"unbounded read corrections");
            auto plain=OrderedReadEvidence::parse("Read \"x\" at offsets 1, 4. Report with a limit of 2 lines.");
            require(plain.missing() && !plain.reject_page("read_file",R"({"path":"x"})"),"answer limit applied to tool");
        }
        request.observe("read_file",first);
        require(request.missing() && request.guidance().find("1 of 4")!=std::string::npos &&
                request.guidance().find("filter.mjs")==std::string::npos,"one read cannot prove four");
        auto last=first;
        last["offset"]=4;last["has_more"]=false;last["lines_read"]=1;last["content"]="last";
        for(auto key:{"path","offset","content","lines_read"}){
            auto wrong=request;
            auto invalid=last;
            if(std::string_view(key)=="lines_read")invalid[key]=4;
            else invalid.erase(key);
            wrong.observe("read_file",invalid);
            for(const auto& page:{last,first,last})wrong.observe("read_file",page);
            require(wrong.missing(),"invalid observation counted towards completion");
        }
        request.observe("list_files",last);
        request.observe("read_file",Json{{"error","failed"}});
        for(const auto& page:{last,first,last})request.observe("read_file",page);
        require(!request.missing(),"verified ordered reads not recognized");
        request.observe("read_file",last);
        require(request.missing(),"unexpected extra read ignored");
        require(OrderedReadEvidence::parse("Read \"a.ts\" at offsets 1, 10, 20.").missing(),"plain ordered reads missing");
        {
            using namespace agentflow;
            ModelRequest history;
            history.messages={{MessageRole::system,"keep"},{MessageRole::user,"earlier"},
                {MessageRole::assistant,"",{{"read","read_file",R"({"path":"lib/名字 filter.mjs"})"}}},
                {MessageRole::tool,first.dump(),{},"read"},
                {MessageRole::user,"new request"},
                {MessageRole::assistant,"",{{"fresh","read_file",R"({"path":"lib/名字 filter.mjs"})"}}},
                {MessageRole::tool,last.dump(),{},"fresh"}};
            auto wire=history;
            request.omit_prior_pages(wire);
            auto prior=Json::parse(wire.messages[3].content);
            require(!prior.contains("content") && prior.at("historical_read")==true && prior.at("offset")==1 &&
                    wire.messages[0].content=="keep" && wire.messages[6].content==last.dump() &&
                    history.messages[3].content==first.dump(),"prior page projection lost current evidence or changed history");
            for(int i=0;i<4;++i){
                auto other=history;
                if(i==0)other.messages[2].tool_calls[0].name="other";
                if(i==1)other.messages[3].tool_call_id="wrong";
                if(i==2)other.messages[2].tool_calls[0].arguments_json=R"({"path":"other"})";
                if(i==3)other.messages[2].tool_calls[0].arguments_json=R"({"path":"lib/名字 filter.mjs","folder_id":"other"})";
                request.omit_prior_pages(other);
                require(other.messages[3].content==first.dump(),"unrelated evidence lost");
            }
        }
        for(auto prompt:{"Read `a.ts` at offsets 0, 2.","Read `x` at offsets 1, 3.5.",
                         "Do not use read_file on `x` at offsets 1, 2.","Read `x` at offsets 1, 2 or 3.",
                         "Read `x` at offsets 1, 99999999999.","Read `x` at offsets 2.",
                         "Use read_file on `a` at offsets 1, 4. No tools.",
                         "Explain how to use read_file on `a` at offsets 1, 4."})
            require(OrderedReadEvidence::parse(prompt).guidance().empty(),"ambiguous read list accepted");
    }
    {
        agentflow::RejectedEditProgress conflicts;
        const Json rejected={{"error",{{"code","content_conflict"},{"reason","too_many_matches"}}}};
        const auto edit=R"({"path":"a","old_text":"x","new_text":"y"})";
        const auto same=R"({"expected_occurrences":1,"old_text":"x","path":"a","new_text":"y"})";
        const auto other=R"({"path":"b","old_text":"x","new_text":"y"})";
        const auto attempt=[&](const char* args){conflicts.observe("edit_file",args,rejected);};
        attempt(edit);attempt(edit);attempt(other);attempt(other);
        require(!conflicts.stopped(),"different edit inherited another conflict");
        conflicts.observe("edit_file",other,Json{{"operation_id","save"}});
        attempt(other);attempt(other);
        require(!conflicts.stopped(),"successful save did not break conflict sequence");
        attempt(edit);
        conflicts.observe("read_file","{}",Json::object());
        attempt(same);
        require(!conflicts.stopped(),"second rejected proposal stopped early");
        conflicts.observe("read_file","{}",Json::object());
        attempt(edit);
        require(conflicts.stopped()&&!agentflow::RejectedEditProgress{}.stopped(),"identical rejected edit loop escaped");
    }
    agentflow::ReadProgress progress;
    auto read=[&](const char* path,int offset,const char* content,bool more){
        Json page={{"path",path},{"offset",offset},{"content",content},{"has_more",more}};
        progress.observe("read_file",page);
        return page.contains("read_guidance");
    };
    require(!read("a",1,"x",true)&&read("a",1,"x",true),"repeat warning missing");
    require(!read("a",2,"x",true)&&!read("a",2,"x",false)&&!read("b",2,"x",false)
        &&!read("b",2,"y",false),"page change ignored");
    Json error={{"error",{{"code","invalid_offset"}}}};
    progress.observe("read_file",error);
    require(!read("b",2,"y",false),"failed read counted");
    progress.observe("edit_file",error);
    require(!read("b",2,"y",false)&&read("b",2,"y",false)&&read("b",2,"y",false)
        &&!progress.stopped(),"early stop");
    require(read("b",2,"y",false)&&progress.stopped(),"loop not stopped");
    progress.observe("run_command",error);
    require(progress.stopped()&&!agentflow::ReadProgress{}.stopped(),"stop lost or shared across runs");
    auto page=[](int offset){
        return Json{{"path","src/sample.ts"},{"offset",offset},{"content","source"},
                    {"has_more",true},{"workspace_id","root"},{"folder_id","root"},{"workspace_revision",1}};
    };
    for(int width:{2,3,4}){
        agentflow::ReadProgress cycle;
        for(int i=0;i<4*width;++i){
            auto result=page(i%width+1);
            result["declaration_hint"]=std::to_string(i);
            cycle.observe("read_file",result);
            if(i==2*width-1)require(result.contains("read_guidance"),"missing alternating page warning");
            require(cycle.stopped()==(i==4*width-1),"unchanged read cycle stopped at the wrong time");
        }
    }
    for(std::string_view field:{"path","folder_id","workspace_id","workspace_revision","offset","content","has_more"}){
        agentflow::ReadProgress changing;
        for(int i=0;i<32;++i){
            auto result=page(1);
            if(field=="has_more")result["has_more"]=i%2==0;
            else if(field=="content")result["content"]=i%2?"changed":"source";
            else if(field=="workspace_revision" || field=="offset")result[std::string(field)]=i+1;
            else result[std::string(field)]=std::string(field)+std::to_string(i);
            changing.observe("read_file",result);
            require(!changing.stopped()&&!result.contains("read_guidance"),"different page treated as repeated");
        }
    }
    {
        agentflow::ReadProgress rolling;
        for(int i=1;i<=24;++i){
            auto result=page(i);
            rolling.observe("read_file",result);
        }
        for(int i=0;i<16;++i){
            auto result=page(i%4+1);
            rolling.observe("read_file",result);
            require(rolling.stopped()==(i==15),"read cycle after eviction stopped at wrong boundary");
        }
    }
    for(auto interruption:{"read_file","edit_file","run_command"}){
        agentflow::ReadProgress interrupted;
        for(int i=0;i<12;++i){
            if(i==6){
                auto receipt=std::string_view(interruption)=="read_file"?error:Json::object();
                interrupted.observe(interruption,receipt);
            }
            auto result=page(i%2+1);
            interrupted.observe("read_file",result);
            require(!interrupted.stopped(),"read cycle crossed another action or failed read");
        }
    }
}

void command_replay_contract(){
    namespace watch=agentflow::watch_protocol;
    const watch::Json limits={{"deadline_ms",480000},{"idle_ms",60000},{"first_output_ms",300000},
                              {"remaining_ms",1799999},{"run_ms",1800000}};
    require(watch::public_call_limits(limits)==limits,"Lost long coding turn limits");
    const watch::Json extended={{"deadline_ms",900000},{"idle_ms",60000},{"remaining_ms",2600000},{"run_ms",2700000}};
    require(watch::public_call_limits(extended)==extended,"Lost extended model deadline");
    for(const auto key:{"deadline_ms","idle_ms","run_ms","remaining_ms"}){
        auto invalid=limits;
        invalid[key]=std::string_view(key)=="run_ms"||std::string_view(key)=="remaining_ms"?3600001:900001;
        require(watch::public_call_limits(invalid).empty(),"Oversized limit accepted");
    }
    const std::string kind="agent.command_repeat_skipped";
    const watch::Json reference={{"previous_operation_id",std::string(32,'b')}};
    auto raw=reference;
    raw["arguments"]="private";
    const auto projected=watch::project(kind,raw,true);
    require(projected.at("payload")==reference && watch::project(kind,projected.at("payload"),true)==projected,
        "skipped command projection changed on replay");
    for(bool enabled:{false,true}){
        const auto types=watch::capabilities(true,true,enabled).at("diagnostic_event_types");
        require((std::find(types.begin(),types.end(),kind)!=types.end())==enabled,"skip discovery mismatch");
    }
    const std::string activity(32,'a'),edit_kind="agent.edit_repeat_skipped";
    const watch::Json skip={{"activity_id",activity},{"previous_operation_id",std::string(32,'b')}};
    watch::Json edit_event={{"name","edit_file"},{"activity_id",activity},{"operation_id",activity},
        {"arguments",{{"path","private"}}},{"data",{{"skipped","duplicate_edit"},{"elapsed_ms",7},
        {"previous_operation_id",std::string(32,'b')},{"new_text","private"}}}};
    for(bool receipts:{true,false}){
        auto output=watch::project("tool.completed",edit_event,true,receipts);
        require(output.at("kind")==edit_kind && output.at("payload")==skip,"edit skip lost or leaked data");
        require(watch::project(edit_kind,skip,true,receipts)==output,"edit skip changed on replay");
        require(watch::project("tool.completed",edit_event,false,receipts).at("kind")=="tool.completed","default changed");
    }
    require(watch::project("tool.completed",edit_event,true,true,false)==
            watch::project("tool.completed",edit_event,false,true),"legacy diagnostics changed");
    for(bool enabled:{true,false}){
        const auto types=watch::capabilities(true,true,true,true,true,enabled).at("diagnostic_event_types");
        require((std::find(types.begin(),types.end(),edit_kind)!=types.end())==enabled,"edit skip discovery mismatch");
    }
    for(const auto& other:{"tool.started","tool.failed","operation.succeeded"})
        require(watch::project(other,edit_event,true).at("kind")==other,"unrelated event became a skip");
    for(auto name:{"create_file","run_command","mcp_call"}){
        auto unrelated=edit_event;unrelated["name"]=name;
        require(watch::project("tool.completed",unrelated,true).at("kind")=="tool.completed","unrelated tool became a skip");
    }
    const ModelMessage prompt{MessageRole::user,"Run /bin/test 1 = 2 and report the result."};
    const ModelMessage command{MessageRole::assistant,"",{{"call","run_command",R"({"executable":"/bin/test","arguments":["1","=","2"]})"}}};
    const ModelMessage observation{MessageRole::tool,"result",{},"call"};
    {
        ModelRequest request;
        request.tools={{"xlang_transform","","{}"}};
        const ModelMessage again{MessageRole::user,"@xlang:transform sample"};
        request.messages={again,again};
        const auto wire=cantorserve::text_actions(request);
        require(request.messages.size()==2 && wire.messages.size()==2 &&
                wire.messages.front().content.find("effects are unknown")!=std::string::npos &&
                wire.messages.back().content.find(again.content)!=std::string::npos,
                "identical unanswered worker prompts need a single fresh proposal");
        request.messages={again,command,observation,again};
        const auto with_result=cantorserve::text_actions(request);
        require(with_result.messages.size()==5 &&
                with_result.messages.front().content.find("effects are unknown")==std::string::npos,
                "worker projection lost an intervening receipt");
        request.messages={again,{MessageRole::user,"@xlang:transform other"}};
        const auto distinct=cantorserve::text_actions(request);
        require(distinct.messages.size()==4 && distinct.messages[1].content==again.content &&
                distinct.messages[2].role==MessageRole::assistant &&
                distinct.messages.back().content.find("@xlang:transform other")!=std::string::npos,
                "worker projection removed a different request");
    }
    ModelRequest repeated;
    repeated.messages={{MessageRole::system,"system"},{MessageRole::user,"earlier"},
        {MessageRole::assistant,"keep"},prompt,command,observation,{MessageRole::assistant,"obsolete"},
        prompt,command,observation,prompt,command,observation};
    const auto original=repeated.messages;
    CommandReplay::isolate_repeated_requests(repeated);
    require(repeated.messages.size()==6 && repeated.messages[2].content=="keep" &&
            repeated.messages[3].content==prompt.content && repeated.messages[4].tool_calls.front().id=="call" &&
            repeated.messages.back().tool_call_id=="call","incorrect repeated command context");
    for (const auto* tool : {"edit_file","read_file","create_file"}) {
        repeated.messages=original;
        repeated.messages[8].tool_calls.front().name=tool;
        CommandReplay::isolate_repeated_requests(repeated);
        require(repeated.messages.size()==original.size(),"non-command history lost");
    }
    for(const auto* followup : {"Continue","Compare with /bin/other","Attached workspace file /bin/test"}) {
        repeated.messages=original;
        for (auto& m : repeated.messages) if(m.content==prompt.content)m.content=followup;
        CommandReplay::isolate_repeated_requests(repeated);
        require(repeated.messages.size()==original.size(),"followup history lost");
    }
    for (const auto* event : {"agent.command_evidence_required","agent.command_report_corrected","agent.test_evidence_restored"}) {
        const auto safe=watch::project(event,Json{{"text","PRIVATE"}},true);
        require(safe["kind"]==event && safe["payload"]==Json::object() &&
                watch::project(event,safe["payload"],true)==safe &&
                watch::project(event,safe["payload"],false)["kind"]=="progress","command recovery disclosure");
        for(bool supported:{false,true}){
            const bool evidence=std::string_view(event)=="agent.test_evidence_restored";
            const auto types=watch::capabilities(true,true,true,true,evidence?!supported:supported,false,false,false,
                                                  evidence&&supported).at("diagnostic_event_types");
            require((std::find(types.begin(),types.end(),event)!=types.end())==supported,"incorrect recovery discovery");
        }
    }
    {
        CommandReplay scope;
        scope.observe_request("Add tests in packages/widgets/__tests__/component.spec.ts. Then run the widgets tests.");
        int launches=0;
        auto check=[&](const char* program,Json arguments){
            ModelToolCall call{"check","run_command",Json{{"executable",program},{"arguments",arguments}}.dump()};
            return scope.invoke(call,true,[&]{
                ++launches;
                return Json{{"operation_id","operation"},{"termination","exited"},{"exit_code",0},{"process_tree_retired",true}};
            },[](const auto&,bool){});
        };
        for(auto args:{Json::array({"test","--","--silent"}),Json::array({"test","--","packages/widgets-extra"}),
                       Json::array({"run","test","--","packages/widgets","packages/other"})}){
            const auto skipped=check("npm",args);
            require(!launches&&skipped.value("executed",true)==false&&
                skipped.at("error").at("code")=="test_scope_mismatch","Broader package tests reached dispatch");
        }
        require(scope.guidance().find("packages/widgets")!=std::string::npos,"Missing package scope guidance");
        check("vitest",{"run"});
        check("pnpm",{"test"});
        require(!launches,"Unfiltered test runner bypassed package restriction");
        check("npm",{"test","--","packages/widgets"});
        require(launches==1,"Scoped test command lost");
        for(auto prompt:{"Run all tests for packages/widgets/src/index.ts.",
                         "Read packages/widgets/setup.ts. Then run the controls tests.",
                         "Run the widgets tests.\n\nAttached workspace files: packages/widgets/index.ts",
                         "In packages/widgets/file.ts run the widgets tests and then run all tests."}){
            scope=CommandReplay{};
            scope.observe_request(prompt);
            check("npm",{"test"});
        }
        require(launches==5,"Unscoped or unrelated request was narrowed");
    }
    CommandReplay guard;
    int runs=0,skips=0;
    Json result={{"operation_id","op1"},{"process_tree_retired",true},{"termination","exited"},{"exit_code",0},{"stdout","PRIVATE"}};
    ModelToolCall call{"one","run_command",R"({"executable":"make","arguments":["-f","intervals.mk","check"]})"};
    auto invoke=[&](bool single=true){
        return guard.invoke(call,single,[&]{++runs;return result;},[&](const std::string& prior,bool repeated){
            require(prior=="op1" && repeated==(skips==1),"wrong prior command or repeat count");++skips;
        });
    };
    require(invoke()==result && !guard.repeated(),"initial command skipped");
    call.id="two";
    call.arguments_json=R"({"arguments":["-f","intervals.mk","check"],"executable":"make"})";
    const auto skipped=invoke();
    require(skipped.at("executed")==false && skipped.at("previous_operation_id")=="op1" &&
        !skipped.contains("exit_code") && skipped.dump().find("PRIVATE")==std::string::npos &&
        guard.repeated() && runs==1 && skips==1,"duplicate command executed or received false success");
    invoke();require(skips==2 && runs==1,"repeat limit missed");
    call.arguments_json=R"({"executable":"make","arguments":["-f intervals.mk","check"]})";
    invoke();require(runs==2 && !guard.repeated(),"argv boundaries lost");
    call.name="edit_file";invoke();call.name="run_command";invoke();
    require(runs==4,"intervening edit did not reset guard");
    invoke(false);invoke();require(runs==6,"batch treated as a standalone retry");
    for(bool recover:{false,true}){
        for(bool before_read:{false,true}){
            guard=CommandReplay{};skips=0;runs=0;
            const auto saved=call;
            invoke(false);
            if(recover && before_read)guard.recovering_reply();
            for(auto name:{"read_file","search_files","list_files","read_command_output"}){
                call.name=name;
                invoke();
            }
            if(recover && !before_read)guard.recovering_reply();
            call=saved;
            const auto next=invoke(false);
            require(runs==(recover?5:6) && skips==(recover?1:0) && next.contains("skipped")==recover,
                    "model recovery lost the previous successful command or blocked an ordinary batch");
            call.name="edit_file";invoke();call=saved;
            require(invoke()==result && runs==(recover?7:8),"recovery blocked a command after a workspace change");
        }
    }
    for(const auto& bad:{Json{{"error","denied"}},Json{{"exit_code",-1}},Json{{"exit_code",256}},Json{{"termination","timed_out"}},
                        Json{{"process_tree_retired",false}},Json{{"operation_id",""}}}){
        guard=CommandReplay{};
        auto original=result;result.update(bad);
        const int before=runs;
        invoke();invoke();require(runs==before+2,"failed command recorded as success");
        result=original;
    }
    for(const auto& failed:{call,ModelToolCall{"v","run_validation",R"({"profile_id":"check"})"}}){
        guard=CommandReplay{};skips=0;runs=0;
        result["exit_code"]=2;
        call=failed;
        require(invoke(false)==result,"initial batch failure missing");
        require(guard.guidance().find("expected behavior")!=std::string::npos,
                "A negative test may require the observed exit code");
        for(const auto* name:{"read_command_output","read_file","list_files","search_files"}){
            call.name=name;
            invoke();
        }
        call=failed;
        const auto skip=invoke();
        require(skip.at("previous_exit_code")==2 && skip.at("executed")==false &&
                !skip.contains("exit_code") && skip.dump().find("PRIVATE")==std::string::npos &&
                skip.dump().find("succeeded")==std::string::npos && runs==5 && skips==1,
                "failed operation reran or reported success");
        invoke(false);
        require(skips==2 && runs==5,"batch bypassed failed command guard");
        call.name="edit_file";
        const auto saved=result;
        result=Json{{"operation_id","edit"},{"file_id","file"},{"content_sha256","digest"}};
        invoke();call=failed;result=saved;invoke();
        require(runs==7 && !guard.repeated(),"edit did not permit repaired command");
        guard=CommandReplay{};invoke();
        require(runs==8,"new user turn could not retry");
    }
    const ModelToolCall check{"test","run_command",R"({"executable":"make","arguments":["check"]})"};
    const ModelToolCall setup{"setup","run_command",R"({"executable":"make","arguments":["build"]})"};
    const ModelToolCall edit{"edit","edit_file","{}"};
    const auto outcome=[](std::string op,int code) {
        return Json{{"operation_id",op},{"process_tree_retired",true},{"termination","exited"},{"exit_code",code}};
    };
    {
        const ModelToolCall compile{"c","run_command",R"({"executable":"g++","arguments":["-o","Test","main.cpp"]})"};
        const ModelToolCall run{"r","run_command",R"({"executable":"./Test","arguments":[]})"};
        const std::string prompt="Compile main.cpp with g++ -o Test main.cpp and run ./Test. Report both exit codes.";
        const auto report=[&](std::string task,Json first,Json second){
            CommandReplay replay;
            replay.observe_request(task);
            require(replay.exit_report(compile,first).empty(),"Stopped at compile");
            return replay.exit_report(run,second);
        };
        auto ok=outcome("compiled",0),end=outcome("ran",7);
        require(report(prompt,ok,end)=="Compiler exit code **0**. Program exit code **7**.","Missing observed exits");
        require(report(prompt,ok,ok).empty() && report(prompt,end,ok).empty(),"Reused operation or failed compile");
        require(report(prompt+" Explain why.",ok,end).empty() &&
                report("Compile main.cpp with g++ -O2 -o Test main.cpp and run ./Test. Report both exit codes.",ok,end).empty(),
                "Dropped extra work or mismatched flags");
        for(auto change:{Json{{"error","permission_denied"}},Json{{"executed",false}},Json{{"skipped",true}},
                         Json{{"termination","timeout"}},Json{{"process_tree_retired",false}}}){
            auto receipt=end;receipt.update(change);
            require(report(prompt,ok,receipt).empty(),"Reported incomplete operation");
        }
        CommandReplay single;
        single.observe_request("Please run make check and report its exit code.");
        require(single.exit_report(check,end)=="Command exit code **7**.","Missing single command exit");
        CommandReplay different;
        different.observe_request("Run ./test. Report its exit code.");
        require(different.exit_report(run,end).empty(),"Changed case in executable");
        CommandReplay extra;
        extra.observe_request(prompt);
        require(extra.exit_report(edit,ok).empty() && extra.exit_report(compile,ok).empty() &&
                extra.exit_report(run,end).empty(),"Extra actions must retain provider summary");
    }
    {
        const auto check=[&](std::string prompt,Json arguments,bool blocked){
            CommandReplay guard;
            guard.observe_request(prompt);
            int launches=0;
            const auto propose=[&](Json argv){
                const ModelToolCall call{"run","run_command",Json{{"executable","./CaseCheck"},{"arguments",argv}}.dump()};
                return guard.invoke(call,true,[&]{++launches;return outcome("test",0);},
                    [](auto,bool){throw std::runtime_error("unexpected command replay");});
            };
            const auto result=propose(arguments);
            if(blocked){
                require(!launches&&result.at("executed")==false&&result.at("error").at("code")=="unexpected_arguments",
                    "extra argument reached command approval");
                require(propose(Json::array())==outcome("test",0)&&launches==1,"corrected proposal did not dispatch");
            }else require(launches==1&&result==outcome("test",0),"literal command was blocked");
        };
        check("Compile main.cpp with g++ -o CaseCheck main.cpp and run ./CaseCheck. Tell me both exit codes.",{"./CaseCheck"},true);
        check("Run ./CaseCheck",{"--extra"},true);
        check("Run ./CaseCheck.",Json::array(),false);
        check("Run ./CaseCheck ./CaseCheck.",{"./CaseCheck"},false);
        check("Run ./CaseCheck --help",{"--help"},false);
        check("Run ./casecheck.",{"--extra"},false);
        check("Run ./CaseCheck. Then run ./CaseCheck --help.",{"--help"},false);
    }
    {
        CommandReplay guard;
        const ModelToolCall build{"compile","run_command",R"({"executable":"/usr/bin/g++","arguments":["-std=c++17","-o","example","./main.cpp","helper.cpp"]})"};
        const ModelToolCall run{"test","run_command",R"({"executable":"./example","arguments":["--test"]})"};
        const ModelToolCall save{"save","edit_file",R"({"path":"main.cpp"})"};
        const Json written={{"operation_id","edit"},{"file_id","file"},{"content_sha256",std::string(64,'a')},{"path","main.cpp"}};
        int launched=0;
        auto step=[&](const ModelToolCall& cmd,Json result){
            return guard.invoke(cmd,true,[&]{++launched;return result;},
                [](auto,bool){throw std::runtime_error("unexpected duplicate");});
        };
        step(build,outcome("compile",0));
        step(run,outcome("test",134));
        step(save,written);
        require(guard.guidance().find("Rebuild")!=std::string::npos,"repair did not request rebuild");
        const auto stale=step(run,outcome("stale",0));
        require(launched==3 && stale.at("error").at("code")=="rebuild_required" && !stale.at("executed").get<bool>(),
            "stale test reached approval");
        step(build,outcome("failed",1));
        require(step(run,outcome("stale",0)).contains("error") && launched==4,"failed rebuild cleared stale binary");
        const ModelToolCall fixed{"compile","run_command",R"({"executable":"clang++","arguments":["main.cpp","helper.cpp","-o","./example"]})"};
        step(fixed,outcome("rebuild",0));
        require(step(run,outcome("fresh",0))==outcome("fresh",0) && launched==6,"rebuilt program blocked");
        const ModelToolCall other{"edit","edit_file",R"({"path":"other.cpp"})"};
        auto unrelated=written;unrelated["path"]="other.cpp";
        step(other,unrelated);
        require(step(run,outcome("other",0))==outcome("other",0),"unrelated edit invalidated program");
        guard=CommandReplay{};
        launched=0;
        step(save,written);
        step(build,outcome("first-build-failed",1));
        require(step(run,outcome("previous-turn",0)).contains("error")&&launched==2,
            "Failed first build let a previous turn's executable reach approval");
        require(guard.guidance().find("failed")!=std::string::npos,"Missing failed compiler guidance");
        require(guard.guidance().find("retain the existing include lines")!=std::string::npos,"Missing header repair guidance");
        const ModelToolCall otherRun{"other-run","run_command",R"({"executable":"./other","arguments":[]})"};
        require(step(otherRun,outcome("unrelated",0))==outcome("unrelated",0),"Failed build blocked unrelated executable");
        require(step(run,outcome("stale",0)).contains("error")&&launched==3,"Unrelated exit cleared failed build");
        step(fixed,outcome("repair",0));
        require(step(run,outcome("current",0))==outcome("current",0)&&launched==5,"Successful repair remained blocked");
        require(guard.guidance().find("retain the existing include lines")==std::string::npos,"Stale header repair guidance");
        // An earlier build, a later test edit and a successful rebuild of
        // only the program must not dispatch the old test executable.
        ModelRequest history;
        history.messages={{MessageRole::user,"Compile the tests."},
            {MessageRole::assistant,"",{build}},
            {MessageRole::tool,outcome("compile",0).dump(),{},"compile"},
            {MessageRole::user,"Repair the tests."}};
        const ModelToolCall program{"program","run_command",R"({"executable":"g++","arguments":["app.cpp","-o","app"]})"};
        auto stale_after_save=[&](const ModelRequest& request){
            guard=CommandReplay{};
            launched=0;
            guard.restore_build_inputs(request);
            require(guard.guidance().find("Rebuild")==std::string::npos,"History alone triggered rebuild");
            step(save,written);
            step(program,outcome("program",0));
            const auto reply=step(run,outcome("test",0));
            return launched==2 && reply.contains("error") && reply["error"]["code"]=="rebuild_required";
        };
        {
            auto resume=history;
            resume.messages.insert(resume.messages.end()-1,{
                {MessageRole::assistant,"",{fixed}},
                {MessageRole::tool,outcome("rebuild",1).dump(),{},"compile"}});
            const ModelToolCall direct{"direct","run_command",R"({"executable":"./example","arguments":[]})"};
            auto after_rebuild=[&](const ModelRequest& request,bool blocked){
                guard=CommandReplay{};
                launched=0;
                guard.restore_build_inputs(request);
                require(guard.execution_record().empty(),"Restored exit counted in the new turn");
                require(guard.guidance().find("compiler command failed")==std::string::npos,
                        "Unrelated task inherited compiler failure instructions");
                guard.observe_request("Run ./example. Report its exit code. Do not rebuild it or edit files.");
                ModelRequest recovery;
                recovery.tools={{"run_command","","{}"}};
                require(guard.can_request_command(recovery)!=blocked,"Offered an unavailable stale command for recovery");
                require((guard.guidance().find("older executable")!=std::string::npos)==blocked,
                    "Target-specific failure evidence does not match saved compiler exit");
                const auto result=step(direct,outcome("test",0));
                if(blocked){
                    require(launched==0&&result.contains("error")&&result["error"]["code"]=="build_failed",
                            "Failed rebuild in a prior turn allowed an older binary");
                    require(step(otherRun,outcome("other",0))==outcome("other",0),"Unrelated executable blocked on resume");
                    step(fixed,outcome("fixed",0));
                    require(step(direct,outcome("new",0))==outcome("new",0),"Successful rebuild did not restore execution");
                }else require(launched==1&&result==outcome("test",0),"Rejected, missing or unpaired exit blocked execution");
            };
            after_rebuild(resume,true);
            guard=CommandReplay("/work/repo");
            guard.restore_build_inputs(resume);
            launched=0;
            const ModelToolCall absolute{"local","run_command",R"({"executable":"/work/repo/example","arguments":[]})"};
            const ModelToolCall foreignPath{"other","run_command",R"({"executable":"/work/repo-copy/example","arguments":[]})"};
            require(step(absolute,outcome("old",0)).at("error").at("code")=="build_failed"&&!launched,
                "Absolute workspace executable lost failed build");
            require(step(foreignPath,outcome("other",0))==outcome("other",0)&&launched==1,
                "Another workspace inherited a failed build");
            auto& saved=resume.messages[4];
            saved.tool_call_id="foreign";after_rebuild(resume,false);
            saved.tool_call_id="compile";
            for(const auto& change:{Json{{"executed",false}},Json{{"skipped","repeat"}},Json{{"error","denied"}},
                                    Json{{"process_tree_retired",false}},Json{{"exit_code",0}}}){
                auto receipt=outcome("rebuild",1);receipt.update(change);saved.content=receipt.dump();
                after_rebuild(resume,false);
            }
        }
        require(stale_after_save(history),"Earlier turn's stale binary reached approval after unrelated build");
        step(fixed,outcome("new",0));
        require(step(run,outcome("fresh",0))==outcome("fresh",0)&&launched==4,"Fresh rebuild blocked");
        auto mismatch=history;
        mismatch.messages[2].tool_call_id="wrong";
        require(!stale_after_save(mismatch),"Unpaired receipt established build inputs");
        auto failed=history;
        failed.messages[2].content=outcome("compile",1).dump();
        require(!stale_after_save(failed),"Failed command established successful build inputs");
        auto scoped=history;
        scoped.messages[1].tool_calls[0].arguments_json=R"({"executable":"g++","folder_id":"other","arguments":["main.cpp","-o","example"]})";
        require(!stale_after_save(scoped),"Other folder established build inputs");
        auto current=history;
        current.messages.pop_back();
        require(!stale_after_save(current),"Current turn mistaken for prior history");
        // The edit was saved and the turn stopped before rebuilding. A new
        // user message must not turn the old executable into a valid test.
        auto interrupted=history;
        interrupted.messages.push_back({MessageRole::assistant,"",{save}});
        interrupted.messages.push_back({MessageRole::tool,written.dump(),{},"save"});
        interrupted.messages.push_back({MessageRole::assistant,"",{program}});
        interrupted.messages.push_back({MessageRole::tool,outcome("other",0).dump(),{},"program"});
        interrupted.messages.push_back({MessageRole::user,"Run the tests."});
        auto blocked_on_resume=[&](const ModelRequest& request,std::string_view reason="rebuild_required"){
            guard=CommandReplay{};
            launched=0;
            guard.restore_build_inputs(request);
            require(guard.guidance().find("Rebuild")==std::string::npos,"Prior edit prompted unrelated work");
            const auto reply=step(run,outcome("resumed",0));
            return launched==0 && reply.contains("error") && reply["error"]["code"]==reason;
        };
        require(blocked_on_resume(interrupted),"Interrupted save lost stale output on resume");
        auto resumed=interrupted;
        resumed.messages.insert(resumed.messages.end()-1,{
            {MessageRole::assistant,"",{fixed}},
            {MessageRole::tool,outcome("repaired",1).dump(),{},"compile"}});
        require(blocked_on_resume(resumed,"build_failed"),"Failed historical rebuild cleared stale output");
        resumed.messages[resumed.messages.size()-2].content=outcome("repaired",0).dump();
        require(!blocked_on_resume(resumed),"Historical rebuild did not refresh output");
        auto unpaired=interrupted;
        unpaired.messages[5].tool_call_id="another";
        require(!blocked_on_resume(unpaired),"Unpaired edit invalidated historical build");
        auto foreign=interrupted;
        foreign.messages[4].tool_calls[0].arguments_json=R"({"folder_id":"other","path":"main.cpp"})";
        require(!blocked_on_resume(foreign),"Another folder's edit invalidated historical build");
        auto skipped=written;skipped["skipped"]="duplicate_edit";
        auto wrong_path=written;wrong_path["path"]="helper.cpp";
        auto invalid_hash=written;invalid_hash["content_sha256"]="not-a-digest";
        auto denied=written;denied["error"]="denied";
        auto not_executed=written;not_executed["executed"]=false;
        for(const auto& invalid:{denied,skipped,wrong_path,invalid_hash,not_executed}){
            auto rejected=interrupted;
            rejected.messages[5].content=invalid.dump();
            require(!blocked_on_resume(rejected),"Unconfirmed edit invalidated historical build");
        }
    }
    CommandReplay cycle;
    auto execute=[&](const ModelToolCall& step,Json reply){
        return cycle.invoke(step,true,[&]{return reply;},[](auto,bool){throw std::runtime_error("unexpected skip");});
    };
    auto expect_skip=[&](const ModelToolCall& step,std::string op,int code,bool repeated){
        bool notified=false;
        const auto skip=cycle.invoke(step,true,[]()->Json{throw std::runtime_error("repeat dispatched");},
            [&](const std::string& previous,bool again){
                require(previous==op && repeated==again && cycle.previous_exit_code()==code,"wrong skip receipt");
                notified=true;
            });
        require(notified && skip.at("previous_operation_id")==op && skip.at("previous_exit_code")==code,
                "lost original failure");
    };
    const std::string claim="The system recognized it as a duplicate of the earlier command and skipped it.";
    require(cycle.guidance().empty() && !cycle.unverified_skip(claim),"prior turn leaked into command report");
    execute(check,outcome("one",3));
    execute(setup,outcome("two",4));
    require(cycle.guidance().find("2 command or validation exits recorded, 0 duplicate")!=std::string::npos &&
            cycle.unverified_skip(claim) && cycle.correction().find("No duplicate command was skipped")!=std::string::npos &&
            !cycle.unverified_skip("The build failed. Two tests were skipped."),"unsupported skip went unmarked");
    require(cycle.unverified_skip("The command was recognized as a duplicate and was not executed again."),
            "missed unsupported suppression claim");
    ModelRequest exit_request;
    exit_request.messages={{MessageRole::tool,outcome("other",4).dump(),{},"foreign"}};
    cycle.annotate_latest_exit(exit_request,false);
    require(exit_request.messages.back().content==outcome("other",4).dump(),"changed foreign receipt");
    exit_request.messages.back().content=outcome("two",4).dump();
    cycle.annotate_latest_exit(exit_request,false);
    auto latest=Json::parse(exit_request.messages.back().content);
    require(latest["current_turn"]["recorded_exits"]==2 && latest["current_turn"]["duplicate_proposals_skipped"]==0 &&
            latest["exit_code"]==4 && latest["operation_id"]=="two","incorrect current turn annotation");
    cycle.annotate_latest_exit(exit_request,true);
    require(exit_request.messages.back().content.find("Correct the unsupported claim")!=std::string::npos,
            "correction missing current-turn facts");
    ModelRequest correction;
    correction.messages.push_back({MessageRole::system,"test"});
    correction.tools={{"run_command","","{}"},{"edit_file","","{}"}};
    cycle.limit_correction(correction);
    ModelCompletion candidate;
    require(correction.tools.size()==1 && correction.tools.front().name=="run_command" &&
            cycle.safe_correction(candidate),"correction lost answer-only path");
    candidate.tool_calls={edit};
    require(!cycle.safe_correction(candidate),"correction allowed edit");
    candidate.tool_calls={check,setup};
    require(!cycle.safe_correction(candidate),"correction allowed batch");
    candidate.tool_calls={check};
    candidate.tool_calls.front().arguments_json=R"({"executable":"make","arguments":["clean"]})";
    require(!cycle.safe_correction(candidate),"correction allowed new command");
    candidate.tool_calls={check};
    require(cycle.safe_correction(candidate),"correction rejected guarded retry");
    execute(edit,Json{{"error","no matching literal"}});
    expect_skip(check,"one",3,false);
    require(!cycle.unverified_skip(claim) && cycle.guidance().find("1 duplicate")!=std::string::npos,
            "recorded command skip was contradicted");
    execute(edit,Json{{"operation_id","incomplete"}});
    cycle.limit_correction(correction);
    require(correction.answer_only && correction.tools.empty() && !cycle.safe_correction(candidate),
            "correction allowed more calls");
    correction.messages.push_back({MessageRole::user,"Retry the check."});
    correction.messages.push_back({MessageRole::assistant,"",{check}});
    correction.messages.push_back({MessageRole::tool,R"({"skipped":"duplicate_command","executed":false})",{},check.id});
    const auto answer_wire=cantorserve::text_actions(correction);
    for (const auto& m : answer_wire.messages)
        require(m.role!=MessageRole::tool && m.tool_calls.empty(),"native tool pair leaked into final CantorServe request");
    require(answer_wire.messages.back().content.find("duplicate_command")!=std::string::npos &&
            correction.messages.back().role==MessageRole::tool,"lost skip receipt or rewrote history");
    expect_skip(setup,"two",4,false);
    expect_skip(check,"one",3,true);
    cycle=CommandReplay{};
    execute(check,outcome("initial",3));
    execute(setup,outcome("built",0));
    require(!cycle.safe_correction(candidate),"correction allowed executable retry");
    execute(check,outcome("second",7));
    execute(setup,outcome("probe",0));
    expect_skip(check,"second",7,false);
    execute({"create","create_file","{}"},Json{{"operation_id","create"},{"file_id","f"},{"content_sha256","sha"}});
    execute(check,outcome("fixed",0));
    expect_skip(check,"fixed",0,false);
    cycle=CommandReplay{};
    const std::string denied="No edit needed. The first demo recipe already captures stdout.";
    auto applied=Json{{"operation_id","op"},{"file_id","file"},{"content_sha256",std::string(64,'a')}};
    execute(edit,Json{{"operation_id","op"}});
    auto rejected=applied;
    rejected["error"]="denied";
    execute(edit,rejected);
    execute({"read","read_file","{}"},applied);
    require(cycle.file_record(denied).empty() && cycle.guidance().empty() && cycle.execution_record().empty(),
            "unverified write reported");
    execute(edit,applied);
    const auto saved=cycle.execution_record();
    require(saved.find("Saved 1 file change.")!=saved.npos&&saved.find("No build or test result")!=saved.npos&&
            cycle.guidance().find("Earlier results do not verify this revision")!=saved.npos,"edit-only verification gap");
    auto pending=saved;
    require(!CommandReplay::annotate_stream({"model.text",R"({"text":"","pending":true})"},pending)&&
            pending==saved,"pending event consumed edit notice");
    const auto fragment=CommandReplay::annotate_stream({"model.text",R"({"text":"Fixed."})"},pending);
    require(fragment&&Json::parse(*fragment).at("text")==saved+"Fixed."&&pending.empty()&&
            !CommandReplay::annotate_stream({"model.text",R"({"text":" Next."})"},pending),
            "stream and saved edit notices diverged");
    execute(check,outcome("checked",0));
    require(cycle.execution_record().empty()&&cycle.guidance().find("Earlier results do not verify")==saved.npos,
            "verification gap retained after validation");
    execute({"read","read_file","{}"},applied);
    require(cycle.guidance().find("1 file change")!=std::string::npos &&
            cycle.guidance().find("exit code 0")!=std::string::npos,"lost edit evidence after reread");
    require(cycle.file_record(denied).find("1 file change")!=std::string::npos &&
            !cycle.file_record("  NO CHANGES WERE MADE.").empty() &&
            cycle.file_record("No further changes needed.").empty() &&
            cycle.file_record("No edit needed for the other file.").empty(),"wrong scope for file record");
    execute({"create","create_file","{}"},applied);
    require(cycle.guidance().find("2 file changes")!=std::string::npos &&
            cycle.guidance().find("exit code 0")==std::string::npos,"prior exit attributed to a later edit");
    require(CommandReplay{}.file_record(denied).empty(),"file record leaked across turns");
}
void search_contract(const std::string& root) {
    namespace fs=std::filesystem;
    auto pattern=root+"/search-XXXXXX";
    require(::mkdtemp(pattern.data())!=nullptr,"create isolated search fixture");
    struct Clean { fs::path dir; ~Clean(){std::error_code ec;fs::remove_all(dir,ec);} } clean{pattern};
    const auto dir=clean.dir;
    const auto write=[&](const char* name,const std::string& data){
        std::ofstream out(dir/name,std::ios::binary);
        out<<data;out.close();require(out.good(),"write search fixture");
    };
    write("visible.ts","unrelated\nfoo.bar foo.bar\nfooXbar\nfoo.bar\n");
    write("名字.ts",std::string(7,'x')+std::string(90,'y')+"字foo.bar"+std::string(120,'z'));
    write("ignored.ts","foo.bar");write(".hidden.ts","foo.bar");
    write(".gitignore","ignored.ts\n*.old\n!keep.old\n");
    write("keep.old","foo.bar");write("skip.old","foo.bar");
    write("binary",std::string("foo.bar\0",8));
    write("large",std::string(1048577,'x')+"foo.bar");
    write("linked","foo.bar");fs::create_hard_link(dir/"linked",dir/"alias");
    fs::create_symlink(dir/".hidden.ts",dir/"link.ts");
    PosixWorkspaceFiles files(pattern);
    {
        const auto git=dir/".git";
        const auto reject_git=[&](){
            try{(void)files.git_checkout();throw std::runtime_error("unsafe Git checkout accepted");}
            catch(const ToolAccessDenied&){}catch(const ToolFileError&){}
        };
        require(files.git_checkout().state=="absent","absent Git checkout");
        fs::create_symlink(dir,git);reject_git();fs::remove(git);
        write(".git","gitdir: ../external");
        const auto pointer=files.git_checkout();
        write(".git","gitdir: ../different");
        require(pointer.state=="gitfile"&&pointer.revision.empty()&&pointer!=files.git_checkout(),"gitdir pointer followed or missed");
        fs::remove(git);
        fs::create_directories(git/"refs/heads/topic");
        const std::string hash(40,'a'),other(64,'b');
        fs::create_symlink(dir/"visible.ts",git/"HEAD");reject_git();fs::remove(git/"HEAD");
        write(".git/HEAD",hash+"\n");
        const auto detached=files.git_checkout();
        require(detached.state=="detached"&&detached.revision==hash,"detached revision");
        write(".git/HEAD","ref: refs/heads/../../visible.ts\n");reject_git();
        write(".git/HEAD","ref: refs/heads/topic/work\n");
        require(files.git_checkout().state=="unresolved","unborn revision");
        write(".git/packed-refs","# pack-refs with: peeled\n"+hash+" refs/heads/topic/work\n");
        const auto packed=files.git_checkout();
        require(packed.state=="branch"&&packed.branch=="topic/work"&&packed.revision==hash&&packed!=detached,"packed branch");
        write(".git/refs/heads/topic/work",other+"\n");
        require(files.git_checkout().revision==other,"loose ref did not override packed one");
        fs::create_hard_link(git/"refs/heads/topic/work",git/"duplicate");reject_git();
        fs::remove(git/"refs/heads/topic/work");
        fs::create_symlink(git/"duplicate",git/"refs/heads/topic/work");reject_git();
        fs::remove_all(git);
        const auto admin=dir/"main/.git/worktrees/linked";
        fs::create_directories(admin);
        fs::create_directories(dir/"main/.git/refs/heads");
        const auto location=fs::canonical(admin);
        const auto backlink=(fs::canonical(dir)/".git").string();
        write(".git","gitdir: "+location.string()+"\n");
        write("main/.git/worktrees/linked/commondir","../..\n");
        write("main/.git/worktrees/linked/gitdir",backlink+"\n");
        write("main/.git/HEAD","ref: refs/heads/main\n");
        write("main/.git/worktrees/linked/HEAD","ref: refs/heads/work\n");
        write("main/.git/refs/heads/work",hash+"\n");
        const auto linked=files.git_checkout();
        require(linked.state=="branch"&&linked.branch=="work"&&linked.revision==hash,"linked branch");
        write("main/.git/config","[remote \"origin\"]\nurl = https://example.invalid/a.git\n");
        const auto firstRemote=files.git_checkout();
        require(firstRemote!=linked,"remote creation missed");
        write("main/.git/config","[remote \"origin\"]\nurl = https://example.invalid/b.git\n");
        const auto nextRemote=files.git_checkout();
        require(firstRemote!=nextRemote&&nextRemote.branch==linked.branch&&nextRemote.revision==hash,"remote change missed");
        write("main/.git/worktrees/linked/config.worktree","[core]\nfilemode = true\n");
        require(files.git_checkout()!=nextRemote,"worktree configuration change missed");
        fs::remove(admin/"config.worktree");
        fs::remove(dir/"main/.git/config");
        fs::create_symlink(dir/"visible.ts",dir/"main/.git/config");reject_git();
        fs::remove(dir/"main/.git/config");
        require(files.git_checkout()==linked,"missing configuration binding changed");
        std::cout<<"Local Git remote and per-worktree configuration recheck passed\n";
        write("main/.git/refs/heads/work",other+"\n");
        require(files.git_checkout()!=linked&&files.git_checkout().revision==other,"linked branch advanced");
        fs::remove(dir/"main/.git/refs/heads/work");
        write("main/.git/packed-refs",hash+" refs/heads/work\n");
        require(files.git_checkout()==linked,"linked packed branch");
        write("main/.git/worktrees/linked/HEAD",hash+"\n");
        require(files.git_checkout().state=="detached"&&files.git_checkout()!=linked,"linked detached HEAD");
        write(".git","gitdir: main/.git/worktrees/linked\n");
        write("main/.git/worktrees/linked/gitdir","../../../../.git\n");
        require(files.git_checkout().revision==hash,"relative worktree pointers");
        write("main/.git/worktrees/linked/gitdir","../../../../different/.git\n");reject_git();
        write("main/.git/worktrees/linked/gitdir",backlink+"\n");
        write("main/.git/worktrees/linked/commondir","../../..\n");reject_git();
        write("main/.git/worktrees/linked/commondir","../..\n");
        fs::rename(admin,admin.parent_path()/"actual");
        fs::create_directory_symlink("actual",admin);reject_git();
        fs::remove(git);fs::remove_all(dir/"main");
        std::cout<<"Linked checkout, relative pointers, branch advance and worktree refusal passed\n";
        std::cout<<"Git checkout identity, packed and loose revisions and unsafe path refusal passed\n";
    }
    // The root source is optional only when genuinely absent. Refuse
    // indirection, non-text data and oversized sources before model use.
    require(!files.root_instructions(),"absent guidance produced a snapshot");
    const auto guide=dir/"AGENTS.md";
    const auto reject=[&](){
        try{(void)files.root_instructions();throw std::runtime_error("unsafe guidance accepted");}
        catch(const ToolAccessDenied&){}catch(const ToolFileError&){}
        fs::remove(guide);
    };
    fs::create_symlink(dir/"visible.ts",guide);reject();
    fs::create_symlink(dir/"missing",guide);reject();
    fs::create_hard_link(dir/"visible.ts",guide);reject();
    fs::create_directory(guide);reject();
    write("AGENTS.md",std::string("a\0b",3));reject();
    write("AGENTS.md",std::string(1,char(0xff)));reject();
    write("AGENTS.md",std::string(16385,'x'));reject();
    write("AGENTS.md",std::string(16384,'x'));
    const auto initial=files.root_instructions();
    require(initial && initial->content.size()==16384 && initial->workspace_id==files.identity() &&
        initial->path=="AGENTS.md","invalid root guidance snapshot");
    write("replacement",initial->content);
    fs::rename(dir/"replacement",guide);
    const auto replaced=files.root_instructions();
    require(replaced && replaced->file_id!=initial->file_id &&
        replaced->content_sha256==initial->content_sha256,"same-text replacement lost identity");
    std::stop_source interrupted;interrupted.request_stop();
    try{(void)files.root_instructions(interrupted.get_token());throw std::runtime_error("guidance ignored stop");}
    catch(const ToolCancelled&){}
    fs::remove(guide);
    std::cout<<"Root AGENTS.md identity, link refusal, size, encoding and cancellation passed\n";
    const auto hits=files.search_files("foo.bar");
    const auto scoped=PosixWorkspaceFiles(root).search_files("foo.bar",dir.filename().string());
    require(scoped.matches.size()==4&&scoped.matches[0].path==dir.filename().string()+"/keep.old","scoped search");
    require(hits.matches.size()==4&&!hits.truncated&&hits.skipped_entries==2&&hits.ignored_entries==2,"literal and ignored coverage");
    require(hits.matches[0].path=="keep.old"&&hits.matches[1].line==2&&hits.matches[2].line==4,"match order and lines");
    require(hits.matches[3].text_truncated&&hits.matches[3].text.find("字foo.bar")!=std::string::npos,"Unicode search preview");
    require(files.search_files("FOO.BAR").matches.empty(),"case-sensitive search");
    const auto page=files.search_files("foo.bar",".",2);
    require(page.matches.size()==2&&page.truncated&&page.limits.at(0)=="matches","explicit truncation");
    for(const auto* name:{"docs","tests","src","aaa"})fs::create_directory(dir/name);
    write("docs/old.txt","bounded-hit\nbounded-hit\n");
    write("tests/case.cc","bounded-hit");write("src/impl.cc","bounded-hit");
    write("aaa/other.txt","bounded-hit");write("z.txt","bounded-hit");
    write("src/.ignore","excluded.cc\n");write("src/excluded.cc","bounded-hit");
    const auto ranked=files.search_files("bounded-hit",".",3);
    require(ranked.truncated&&ranked.matches.size()==3&&ranked.matches[0].path=="z.txt"&&
            ranked.matches[1].path=="src/impl.cc"&&ranked.matches[2].path=="tests/case.cc",
            "bounded search must reach source and tests before secondary trees");
    const auto all=files.search_files("bounded-hit");
    require(!all.truncated&&all.matches.size()==6&&all.matches[3].path=="aaa/other.txt"&&
            all.matches[4].path=="docs/old.txt"&&all.matches[5].line==2,
            "ranking must preserve documentation and ignore rules");
    const auto named=files.search_files("bounded-hit",".",20,{},"impl.cc");
    require(!named.truncated&&named.matches.size()==1&&named.matches.front().path=="src/impl.cc"&&
            named.scanned_files==1,"exact basename filter should only read matching visible files");
    const auto absent=files.search_files("bounded-hit",".",20,{},"src/impl.cc");
    require(absent.matches.empty()&&!absent.scanned_files,"basename is never a path");
    const auto docs=files.search_files("bounded-hit","docs",1);
    require(docs.truncated&&docs.matches.size()==1&&docs.matches[0].path=="docs/old.txt",
            "explicit documentation scope must win");
    for(const auto* invalid:{"",".\n."}){
        try{files.search_files(invalid);throw std::runtime_error("invalid query accepted");}catch(const std::invalid_argument&){}
    }
    try{files.search_files("x","..");throw std::runtime_error("path escape accepted");}catch(const ToolAccessDenied&){}
    std::stop_source stop;stop.request_stop();
    try{files.search_files("x",".",20,stop.get_token());throw std::runtime_error("cancel ignored");}catch(const ToolCancelled&){}
    fs::create_symlink(dir/"visible.ts",dir/".ignore");
    try{files.search_files("x");throw std::runtime_error("linked ignore accepted");}catch(const ToolFileError&){}

    {
        const PromptFileAttachment first{"visible.ts",files.identity(),"visible.ts"};
        const PromptFileAttachment unicode{"名字.ts",files.identity(),"名字.ts"};
        Json input={{"content","Explain these files"}};
        auto captured=capture_posix_prompt_files(input,files,{first,unicode},false);
        Json absent={{"content","Attached workspace files:\n- visible.ts"}};
        require(!capture_posix_prompt_files(absent,files,{},false).supplied,"prompt text substituted for a snapshot");
        require(captured.supplied && !captured.unavailable && captured.versions.observed("visible.ts") &&
            input.at("content")=="Explain these files\n\nAttached workspace files:\n- visible.ts\n- 名字.ts" &&
            input["files"].at(1).at("content")==files.snapshot_file("名字.ts").content,"attachment identity and ordering");
        write("visible.ts","updated");
        require(input["files"].at(0).at("content")=="unrelated\nfoo.bar foo.bar\nfooXbar\nfoo.bar\n","snapshot changed after admission");
        try{captured.versions.verify(files.snapshot_file("visible.ts"));throw std::runtime_error("stale attachment allowed edit");}
        catch(const ToolEditObservationStale&){}
        write("half.txt",std::string(512*1024,'x'));
        Json boundary={{"content","Check"}};
        require(!capture_posix_prompt_files(boundary,files,{{"half.txt"}},false).unavailable,"attachment boundary");
        const auto reject=[&](std::vector<PromptFileAttachment> items){
            Json prompt={{"content","Check"}};
            try{capture_posix_prompt_files(prompt,files,items,false);throw std::runtime_error("invalid attachment admitted");}
            catch(const std::invalid_argument&){}
            require(prompt.size()==1,"partial attachment admission");
        };
        for(auto path:{"../escape","/absolute","link.ts","linked",".hidden.ts","binary","large","missing"})reject({{path}});
        reject({first,first});reject({{"visible.ts","other"}});reject({first,{"half.txt"}});
        reject(std::vector<PromptFileAttachment>(33,first));
        Json queued={{"content","Check"}};
        require(capture_posix_prompt_files(queued,files,{first,{"missing"}},true).unavailable &&
            !queued["files"][0].contains("content") && queued["files"][1].at("unavailable")==true &&
            queued["files"][0].at("name")==first.name,"queued capture retained partial contents or lost identity");
    }
    SkillContext skills(files);
    const auto catalogue=[&]{return Json::parse(skills.catalogue_json()).at("skills");};
    require(catalogue().empty(),"missing skill directory");
    try{skills.catalogue_json(stop.get_token());throw std::runtime_error("skill cancellation ignored");}catch(const ToolCancelled&){}
    const auto denied=[&]{
        try{catalogue();throw std::runtime_error("unsafe skill accepted");}catch(const ToolAccessDenied&){}
    };
    fs::create_directory_symlink(dir,dir/".agents");denied();fs::remove(dir/".agents");
    const auto base=dir/".agents/skills";
    fs::create_directories(base/"team/build");
    const auto doc=".agents/skills/team/build/SKILL.md";
    const std::string valid="---\r\nname: Build\r\ndescription: Compile safely\r\n---\r\nPrivate guide text";
    write(doc,valid);
    write(".agents/skills/manual.md","---\ndisable-model-invocation: true\n---\nManual only");
    const auto guides=catalogue();
    require(guides.size()==2&&guides[0]["id"]=="build"&&guides[1]["model_invocable"]==false&&
        guides.dump().find("Private guide text")==std::string::npos,"skill metadata projection");
    try{files.snapshot_file(doc);throw std::runtime_error("ordinary read exposed hidden guide");}catch(const ToolAccessDenied&){}
    try{skills.activate(R"({"id":"manual"})");throw std::runtime_error("manual guide auto-loaded");}catch(const ToolAccessDenied&){}
    SkillContext attached(files);
    attached.restore({files.identity(),{"manual"},{"manual"}});
    const auto instructions=attached.prepare_attached();
    require(instructions.find("Manual only")!=std::string::npos&&instructions.find("Compile safely")==std::string::npos&&
        instructions.find("Private guide text")==std::string::npos&&instructions.find("load_skill")==std::string::npos,
        "explicit attachments leaked unselected guidance");
    require(attached.metadata().find("Manual only")==std::string::npos,"guide body persisted in proposal");
    const auto binding=attached.attached_precondition();
    binding.verify({});
    const auto envelope=Json::parse(binding.metadata_json);
    require(envelope.at("version")==1&&envelope.at("directory")=="."&&envelope.at("sources")==Json::array()&&
        envelope.at("skills")==Json::parse(attached.metadata())&&envelope.at("skills").size()==1,
        "manual skill approval requires the versioned guidance envelope");
    const auto& source=envelope.at("skills").at(0);
    require(source.at("id")=="manual"&&source.at("workspace_id")==files.identity()&&
        source.at("path")==".agents/skills/manual.md"&&source.at("content_sha256").get<std::string>().size()==64&&
        !source.at("file_id").get<std::string>().empty()&&source.at("byte_count")>0,"invalid approval skill identity");
    ChatProviderConfig provider{"https://serve.cantorai.com/v1/chat/completions","gpt-oss-120b-4080x2",
        Capability::supported,Capability::supported,Capability::supported};
    ModelRequest request{{{MessageRole::system,"Use only approved tools."+instructions},
                          {MessageRole::user,"Give the label from the attached guide."}},
                         {{"read_file","Inspect a file",R"({"type":"object"})"}}};
    const auto wire=Json::parse(serialize_chat_request(provider,cantorserve::text_actions(request)));
    const auto& system=wire.at("messages").front();
    require(system.at("role")=="system"&&system.at("content").get<std::string>().find("Manual only")!=std::string::npos&&
        wire.at("messages").back().dump().find("Manual only")==std::string::npos&&
        wire.dump().find("Compile safely")==std::string::npos&&wire.dump().find("Private guide text")==std::string::npos,
        "CantorServe adapter omitted or misplaced the attached guide");
    skills.activate(R"({"id":"build"})");
    require(skills.prepare().find("Private guide text")!=std::string::npos,"explicit skill preparation");
    const auto proposal=skills.precondition();
    write(doc,valid+" changed");
    try{proposal.verify({});throw std::runtime_error("changed guidance accepted");}catch(const ToolGuidanceChanged&){}
    fs::create_directory_symlink(dir,base/"linked");denied();fs::remove(base/"linked");
    fs::create_hard_link(dir/doc,base/"alias.md");denied();fs::remove(base/"alias.md");
    fs::remove(dir/doc);fs::create_symlink(dir/"visible.ts",dir/doc);denied();fs::remove(dir/doc);
    for(const std::string& invalid:{std::string(16385,'x'),std::string("---\nname: a\nname: b\n---\nBody"),
        std::string("---\nname: &guide test\ndescription: *guide\n---\nBody")}){
        write(doc,invalid);
        try{catalogue();throw std::runtime_error("invalid guide accepted");}catch(const ToolFileError&){}
    }
    write(doc,valid);write(".agents/skills/build.md",valid);
    try{catalogue();throw std::runtime_error("duplicate guide accepted");}catch(const ToolFileError&){}
}
int listener(int port){
    int fd=::socket(AF_INET,SOCK_STREAM,0);
    sockaddr_in a{};
    a.sin_family=AF_INET;
    a.sin_addr.s_addr=htonl(INADDR_LOOPBACK);
    a.sin_port=htons(port);
    int yes=1;
    setsockopt(fd,SOL_SOCKET,SO_REUSEADDR,&yes,sizeof(yes));
    require(::bind(fd,reinterpret_cast<sockaddr*>(&a),sizeof(a))==0 && ::listen(fd,5)==0,"listen failed");
    return fd;
}
}
// Optional installed-client replay. Produce an isolated journal through the
// native store, never a user database. Only the new temporary file is edited.
// Tool activity envelopes are fixture inputs, not live model output.
static void edit_skip_journal(const std::string& root,const std::vector<std::string>& imports){
    auto db=root+"/edit-skip-XXXXXX.sqlite";
    const int journal=::mkstemps(db.data(),7);
    require(journal>=0,"create private replay database");
    ::close(journal);
    PersistenceService store(db,imports);
    PosixWorkspaceFiles files(root);
    const std::string session(32,'a'),run(32,'b'),original(32,'c'),repeat(32,'d');
    store.create_session(session,"Edit replay fixture").get();
    store.start_prompt_run(run,session,R"({"content":"Fixture: replay a duplicate edit after an approved insertion."})").get();
    store.transition(run,RunState::queued,RunState::running).get();
    auto source=root+"/edit-skip-XXXXXX.txt";
    const int fd=::mkstemps(source.data(),4);
    require(fd>=0,"create replay input");
    const auto count=::write(fd,"start\n",6);
    ::close(fd);
    require(count==6,"initialize replay input");
    const auto path=std::filesystem::path(source).filename().string();
    const auto event=[&](const std::string& id,Json receipt=Json{}){
        Json payload={{"activity_id",id},{"operation_id",id},{"name","edit_file"},{"arguments",{{"path",path}}}};
        if(!receipt.is_null())payload["data"]=receipt;
        store.append_event(run,receipt.is_null()?"tool.started":"tool.completed",payload.dump()).get();
    };
    PosixEditVersions versions;
    versions.read(files.snapshot_file(path));versions.advance();
    const std::string before="start",after="start\nextra";
    const auto plan=[&]{return files.plan_replacement(path,before,after,1,{},&versions);};
    event(original);
    const auto expiry=std::chrono::duration_cast<std::chrono::milliseconds>(
        (std::chrono::system_clock::now()+15s).time_since_epoch()).count();
    const auto first=plan();
    auto job=std::async(std::launch::async,[&]{return files.execute_edit(store,original,run,first,expiry);});
    while(job.wait_for(10ms)!=std::future_status::ready){
        try{
            const auto pending=store.operation(original).get();
            require(pending.state==OperationState::awaiting_approval,"replay edit was not reviewed");
            store.decide_operation(original,OperationDecision::allow,"local-owner").get();
            break;
        }catch(const NotFound&){}
    }
    const auto saved=job.get();
    versions.edited(saved,before,after,original);
    event(original,{{"elapsed_ms",1}});
    versions.read(files.snapshot_file(path));versions.advance();
    event(repeat);
    const auto prior=versions.prior_edit(plan().before,before,after);
    require(prior==original && files.snapshot_file(path).content=="start\nextra\n","replay wrote twice");
    event(repeat,{{"skipped","duplicate_edit"},{"previous_operation_id",prior},{"elapsed_ms",0}});
    store.complete_run(run,R"({"content":"Fixture complete. One approved insertion."})").get();
    std::cout<<Json{{"db",db},{"file",source},{"session",session},{"run",run}}.dump()<<std::endl;
}
int main(int argc,char** argv){
    if(argc==2&&std::string_view(argv[1])==foreground_guard_arg)return foreground_guard_main();
    if(argc==3 && std::string_view(argv[1])=="ninja-worker"){
        alarm(12);
        std::ofstream(argv[2])<<getpid()<<' '<<getpgrp()<<' '<<getppid()<<std::endl;
        for(;;)pause();
    }
    if(argc==2 && std::string_view(argv[1])=="quiet-worker"){
        // A driver can exit successfully while a worker closes both pipes.
        const auto child=fork();
        if(child<0)return 1;
        if(child>0){
            std::cout<<child<<' '<<getpgrp()<<std::endl;
            return 0;
        }
        alarm(10);
        signal(SIGINT,SIG_IGN);
        close(STDOUT_FILENO);
        close(STDERR_FILENO);
        for(;;)pause();
    }
    if(argc==2 && (std::string_view(argv[1])=="wait-tree"||std::string_view(argv[1])=="paused-tree"||
                   std::string_view(argv[1])=="owner-loss-tree")){
        const bool owner_loss=std::string_view(argv[1])=="owner-loss-tree";
        // A build launched without a terminal may ignore a hangup. The
        // supervisor must still interrupt the driver and retire the group.
        if(owner_loss&&signal(SIGHUP,SIG_IGN)==SIG_ERR)return 1;
        // Ninja runs compilers in separate groups and forwards interrupts.
        // A hard kill of just the outer group leaves the compiler alive.
        alarm(12);
        sigset_t signals;
        sigemptyset(&signals);
        sigaddset(&signals,SIGINT);
        if(sigprocmask(SIG_BLOCK,&signals,nullptr))return 1;
        const auto child=fork();
        if(child<0)return 1;
        if(child==0){
            alarm(12);
            close(STDOUT_FILENO);
            close(STDERR_FILENO);
            for(;;)pause();
        }
        if(setpgid(child,child))return 2;
        // This worker stays in the original group and ignores interrupts.
        const auto stubborn=fork();
        if(stubborn<0)return 3;
        if(stubborn==0){
            alarm(12);
            for(;;)pause();
        }
        if(owner_loss)std::cout<<getpid()<<' '<<child<<' '<<getpgrp()<<' '<<stubborn<<std::endl;
        else std::cout<<child<<' '<<getpgrp()<<' '<<stubborn<<std::endl;
        // A suspended driver cannot forward SIGINT to its separate worker
        // group unless it is continued before the escalation deadline.
        if(owner_loss||std::string_view(argv[1])=="paused-tree")raise(SIGSTOP);
        int received=0;
        if(sigwait(&signals,&received)||received!=SIGINT)return 4;
        kill(-child,SIGKILL);
        int status;
        while(waitpid(child,&status,0)<0&&errno==EINTR){}
        for(;;)pause();
    }
    if(argc==3 && (std::string_view(argv[1])=="serve"||std::string_view(argv[1])=="serve-tree")){
        const int fd=listener(std::stoi(argv[2]));
        if(std::string_view(argv[1])=="serve-tree"){
            const auto child=fork();
            if(child<0)return 1;
            alarm(12); // Bound the fixture even if supervision regresses.
            if(child==0)for(;;)pause();
            std::cout<<getpid()<<' '<<child<<' '<<getpgrp()<<std::endl;
        }
        for(;;){
            int peer=accept(fd,nullptr,nullptr);
            if(peer<0)return 1;
            char buffer[2048];
            const auto bytes=read(peer,buffer,sizeof(buffer));
            if(bytes>0 && std::string_view(buffer,bytes).starts_with("GET /missing ")){
                constexpr char missing[]="HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
                write(peer,missing,sizeof(missing)-1);
            }else if(bytes>0){
                constexpr char response[]="HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok";
                write(peer,response,sizeof(response)-1);
            }
            close(peer);
        }
    }
    if(argc==2 && std::string_view(argv[1])=="build-lines"){
        std::cout<<"clang++ demo.cpp -o demo\n"<<std::string(1300,'x')<<"\nclang++ tests.cpp -o tests\nPASS 1006 checks\n";
        return 0;
    }
    if(argc==2 && std::string(argv[1])=="verbose"){
        std::cout<<std::string(2047,'x')<<"€"<<std::string(35000,'x')<<"last stdout line"<<std::flush;
        std::cerr<<"src/main.cpp:42: expected identifier";
        return 2;
    }
    if(argc==2 && std::string_view(argv[1])=="capture-loss"){
        alarm(5);
        std::cout<<getpid()<<' '<<getpgrp()<<std::endl;
        for(;;){usleep(20000);std::cerr<<"PRIVATE"<<std::flush;}
    }
    if(argc==2 && std::string(argv[1])=="compiler-output"){
        std::cerr<<"src/main.cpp:20:31: error: PRIVATE\nsrc/main.cpp:20:31: error: duplicate\n"
                   "../hidden.cpp:1: error: bad\n/abs.cpp:1: error: bad\nsrc/.secret:1: error: bad\n"
                   "do this:3: error: bad\nsrc/foo.cpp:0: error: bad\nsrc/foo.cpp:7: warning: irrelevant\n"
                   "src/foo.cpp:8: fatal error: PRIVATE\n"<<std::string(900,'x');
        return 1;
    }
    if(argc==2 && (std::string(argv[1])=="suite-output"||std::string(argv[1])=="large-suite-output")){
        if(std::string(argv[1])=="large-suite-output")std::cout<<std::string(34500,'x')<<"\n";
        std::cout<<"Test project build\n";
        for(int n=1;n<=24;++n){
            std::cout<<n<<"/24 Test #"<<n<<": failure_case_"<<n<<"_with_long_name ....***Failed 0.01 sec\n";
            if(n==1)std::cout<<"PRIVATE\nModuleNotFoundError: No module named 'sample.plugin'\n";
            if(n==2)std::cout<<"AssertionError: PRIVATE\n";
            if(n==3)std::cout<<"ModuleNotFoundError: No module named '../PRIVATE'\n";
            if(n==5)std::cout<<"quoted Test #6: failure_case_6_with_long_name ....***Failed 0.01 sec\n"
                                "ModuleNotFoundError: No module named 'wrong_test'\n";
            if(n==7)std::cout<<"ValueError: PRIVATE\nRuntimeError: PRIVATE\n";
        }
        std::cout<<"0% tests passed, 24 tests failed out of 24\nTotal Test time (real) = 0.24 sec\nThe following tests FAILED:\n";
        for(int n=1;n<=24;++n)std::cout<<n<<" - failure_case_"<<n<<"_with_long_name (Failed)\n";
        return 8;
    }
    if(argc==2 && std::string(argv[1])=="library-probe"){
        const auto* library=std::getenv("XLANG3_PYTHON_LIB");
        if(!library || std::getenv("XMIND_TEST_PRIVATE_VALUE"))return 9;
        std::cout<<library;
        return 0;
    }
    if(argc==2 && std::string(argv[1])=="signal-death"){
        std::raise(SIGKILL);
        return 98;
    }
    if(argc==2 && std::string(argv[1])=="ordinary-high-exit")return 128+SIGKILL;
    if(argc==2 && std::string(argv[1])=="fail"){
        if(!std::getenv("HOME") || std::getenv("XMIND_TEST_PRIVATE_VALUE") || std::getenv("XLANG3_PYTHON_LIB")) return 9;
        std::cerr<<"expected diagnostic";
        return 7;
    }
    if(argc!=4&&argc!=5)return 2;
    try{
        const auto root=std::filesystem::canonical(argv[1]).string();
        if(argc==5&&std::string_view(argv[4])=="--edit-skip-journal"){
            edit_skip_journal(root,{argv[2],argv[3]});
            return 0;
        }
        for(const auto* prompt:{"/server","/server start 5173 / node private.js","  /server\tstop 5173","/SERVER\nprivate"}){
            require(local_server_prompt(prompt),"local command leaked to provider");
            ModelMessage message{MessageRole::user,prompt};
            protect_server_history(message);
            require(message.content=="[Local development server command. Arguments withheld.]","local command leaked through history");
        }
        {
            const std::string prompt="Without using any tools, what port did my last server start request specify?";
            const std::string start="/server start 5174 /private node secret.js --password PRIVATE --port 6000";
            auto history=[&](const std::string& command,const std::string& question,bool answer_only=true){
                ModelRequest request;
                request.answer_only=answer_only;
                request.messages={{MessageRole::user,"/server start 5555 / node older.js"},
                    {MessageRole::user,command},{MessageRole::user,question}};
                protect_server_history(request);
                require(request.messages.front().content=="[Local development server command. Arguments withheld.]","older command exposed");
                require(request.messages.back().content==question,"changed question");
                return request.messages[1].content;
            };
            const auto safe="[Local server start request for port 5174. Other arguments withheld. This request does not confirm execution.]";
            const auto hidden="[Local development server command. Arguments withheld.]";
            require(history(start,prompt)==safe&&history(start,"Which port was in the previous /server request?")==safe,
                    "no-tools port question lost validated port or leaked arguments");
            require(history(start,prompt,false)==hidden&&history(start,"What port does this project normally use?")==hidden&&
                    history(start,"What portfolio used the last server?")==hidden,
                    "server port disclosed on unrelated turn");
            for(const auto* command:{"/server input 5174 name PRIVATE expect","/server start 5174 /","/server start 5174 / node\nPRIVATE",
                                     "/server start 65536 / node","/server check 5174 PRIVATE"})
                require(history(command,prompt)==hidden,"invalid or private history exposed");
        }
        {
            ModelRequest request;
            request.tools={{"run_command","Run a foreground program after approval","{}"}};
            request.messages={{MessageRole::system,"Keep all safety rules."},{MessageRole::user,"Earlier coding question"},
                {MessageRole::assistant,"Keep this coding answer."}};
            const auto pairs=[&](int count){
                for(int i=0;i<count;++i){
                    request.messages.push_back({MessageRole::user,"/server start 5173 / node PRIVATE"});
                    request.messages.push_back({MessageRole::assistant,i%2?
                        "**Local server** · Process ended on port 5173." : "**Local server** · HTTP 200"});
                }
            };
            pairs(32);
            request.messages.push_back({MessageRole::developer,"Retain this boundary."});
            pairs(32);
            request.messages.push_back({MessageRole::user,"Run make test once."});
            protect_server_history(request);
            const auto count=request.messages.size();
            for(bool retry:{false,true}){
                const auto wire=cantorserve::text_actions(request,false,retry);
                require(wire.messages.size()==13,"repeated local server history crowded out the command");
                require(wire.messages.front().content.starts_with("Keep all safety rules.") &&
                    wire.messages.front().content.find("Repeated local server")!=std::string::npos &&
                    wire.messages[2].content=="Keep this coding answer." &&
                    wire.messages[7].content=="Retain this boundary." &&
                    wire.messages.back().content.starts_with("Run make test once."),"lost task or policy during projection");
                for(auto i:{4,9}){
                    require(wire.messages[i].content=="**Local server** · HTTP 200",
                        "latest distinct local server results changed order");
                }
                for(const auto& message:wire.messages)
                    require(message.content.find("PRIVATE")==std::string::npos,"server arguments leaked");
                require(request.messages.size()==count,"wire reduction modified original history");
            }
            for(const auto* question:{"Which port did I use?","How often did the SERVER stop?"}){
                auto copy=request;
                copy.messages.back().content=question;
                cantorserve::compact_server_replies(copy);
                require(copy.messages.size()==count,"lost history for a server question");
            }
            auto conversation=request;
            conversation.answer_only=true;
            conversation.tools.clear();
            cantorserve::compact_server_replies(conversation);
            require(conversation.messages.size()==count,"answer-only history changed");
            auto follow=request;
            follow.messages.back().content="Run make and report counts.";
            follow.messages.push_back({MessageRole::assistant,"",{{"build","run_command",R"({"executable":"make","arguments":[]})"}}});
            follow.messages.push_back({MessageRole::tool,"receipt",{},"build"});
            cantorserve::compact_server_replies(follow);
            require(follow.messages.size()==15 && follow.messages[13].tool_calls.at(0).id=="build" &&
                follow.messages.back().tool_call_id=="build" && follow.messages.back().content=="receipt",
                "reduction lost current tool results");
            auto mixed=request;
            mixed.messages[4].refusal="Keep this refusal";
            mixed.messages[6].content="Keep this reply";
            mixed.messages[8].provider_items_json="[{}]";
            cantorserve::compact_server_replies(mixed);
            require(mixed.messages[4].refusal=="Keep this refusal" && mixed.messages[6].content=="Keep this reply" &&
                mixed.messages[8].provider_items_json=="[{}]","lost non-local conversation data");
        }
        for(const auto* prompt:{"/server status","/server stop 1023","/server restart 65536",
                "/server stop +5173","/server status 5173/","/server stop 5173 now",
                "/server start 5173 /","/server start 5173 / \"node\"script",
                "/server start 5173 / node \"unfinished","/server stop 5173\n/server start",
                "/server check 5173 one two three","/server input 5173 one two"}){
            const auto request=parse_local_server(prompt,true,false);
            require(request.error=="server_invalid_command"&&request.arguments.is_null(),"malformed command became executable");
        }
        require(parse_local_server("/server",false,false).action=="help","bare command lost help");
        require(parse_local_server("/server check 5173",false,false).error=="server_browser_disabled","missing browser not explained");
        require(parse_local_server("/server start 5173 / node",true,true).error=="server_command_restricted","prohibited server launch");
        const auto parsed_launch=parse_local_server("/server start 5173 / \"my app\" \"a b\" \"\" tail",false,false);
        require(parsed_launch.action=="start"&&parsed_launch.port==5173&&parsed_launch.arguments.at("executable")=="my app"&&
                parsed_launch.arguments.at("arguments")==Json::array({"a b","","tail"}),"quoted argument boundaries changed");
        const auto input_request=parse_local_server("/server input 5173 \"Search here\" \"test data\" \"two results\"",true,false);
        require(input_request.action=="check"&&input_request.arguments.at("type")=="test data"&&
                input_request.arguments.at("expect")=="two results","browser input parsing failed");
        for(const auto* prompt:{"/server.js","/servers","Explain /server status",""," \n"})
            require(!local_server_prompt(prompt),"ordinary prompt became a local command");
        const auto end=std::chrono::steady_clock::now()+600s;
        {
            const TransportTimeoutDetails silence{TransportTimeoutSource::deadline,TransportTimeoutPhase::response_body};
            require(retry_silent_read(silence,false,false,false,60s) &&
                retry_silent_read({TransportTimeoutSource::native_operation,TransportTimeoutPhase::response_body},false,false,false,65s),
                "Eligible silent read could not recover");
            require(!retry_silent_read(silence,true,false,false,90s) && !retry_silent_read(silence,false,true,false,90s) &&
                !retry_silent_read(silence,false,false,true,90s) && !retry_silent_read(silence,false,false,false,59999ms) &&
                !retry_silent_read({TransportTimeoutSource::deadline,TransportTimeoutPhase::request_send},false,false,false,90s),
                "Unsafe or unbounded answer retry");
            ModelRequest read;
            read.tools={{"read_file","","{}"}};
            read.messages={{MessageRole::system,"Keep instructions"},{MessageRole::user,"Inspect the root build file"},
                {MessageRole::assistant,"",{{"read","read_file",R"({"path":"CMakeLists.txt"})"}}},
                {MessageRole::tool,R"json({"content":"project(xlang3)"})json",{},"read"}};
            auto denied=read;
            denied.messages.back().tool_call_id="foreign";
            require(!prepare_read_answer(denied),"Foreign read accepted");
            denied=read;denied.messages[2].tool_calls[0].name="edit_file";
            require(!prepare_read_answer(denied),"Edit accepted as a read");
            denied=read;denied.messages.back().content=R"({"error":"missing"})";
            require(!prepare_read_answer(denied),"Failed read accepted");
            require(prepare_read_answer(read)&&read.answer_only&&read.tools.empty()&&read.messages.size()==4 &&
                read.messages.front().content.starts_with("Keep instructions") && !prepare_read_answer(read),
                "Read retry changed instructions or offered tools");
            const auto wire=cantorserve::text_actions(read);
            require(wire.tools.empty()&&std::ranges::any_of(wire.messages,[](const auto& m){
                return m.content.find("project(xlang3)")!=std::string::npos;}),"Read evidence missing on wire");
        }
        require(provider_call_budget(300s,end,end-540s)==300s,"call limit extended");
        require(provider_idle_budget(60s,300s,false)==60s,"stream idle limit changed");
        require(provider_idle_budget(60s,300s,true)==300s,"JSON generation cut short before the call deadline");
        const auto retry_window=provider_call_budget(300s,end,end-217s);
        require(provider_idle_budget(60s,retry_window,true)==217s,"JSON fallback ignored the remaining run budget");
        require(provider_idle_budget(60s,0ms,true)==0ms,"expired fallback received extra time");
        require(provider_idle_budget(60s,120s,true)==120s && provider_idle_budget(60s,855ms,true)==855ms,
            "document exceeded remaining budget");
        require(provider_call_budget(300s,end,end-1250ms)==1250ms,"preparation time ignored");
        require(provider_call_budget(300s,end,end-999us)==0ms,"fractional deadline rounded up");
        require(provider_call_budget(300s,end,end+1s)==0ms,"expired call dispatched");
        require(!provider_timeout_phase(TransportTimeoutPhase::unspecified),"invented timeout phase");
        require(std::string_view(provider_timeout_phase(TransportTimeoutPhase::request_send))=="request_send" &&
            std::string_view(provider_timeout_phase(TransportTimeoutPhase::response_headers))=="response_headers" &&
            std::string_view(provider_timeout_phase(TransportTimeoutPhase::response_body))=="response_body","lost timeout phase");
        reported_tests_contract();
        compiler_followup_contract();
        unanswered_history_contract();
        command_history_contract();
        work_plan_contract();
        inverse_edit_contract();
        work_plan_progress_contract();
        read_progress_contract();
        command_replay_contract();
        agentflow::example_replay_contract();
        if(argc==4)search_contract(root);
        const auto exe=std::filesystem::canonical(argv[0]).string();
        const bool server_crash=argc==5&&std::string_view(argv[4])=="--server-owner-loss";
        const bool crash=server_crash||(argc==5&&std::string_view(argv[4])=="--owner-loss");
        int server_port=0;
        if(server_crash){
            const int fd=listener(0);
            sockaddr_in addr{};socklen_t size=sizeof(addr);
            require(getsockname(fd,reinterpret_cast<sockaddr*>(&addr),&size)==0,"allocate fixture port");
            server_port=ntohs(addr.sin_port);
            close(fd);
        }
        const auto db=root+"/command-contract-"+std::to_string(getpid())+".sqlite";
        struct Cleanup{
            std::string db;
            ~Cleanup(){for(auto ext:{"","-wal","-shm",".backend-lock"}){std::error_code ec;std::filesystem::remove(db+ext,ec);}}
        } clean{db};
        const std::string scenario=argc==5?argv[4]:"";
        const bool removal_crash=scenario.starts_with("--removal-");
        const bool early=scenario=="--removal-before", late=scenario=="--removal-missing";
        const auto patch_id=(early?"deadcafe":late?"deadfade":"deadbeef")+std::to_string(getpid());
        const std::string filename="creation-contract-"+std::to_string(getpid())+".txt";
        if(argc==4){
            // Fork before any persistence threads start. Exit after pwrite
            // and before truncate, while the approved operation is claimed.
            const auto target=root+"/"+filename;
            require(!std::filesystem::exists(target),"edit crash fixture collision");
            Cleanup fixture{target},journal{db+".edit"};
            const auto owner=fork();
            require(owner>=0,"edit owner fork");
            if(!owner){
                try{
                    std::ofstream(target)<<"original\n";
                    PosixWorkspaceFiles workspace(root);
                    PersistenceService child(journal.db,{argv[2],argv[3]});
                    child.create_session("writer","contract").get();
                    child.start_prompt_run("edit","writer",R"({"content":"shorten"})").get();
                    child.transition("edit",RunState::queued,RunState::running).get();
                    const auto plan=workspace.plan_replacement(filename,"original","new",1,{});
                    const auto expiry=std::chrono::duration_cast<std::chrono::milliseconds>(
                        (std::chrono::system_clock::now()+10s).time_since_epoch()).count();
                    auto job=std::async(std::launch::async,[&]{
                        after_first_file_effect=[]{::_exit(87);};
                        return workspace.execute_edit(child,"shorten","edit",plan,expiry);
                    });
                    while(job.wait_for(10ms)!=std::future_status::ready){
                        try{
                            if(child.operation("shorten").get().state!=OperationState::awaiting_approval)continue;
                            child.decide_operation("shorten",OperationDecision::allow,"local-owner").get();
                            break;
                        }catch(const NotFound&){}
                    }
                    job.get();
                }catch(...){}
                ::_exit(88);
            }
            int status=0;
            require(waitpid(owner,&status,0)==owner&&WIFEXITED(status)&&WEXITSTATUS(status)==87,"edit crash boundary missed");
            PosixWorkspaceFiles workspace(root);
            for(const std::string_view expected:{"new\ninal\n","user correction\n"}){
                require(workspace.snapshot_file(filename).content==expected,"wrong bytes before restart");
                {
                    PersistenceService reopened(journal.db,{argv[2],argv[3]});
                    workspace.recover_interrupted_removals(reopened);
                    const auto op=reopened.operation("shorten").get();
                    require(op.state==OperationState::uncertain&&reopened.run("edit").get().state==RunState::failed,
                        "lost interrupted edit evidence");
                    if(expected=="user correction\n"){
                        reopened.start_prompt_run("retry","writer",R"({"content":"retry"})").get();
                        reopened.transition("retry",RunState::queued,RunState::running).get();
                        auto retry=op.spec;
                        retry.run_id="retry";
                        const auto until=std::chrono::duration_cast<std::chrono::milliseconds>(
                            (std::chrono::system_clock::now()+10s).time_since_epoch()).count();
                        try{
                            reopened.request_operation("retry-edit",retry,until).get();
                            throw std::runtime_error("unresolved edit reached approval");
                        }catch(const WorkspaceEffectUncertain&){}
                        const auto stopped=reopened.operation("retry-edit").get();
                        require(stopped.state==OperationState::cancelled&&stopped.decision_actor.empty(),"Unresolved edit received an approval");
                        reopened.transition("retry",RunState::running,RunState::cancelled).get();
                    }
                    require(workspace.snapshot_file(filename).content==expected,"restart replayed the edit");
                }
                if(expected=="new\ninal\n")std::ofstream(target)<<"user correction\n";
            }
            std::cout<<"Interrupted edit stayed uncertain across two restarts, blocked retry and preserved user correction\n";
        }
        if(removal_crash){
            const auto target=root+"/"+filename, staged=root+"/.xmind-restore-"+patch_id;
            require(!std::filesystem::exists(target)&&!std::filesystem::exists(staged),"fixture already present");
            const auto owner=fork();
            require(owner>=0,"removal owner fork");
            if(owner>0){
                Cleanup public_file{target},hidden_file{staged};
                int status=0;
                require(waitpid(owner,&status,0)==owner&&WIFEXITED(status)&&WEXITSTATUS(status)==86,
                        "owner did not exit at crash boundary");
                require(std::filesystem::exists(target)==early&&std::filesystem::exists(staged)==(!early&&!late),"wrong crash boundary");
                const auto read=[](const std::string& path){
                    std::ifstream in(path,std::ios::binary);
                    require(in.good(),"missing file");
                    return std::string(std::istreambuf_iterator<char>(in),{});
                };
                if(!late)require(read(early?target:staged)=="sample\n","wrong original data");
                if(scenario=="--removal-collision")std::ofstream(target)<<"newer!\n";
                if(scenario=="--removal-modified")std::ofstream(staged)<<"edited\n";
                PersistenceService recovered(db,{argv[2],argv[3]});
                PosixWorkspaceFiles files(root);
                const auto id=patch_id+"-0";
                require(recovered.operation(id).get().state==OperationState::uncertain,"lost crash uncertainty");
                files.recover_interrupted_removals(recovered);
                const auto op=recovered.operation(id).get();
                require(recovered.run("first").get().state==RunState::failed,"resumed interrupted run");
                if(early||scenario=="--removal-rollback"){
                    require(op.state==OperationState::failed&&Json::parse(op.result_json).at("rollback")=="original_verified"&&
                            read(target)=="sample\n"&&!std::filesystem::exists(staged),"rollback failed");
                }else{
                    require(op.state==OperationState::uncertain,"unsafe rollback cleared quarantine");
                    if(scenario=="--removal-collision")require(read(target)=="newer!\n"&&read(staged)=="sample\n","overwrote replacement");
                    else require(!std::filesystem::exists(target),"recreated a missing or modified file");
                    if(scenario=="--removal-modified")require(read(staged)=="edited\n","changed staged data");
                }
                require(recovered.take_interrupted_removals().empty(),"reused startup recovery claim");
                return 0;
            }
        }
        int report[2]{};
        if(crash){
            require(pipe(report)==0,"report pipe");
            const auto owner=fork();
            require(owner>=0,"owner fork");
            if(owner>0){
                close(report[1]);
                pollfd source{report[0],POLLIN,0};
                std::array<pid_t,4> ids{};
                const bool launched=poll(&source,1,8000)>0&&read(report[0],ids.data(),sizeof(ids))==sizeof(ids);
                close(report[0]);
                kill(owner,SIGKILL);
                int status=0;
                require(waitpid(owner,&status,0)==owner&&WIFSIGNALED(status)&&WTERMSIG(status)==SIGKILL&&launched,"owner did not reach dispatch");
                require(ids[0]>1&&ids[1]>1&&ids[2]>1,"invalid process identities");
                require(server_crash||ids[3]>1,"missing same-group worker");
                for(const auto id:{ids[0],ids[1],-ids[2],ids[3]}){
                    if(id==0)continue;
                    // Only ESRCH confirms retirement. An inconclusive probe must
                    // not terminate observation early or count as a dead process.
                    int first_error=0;
                    for(int i=0;;++i){
                        const int error=kill(id,0)<0?errno:0;
                        if(error==ESRCH)break;
                        if(error&&!first_error)first_error=error;
                        if(i==150)throw std::runtime_error("owner loss retirement unconfirmed for "+
                            std::to_string(id)+" after 150 waits, last errno "+std::to_string(error)+
                            ", first probe error "+std::to_string(first_error));
                        poll(nullptr,0,20);
                    }
                    if(first_error)std::cout<<"Owner loss probe returned errno "<<first_error<<" before ESRCH\n";
                }
                PersistenceService recovered(db,{argv[2],argv[3]});
                require(recovered.operation("owner-loss").get().state==OperationState::uncertain,"crash lost effect uncertainty");
                if(server_crash){
                    close(listener(server_port));
                    require(recovered.run("first").get().state==RunState::completed,"lost completed server turn");
                    std::cout<<"Server owner loss retired the process tree, released the port and preserved uncertainty\n";
                    return 0;
                }
                require(recovered.run("first").get().state==RunState::failed,"crash did not fail the interrupted run");
                std::cout<<"Foreground owner loss retired the command, descendant and group and preserved uncertainty\n";
                return 0;
            }
            close(report[0]);
        }
        PersistenceService store(db,{argv[2],argv[3]});
        PosixWorkspaceFiles files(root);
        PosixValidation runner("",{true,files.root_path(),files.identity(),"0123456789abcdef0123456789abcdef"},argv[3]);
        store.create_session("owner","contract").get();
        store.create_session("other","contract").get();
        auto begin=[&](std::string run,std::string session){
            store.start_prompt_run(run,session,R"({"content":"development command"})").get();
            store.transition(run,RunState::queued,RunState::running).get();
        };
        begin("first","owner");
        const auto expiry=std::chrono::duration_cast<std::chrono::milliseconds>(
            (std::chrono::system_clock::now()+60s).time_since_epoch()).count();
        if(crash){
            auto job=std::async(std::launch::async,[&]{
                if(!server_crash)return runner.command(store,"first","owner-loss",exe,{"owner-loss-tree"},expiry,{});
                Json launch{{"action","start"},{"port",server_port},{"executable",exe},
                            {"arguments",Json::array({"serve-tree",std::to_string(server_port)})}};
                return runner.server(store,"first","owner-loss",launch.dump(),expiry,{});
            });
            bool approved=false;
            for(;;){
                if(job.valid()&&job.wait_for(10ms)==std::future_status::ready){
                    const auto outcome=job.get();
                    require(server_crash&&Json::parse(outcome).at("state")=="ready","unexpected command completion");
                    (void)store.complete_run("first",R"({"content":"ready"})").get();
                }
                try{
                    if(!approved){
                        if(store.operation("owner-loss").get().state!=OperationState::awaiting_approval)continue;
                        (void)store.decide_operation("owner-loss",OperationDecision::allow,"local-owner").get();
                        approved=true;
                    }
                    if(server_crash&&job.valid())continue;
                    const auto bytes=store.read_process_output("owner-loss","stdout",0,128).get().bytes;
                    if(!bytes.ends_with('\n'))continue;
                    std::array<pid_t,4> ids{};
                    std::istringstream input(bytes);
                    require(bool(input>>ids[0]>>ids[1]>>ids[2]),"missing tree identity");
                    if(!server_crash)require(bool(input>>ids[3]),"missing resistant worker");
                    require(write(report[1],ids.data(),sizeof(ids))==sizeof(ids),"cannot report tree");
                    for(;;)pause();
                }catch(const NotFound&){}
            }
        }
        Cleanup cleanup_file{root+"/"+filename};
        auto create=[&](std::string op,OperationDecision decision,InstructionPrecondition guidance={},std::stop_source* stop=nullptr){
            auto job=std::async(std::launch::async,[&]{
                if(stop)after_first_file_effect=[stop]{stop->request_stop();};
                return files.execute_creation(store,op,"first",filename,"sample\n",expiry,stop?stop->get_token():std::stop_token{},guidance);
            });
            while(job.wait_for(10ms)!=std::future_status::ready){
                try {
                    const auto proposal=store.operation(op).get();
                    require(proposal.spec.tool=="create_file" && proposal.state==OperationState::awaiting_approval,"wrong creation proposal");
                    require(!std::filesystem::exists(root+"/"+filename),"created before approval");
                    store.decide_operation(op,decision,"local-owner").get();
                    break;
                } catch(const NotFound&) {}
            }
            return job.get();
        };
        bool refused=false;
        try{create("create-deny",OperationDecision::deny);}catch(const PermissionDenied&){refused=true;}
        require(refused && !std::filesystem::exists(root+"/"+filename),"creation denial ignored");
        const InstructionPrecondition stale{"[]",[](std::stop_token){throw ToolGuidanceChanged("changed after proposal");}};
        try{create("stale-create",OperationDecision::allow,stale);throw std::runtime_error("stale guide allowed file creation");}
        catch(const ToolGuidanceChanged&){}
        require(!std::filesystem::exists(root+"/"+filename)&&store.operation("stale-create").get().state==OperationState::failed,
            "stale guide creation claim not settled");
        std::stop_source before_create,after_create;
        InstructionPrecondition stop_before;
        stop_before.before_effect=[&](const auto&,auto){before_create.request_stop();};
        try{create("cancel-create",OperationDecision::allow,stop_before,&before_create);
            throw std::runtime_error("creation ignored stop before opening");}
        catch(const ToolCancelled&){}
        require(!std::filesystem::exists(root+"/"+filename)&&store.operation("cancel-create").get().state==OperationState::failed,
            "stop before creation left a file or uncertain outcome");
        require(create("create-allow",OperationDecision::allow,{},&after_create).content=="sample\n"&&
            after_create.stop_requested()&&store.operation("create-allow").get().state==OperationState::succeeded,
            "stop after exclusive creation lost approved content");
        bool conflict=false;
        try{files.execute_creation(store,"overwrite","first",filename,"different",expiry);}catch(const ToolCreationTargetExists&){conflict=true;}
        require(conflict && files.snapshot_file(filename).content=="sample\n","overwrote existing file");
        // Changing a different line must invalidate an edit even when the
        // literal still occurs exactly once and the byte length is unchanged.
        PosixEditVersions versions;
        auto write=[&](const std::string& text){
            std::ofstream out(root+"/"+filename,std::ios::binary|std::ios::trunc);
            out<<text;out.close();require(out.good(),"fixture write");
        };
        {
            const auto source=store.operation("create-allow").get();
            const auto removal=std::get<WorkspaceRemovalPlan>(inverse_saved_operation(source,files.identity()));
            auto corrupt=source;
            auto body=Json::parse(source.result_json);body["parent_id"]="different";
            corrupt.result_json=body.dump();
            try{inverse_saved_operation(corrupt,files.identity());throw std::runtime_error("foreign directory accepted");}
            catch(const ToolAccessDenied&){}
            auto remove=[&](std::string patch,OperationDecision decision,bool race){
                auto job=std::async(std::launch::async,[&]{files.execute_removal(store,patch,"first",removal,expiry,{});});
                while(job.wait_for(10ms)!=std::future_status::ready){
                    try{
                        const auto pending=store.operation(patch+"-0").get();
                        const auto args=Json::parse(pending.spec.arguments_json);
                        require(pending.state==OperationState::awaiting_approval&&pending.spec.tool=="patch_file"&&
                            args.at("action")=="delete"&&args.at("before_content")=="sample\n"&&
                            args.at("after_exists")==false&&files.snapshot_file(filename).content=="sample\n",
                            "invalid creation rollback review");
                        if(race)write("user!!\n");
                        store.decide_operation(pending.id,decision,"local-owner").get();
                        break;
                    }catch(const NotFound&){}
                }
                job.get();
            };
            if(removal_crash){
                remove(patch_id,OperationDecision::allow,false);
                throw std::runtime_error("missed removal crash");
            }
            try{remove("aa01",OperationDecision::deny,false);throw std::runtime_error("ignored deletion denial");}
            catch(const PermissionDenied&){}
            try{remove("aa02",OperationDecision::allow,true);throw std::runtime_error("removed concurrent edit");}
            catch(const ToolContentConflict&){}
            require(files.snapshot_file(filename).content=="user!!\n"&&
                store.operation("aa02-0").get().state==OperationState::failed,"lost concurrent edit");
            write("sample\n");
            remove("aa03",OperationDecision::allow,false);
            require(!std::filesystem::exists(root+"/"+filename),"created file remained");
            const auto restore=std::get<WorkspaceCreatePlan>(inverse_saved_operation(store.operation("aa03-0").get(),files.identity()));
            require(restore.path==filename&&restore.content=="sample\n"&&restore.parent_id==removal.parent_id,
                    "deletion receipt did not retain original bytes");
            try{files.execute_creation(store,"wrong-parent","first",filename,restore.content,expiry,{},{},"changed");
                throw std::runtime_error("wrong parent accepted");}
            catch(const ToolContentConflict&){}
            write("another file");
            try{files.execute_creation(store,"restore-collision","first",filename,restore.content,expiry,{},{},restore.parent_id);
                throw std::runtime_error("restored over user file");}
            catch(const ToolContentConflict&){}
            require(files.snapshot_file(filename).content=="another file","overwrote new file");
        }
        write("sample\none\n");
        try{(void)files.plan_replacement(filename,"\n","x",1,{});
            throw std::runtime_error("ambiguous edit accepted");}
        catch(const ToolEditTooManyMatches&){}
        try{(void)files.plan_replacement(filename,"absent","x",1,{});
            throw std::runtime_error("missing edit accepted");}
        catch(const ToolEditTooManyMatches&){throw std::runtime_error("missing edit reported as ambiguous");}
        catch(const ToolEditLiteralMismatch&){}
        require(files.plan_replacement(filename,"\n","x",2,{}).after_content=="samplexonex" &&
            files.snapshot_file(filename).content=="sample\none\n","match diagnosis changed source or exact-count semantics");
        versions.read(files.snapshot_file(filename));versions.advance();
        write("sample\ntwo\n");
        versions.read(files.snapshot_file(filename));
        const auto propose=[&]{
            return files.plan_replacement(filename,"sample","new",1,{},&versions);
        };
        try{(void)propose();throw std::runtime_error("same-batch read masked stale source");}
        catch(const ToolEditObservationStale&){}
        const auto alias = "C" + filename.substr(1);
        std::error_code alias_error;
        const bool folded = std::filesystem::equivalent(root+"/"+filename, root+"/"+alias, alias_error);
        if (folded) {
            try { (void)files.plan_replacement(alias,"sample","new",1,{},&versions);
                  throw std::runtime_error("case alias masked stale source"); }
            catch (const ToolEditObservationStale&) {}
        }
        auto other = files.snapshot_file(filename);
        other.path = alias;
        try { versions.verify(other); throw std::runtime_error("identity alias masked stale source"); }
        catch (const ToolEditObservationStale&) {}
        other.file_id += "-distinct";
        versions.verify(other); // Separate case-sensitive sibling.
        other.path = filename;
        try { versions.verify(other); throw std::runtime_error("replacement accepted"); }
        catch (const ToolEditObservationStale&) {}
        if (folded) versions.read(files.snapshot_file(alias));
        versions.advance();
        // Simulate a save-by-rename with identical bytes. Hold the prior
        // inode under a unique name so it cannot be reused by the filesystem.
        {
            const auto old = files.snapshot_file(filename);
            PosixEditVersions saved;
            saved.read(old);
            saved.advance();
            std::string pattern = root + "/contract-save-XXXXXX";
            const int temp = ::mkstemp(pattern.data());
            require(temp >= 0, "save fixture");
            ::close(temp);
            Cleanup backup{pattern};
            std::filesystem::rename(root+"/"+filename, pattern);
            try { (void)files.plan_replacement(filename,"sample","new",1,{},&saved);
                  throw std::runtime_error("deleted observation did not stop edit"); }
            catch (const ToolEditObservationStale&) {}
            std::filesystem::copy_file(pattern, root+"/"+filename);
            const auto target = folded ? alias : filename;
            const auto replacement = files.snapshot_file(target);
            require(old.file_id != replacement.file_id && old.content == replacement.content,
                    "save did not replace identity");
            const auto retry = [&] { return files.plan_replacement(target,"sample","new",1,{},&saved); };
            try { (void)retry(); throw std::runtime_error("unseen spelling hid replacement"); }
            catch (const ToolEditObservationStale&) {}
            saved.read(replacement);
            try { (void)retry(); throw std::runtime_error("pending read hid replacement"); }
            catch (const ToolEditObservationStale&) {}
            saved.advance();
            require(retry().before.file_id == replacement.file_id,"fresh replacement read rejected");
            std::filesystem::rename(pattern,root+"/"+filename);
        }
        auto unrelated = files.snapshot_file(filename);
        unrelated.file_id += "-different";
        unrelated.path = filename + "/removed.txt"; // Parent is now a regular file.
        PosixEditVersions disappeared;
        disappeared.read(unrelated);
        disappeared.advance();
        require(files.plan_replacement(filename,"sample","new",1,{},&disappeared).after_content=="new\ntwo\n",
                "unrelated removed directory blocked edit");
        unrelated.path = std::string(300, 'x') + "/source.txt"; // ENAMETOOLONG
        disappeared.read(unrelated);
        disappeared.advance();
        try { (void)files.plan_replacement(filename,"sample","new",1,{},&disappeared);
              throw std::runtime_error("indeterminate directory lookup bypassed guard"); }
        catch (const ToolEditObservationStale&) {}
        const auto plan=propose();
        require(plan.after_content=="new\ntwo\n","fresh read did not allow new proposal");
        std::stop_source after_write;
        auto approve=[&](const std::string& id,const WorkspaceEditPlan& edit,bool race){
            auto job=std::async(std::launch::async,[&]{
                if(id=="fresh-edit")after_first_file_effect=[&]{after_write.request_stop();};
                return files.execute_edit(store,id,"first",edit,expiry,id=="fresh-edit"?after_write.get_token():std::stop_token{});
            });
            while(job.wait_for(10ms)!=std::future_status::ready){
                try{
                    const auto pending=store.operation(id).get();
                    require(pending.state==OperationState::awaiting_approval,"missing edit approval");
                    if(race)write("sample\nuser\n");
                    store.decide_operation(id,OperationDecision::allow,"local-owner").get();
                    break;
                }catch(const NotFound&){}
            }
            return job.get();
        };
        try{(void)approve("changed-during-review",plan,true);throw std::runtime_error("stale approval wrote");}
        catch(const ToolContentConflict&){}
        const auto rejected=store.operation("changed-during-review").get();
        require(rejected.state==OperationState::failed &&
            Json::parse(rejected.result_json).at("reason")=="stale_edit_precondition" &&
            files.snapshot_file(filename).content=="sample\nuser\n","user text or rejection receipt lost");
        versions.read(files.snapshot_file(filename));versions.advance();
        versions.written(approve("fresh-edit",propose(),false));
        require(after_write.stop_requested()&&store.operation("fresh-edit").get().state==OperationState::succeeded&&
            files.snapshot_file(filename).content=="new\nuser\n","stop after pwrite left old trailing bytes");
        std::cout<<"Stop before creation and during approved creation and shortening passed\n";
        require(files.plan_replacement(filename,"new","updated",1,{},&versions).after_content=="updated\nuser\n",
                "successful edit did not advance version");
        if (folded) versions.verify(files.snapshot_file(alias));
        {
            const auto insert=files.plan_replacement(filename,"new","new\nextra",1,{},&versions);
            const auto saved=approve("insert-once",insert,false);
            versions.edited(saved,"new","new\nextra","insert-once");
            versions.read(files.snapshot_file(filename));
            versions.advance();
            const auto replay=files.plan_replacement(filename,"new","new\nextra",1,{},&versions);
            require(replay.after_content=="new\nextra\nextra\nuser\n","fixture must allow a second insertion");
            require(versions.prior_edit(replay.before,"new","new\nextra")=="insert-once","duplicate reached review");
            require(versions.prior_edit(replay.before,"new","new\nother").empty(),"different replacement suppressed");
            require(versions.prior_edit(replay.before,"ne","wnew\nextra").empty(),"edit digest lost field boundaries");
            require(PosixEditVersions{}.prior_edit(replay.before,"new","new\nextra").empty(),"prior turn leaked");
            auto other=saved;
            other.file_id+="x";
            require(versions.prior_edit(other,"new","new\nextra").empty(),"replacement file suppressed");
            write("new\nother\nuser\n");
            versions.read(files.snapshot_file(filename));
            versions.advance();
            const auto changed=files.plan_replacement(filename,"new","new\nextra",1,{},&versions);
            require(versions.prior_edit(changed.before,"new","new\nextra").empty(),"fresh user content suppressed");
        }
        {
            const auto project=[](const Json& data,bool diagnostics=true,bool failures=true){
                return watch_protocol::project("run.failed",data,diagnostics,false,true,true,true,true,true,true,failures).at("payload");
            };
            Json failure={{"reason","provider_incomplete_action"},{"action_error","empty"},{"private","omit"}};
            for(auto state:{"missing","null","empty","whitespace"}){
                failure["content_state"]=state;
                const auto row=project(failure);
                require(row==Json{{"state","failed"},{"reason","provider_incomplete_action"},{"action_error","empty"},{"content_state",state}} &&
                        project(row)==row,"empty action failure must survive both projections");
            }
            require(project(failure,false)==Json{{"state","failed"}} &&
                    project(failure,true,false)==Json{{"state","failed"},{"reason","provider_incomplete_action"}},"action failure opt-in");
            failure["content_state"]="private";
            require(!project(failure).contains("content_state"),"unknown content state");
            failure["content_state"]="empty";
            failure["action_error"]="output_limit";
            require(project(failure).at("action_error")=="output_limit" && !project(failure).contains("content_state"),"irrelevant content state");
            failure["reason"]="provider_timeout";
            require(!project(failure).contains("action_error"),"unrelated failure details");
        }
        for(const std::string kind:{"agent.incomplete_action_retry","run.failed"}){
            Json raw={{"action_error","invalid_action"},{"reason","provider_incomplete_action"},
                      {"rejected_attempt",std::string(32,'a')},{"first_token_ms",100689},{"private","omit"}};
            auto project=[&](const Json& data,bool enabled){
                return watch_protocol::project(kind,data,true,false,true,true,true,true,enabled).at("payload");
            };
            const auto result=project(raw,true);
            require(result.at("first_token_ms")==100689 && !result.contains("private") &&
                    project(result,true)==result && !project(raw,false).contains("first_token_ms"),"rejected timing negotiation");
            raw["first_token_ms"]=-1;
            require(!project(raw,true).contains("first_token_ms"),"negative rejected latency");
            raw["first_token_ms"]=0;
            raw["rejected_attempt"]="malformed";
            require(!project(raw,true).contains("first_token_ms"),"unbound rejected timing");
        }
        {
            const std::string kind="agent.read_answer_retry";
            const Json raw={{"rejected_attempt",std::string(32,'b')},{"timeout_kind","deadline"},
                            {"received_output",false},{"phase","response_body"},{"private","hidden"}};
            const auto page=watch_protocol::project(kind,raw,true);
            const auto& safe=page.at("payload");
            require(page.at("kind")==kind && safe.size()==2 && !safe.contains("private") &&
                    watch_protocol::project_page(kind,safe,true,false)==page,"read retry lost in CLI projection");
            require(watch_protocol::project(kind,safe,true).at("kind")=="progress" &&
                    watch_protocol::project_page(kind,safe,false,false).at("kind")=="progress","compact retry outside diagnostics");
            for(const auto& field:{"timeout_kind","rejected_attempt","private"}){
                auto bad=safe;bad[field]="invalid";
                require(watch_protocol::project_page(kind,bad,true,false).at("kind")=="progress","invalid read retry");
            }
        }
        {
            const Json old_retry={{"rejected_attempt",std::string(32,'a')}};
            const auto replay=[](const Json& data,bool legacy){
                return watch_protocol::project("agent.incomplete_action_retry",data,true,false,true,true,true,true,true,legacy);
            };
            const auto projected=replay(old_retry,true);
            require(projected.at("kind")=="agent.incomplete_action_retry" && projected.at("payload")==old_retry &&
                    replay(old_retry,false).at("kind")=="progress","legacy retry projection");
            auto malformed=old_retry;malformed["retry_format"]="invalid";
            require(replay(malformed,true).at("kind")=="progress","invalid retry downgraded");
        }
        const auto hit=watch_protocol::project("model.usage",Json{{"prompt_cache_hit_tokens",7},{"private",42}},true);
        require(hit.at("payload")==Json{{"cached_tokens",7}},"cache projection lost or leaked metadata");
        for(auto code:{"file_version_conflict","repeated_command","repeated_read","read_evidence_missing","repeated_edit_conflict",
                       "execution_budget_exhausted","model_turn_limit","context_capacity_exceeded","context_unavailable"}){
            const Json failure={{"reason",code},{"private","text"}};
            const auto reason=watch_protocol::project("run.failed",failure,true);
            require(reason.at("payload")==Json{{"state","failed"},{"reason",code}},"CLI stop reason projection");
            require(watch_protocol::project("run.failed",failure).at("payload")==Json{{"state","failed"}},
                    "CLI diagnostic reason exposed by default");
        }
        std::cout<<"File version checks protected concurrent changes before and during review\n";
        bool escaped=false;
        try{files.execute_creation(store,"escape","first","../"+filename,"outside",expiry);}catch(const ToolAccessDenied&){escaped=true;}
        require(escaped,"parent traversal accepted");
        auto review=[&](std::string op,auto task,OperationDecision decision=OperationDecision::allow,std::string program={}){
            auto work=std::async(std::launch::async,task);
            while(true){
                try{
                    auto proposal=store.operation(op).get();
                    require(proposal.state==OperationState::awaiting_approval,"effect without approval");
                    const auto plan=Json::parse(proposal.spec.arguments_json);
                    const bool correct_tool=plan.at("executable")== (program.empty()?exe:program);
                    const auto name=std::filesystem::path(program).filename();
                    const auto expected=(name!="ctest"&&name!="xlang3")?Json::array():Json::array({Json{{"name","XLANG3_PYTHON_LIB"},
                        {"value",std::filesystem::canonical(argv[3]).string()}}});
                    const bool matches=plan.at("environment")==expected;
                    if(!correct_tool||!matches)store.decide_operation(op,OperationDecision::deny,"local-owner").get();
                    require(correct_tool,"wrong executable");
                    require(matches,"approval lacks the configured standard library");
                    store.decide_operation(op,decision,"local-owner").get();
                    break;
                }catch(const NotFound&){
                    if(work.wait_for(10ms)==std::future_status::ready){work.get();throw std::runtime_error("no proposal");}
                }
            }
            return Json::parse(work.get());
        };
        try{runner.command(store,"first","missing-program","xmind-contract-unavailable-4d7622",{},expiry,{});
            throw std::runtime_error("unavailable command accepted");}
        catch(const ExecutableUnavailable&){}
        try{store.operation("missing-program").get();throw std::runtime_error("missing program recorded an approval");}
        catch(const NotFound&){}
        try{runner.command(store,"first","relative-command","subdir/program",{},expiry,{});
            throw std::runtime_error("relative command accepted");}
        catch(const ExecutableUnavailable&){throw std::runtime_error("invalid path offered a launch fallback");}
        catch(const ProcessBeforeDispatchError&){}
        try{review("stale-command",[&]{return runner.command(store,"first","stale-command",exe,{"fail"},expiry,{},stale);});
            throw std::runtime_error("stale guide allowed command");}
        catch(const ToolGuidanceChanged&){}
        require(store.operation("stale-command").get().state==OperationState::failed,"stale command claim not settled");
        bool denied=false;
        try{review("deny",[&]{return runner.command(store,"first","deny",exe,{"fail"},expiry,{});},OperationDecision::deny);}
        catch(const PermissionDenied&){denied=true;}
        require(denied,"denial not honored");
        setenv("XMIND_TEST_PRIVATE_VALUE","not-for-child-processes",1);
        setenv("XLANG3_PYTHON_LIB","untrusted-parent-library",1);
        // Inspect denied plans without running a build or waiting for its deadline.
        {
            const auto tool=root+"/cmake";
            std::filesystem::create_hard_link(exe,tool);
            struct RemoveTool {std::string path; ~RemoveTool(){::unlink(path.c_str());}} cleanup{tool};
            for(const auto* action:{"--build","--version"}){
                const auto op=std::string("cap")+action;
                const auto until=std::chrono::duration_cast<std::chrono::milliseconds>(
                    (std::chrono::system_clock::now()+10min).time_since_epoch()).count();
                try{
                    review(op,[&]{return runner.command(store,"first",op,tool,{action},until,{},{},
                        std::chrono::steady_clock::now()+30min);},OperationDecision::deny,tool);
                    throw std::runtime_error("denied build reached dispatch");
                }catch(const PermissionDenied&){}
                const auto plan=Json::parse(store.operation(op).get().spec.arguments_json);
                require(plan.at("timeout_ms")== (op=="cap--build"?1200000:480000),"incorrect build approval deadline");
            }
        }
        // Give the probe a runner basename without depending on a system CTest installation.
        const auto probe=root+"/ctest";
        std::filesystem::create_hard_link(exe,probe);
        {
            struct RemoveProbe {std::string path; ~RemoveProbe(){::unlink(path.c_str());}} cleanup{probe};
            CommandReplay recovery;
            ModelToolCall check{"original","run_command",Json{{"executable",probe},{"arguments",{"library-probe"}}}.dump()};
            bool skipped=false;
            auto notice=[&](const std::string& previous,bool repeated){
                require(previous=="library-probe" && !repeated,"wrong recovery receipt");
                skipped=true;
            };
            const auto result=recovery.invoke(check,true,[&]{
                const auto exit=review("library-probe",[&]{
                    return runner.command(store,"first","library-probe",probe,{"library-probe"},expiry,{});
                },OperationDecision::allow,probe);
                return Json::parse(runner.observation(store,"first",exit.dump()));
            },notice);
            require(result.at("exit_code")==0 && result.at("stdout").at("data")==std::filesystem::canonical(argv[3]).string(),
                    "reviewed standard library missing from child");
            recovery.recovering_reply();
            const auto page=Json{{"operation_id","library-probe"},{"channel","stdout"},{"offset",0}}.dump();
            const auto output=recovery.invoke({"page","read_command_output",page},true,[&]{
                return Json::parse(runner.output(store,"first",page));
            },notice);
            require(output.at("data")==result.at("stdout").at("data") && !skipped,"recovery lost stored output");
            check.id="recovered";
            const auto duplicate=recovery.invoke(check,true,[]()->Json{
                throw std::runtime_error("recovery reached a second command approval");
            },notice);
            require(skipped && duplicate.at("executed")==false && duplicate.at("previous_exit_code")==0 &&
                    !duplicate.contains("stdout"),"recovered command lacked a skip receipt");
        }
        const auto local="./"+std::filesystem::path(exe).filename().string();
        CommandReplay replay;
        int launches=0;
        auto checked_command=[&](const std::string& program,const std::string& action,bool repeat){
            const auto args=Json{{"executable",program},{"arguments",Json::array({action})}};
            return replay.invoke({repeat?"retry":"initial","run_command",args.dump()},true,[&]{
                require(!repeat,"duplicate reached approval");
                ++launches;
                return review(action,[&]{return runner.command(store,"first",action,program,{action},expiry,{});});
            },[&](const auto& op,bool again){
                require(repeat && op==action && !again,"incorrect operation attribution");
            });
        };
        auto captured=[&](const std::string& op){
            std::array<std::string,2> channels;
            std::int64_t executing=0;
            std::size_t count=0;
            for(const auto& event:store.events("first").get()){
                if(event.kind!="process.output" && event.kind!="operation.executing")continue;
                const auto data=Json::parse(event.json);
                if(data.at("operation_id")!=op)continue;
                if(event.kind=="operation.executing"){
                    executing=data.at("at_ms").get<std::int64_t>();
                    continue;
                }
                require(executing>0 && data.at("at_ms").get<std::int64_t>()>=executing,
                        "output missing its original execution timeline");
                const bool error=data.at("channel")=="stderr";
                require((error||data.at("channel")=="stdout") && data.at("encoding")=="hex" &&
                        data.at("profile_id")=="workspace-command","wrong stream binding");
                auto& bytes=channels[error];
                const auto hex=data.at("data").get<std::string>();
                require(!hex.empty()&&hex.size()<=8192&&hex.size()%2==0 &&
                        data.at("offset")==bytes.size()&&data.at("retained_bytes")==hex.size()/2,
                        "non-contiguous process output");
                for(std::size_t i=0;i<hex.size();i+=2)bytes.push_back(static_cast<char>(std::stoul(hex.substr(i,2),nullptr,16)));
                ++count;
            }
            require(count<=74 && channels[0].size()+channels[1].size()<=32768,"unbounded output journal");
            return channels;
        };
        auto failed=checked_command(local,"fail",false);
        require(failed["exit_code"]==7 && failed["stderr"]["data"]=="expected diagnostic","lost failure details");
        const auto verbose=checked_command(exe,"verbose",false);
        require(checked_command(local,"fail",true).at("previous_exit_code")==7 &&
                checked_command(exe,"verbose",true).at("previous_exit_code")==2 &&
                launches==2,"alternating failures reran or mixed receipts");
        require(verbose.at("truncated")==true && verbose.at("exit_code")==2,"expected truncated failure");
        const auto killed=checked_command(local,"signal-death",false);
        const auto ordinary=checked_command(local,"ordinary-high-exit",false);
        require(killed.value("termination_signal",0)==SIGKILL && killed["exit_code"]==128+SIGKILL &&
                ordinary["exit_code"]==killed["exit_code"] && !ordinary.contains("termination_signal"),
                "lost POSIX signal or inferred signal from ordinary exit");
        require(captured("deny")==std::array<std::string,2>{},"denied output");
        require(captured("fail")[1]=="expected diagnostic","missing stderr events");
        auto streamed=captured("verbose");
        require(streamed[0]==verbose.at("stdout").at("data").get<std::string>() && streamed[1]==verbose.at("stderr").at("data").get<std::string>(),
                "live command bytes differ from retained output");
        std::uint64_t sampled=0;
        unsigned samples=0;
        for(const auto& event:store.events("first").get()){
            if(event.kind!="process.progress")continue;
            const auto data=Json::parse(event.json);
            require(data.size()==4 && data.at("at_ms").get<std::int64_t>()>0 && data.at("operation_id")=="verbose" &&
                    data.at("profile_id")=="workspace-command" && data.at("output_bytes")>sampled,
                    "unrelated, leaking or stale progress event");
            sampled=data.at("output_bytes").get<std::uint64_t>();
            ++samples;
        }
        require(samples>=1 && samples<=2 && sampled==verbose.at("stdout").at("byte_count").get<std::uint64_t>()+
                verbose.at("stderr").at("byte_count").get<std::uint64_t>() && sampled>32768,
                "progress did not cover the full durable log");
        const auto diag=Json::parse(runner.observation(store,"first",verbose.dump()));
        require(diag.at("stdout").at("tail").get<std::string>().ends_with("last stdout line"),"missing final stdout");
        require(diag.at("stderr").value("tail",diag.at("stderr").value("data",""))=="src/main.cpp:42: expected identifier","missing compiler error");
        const auto build_lines=checked_command(exe,"build-lines",false);
        const auto excerpt=Json::parse(runner.observation(store,"first",build_lines.dump())).at("stdout");
        require(excerpt.value("first_line","")=="clang++ demo.cpp -o demo\n" &&
                excerpt.at("tail").get<std::string>().ends_with("clang++ tests.cpp -o tests\nPASS 1006 checks\n") &&
                excerpt.at("omitted_bytes").get<std::size_t>()+excerpt.at("first_line").get<std::string>().size()==excerpt.at("offset") &&
                excerpt.at("tail").get<std::string>().size()==768 && excerpt.at("excerpt")==true,
                "successful build lost the opening command or hid the output gap");
        for(const auto& key:{"truncated","exit_code","output_artifact"}){
            auto changed=build_lines;
            if(std::string_view(key)=="truncated")changed[key]=true;
            else if(std::string_view(key)=="exit_code")changed[key]=1;
            else changed[key]["operation_id"]="other";
            require(!Json::parse(runner.observation(store,"first",changed.dump())).at("stdout").contains("first_line"),
                    "unverified capture expanded");
        }
        auto errors=checked_command(exe,"compiler-output",false);
        const auto projected=Json::parse(runner.observation(store,"first",errors.dump()));
        require(projected.at("reported_error_locations")==Json::array({"src/main.cpp:20:31","src/foo.cpp:8"}) &&
                projected.dump().find("PRIVATE")==std::string::npos,"lost or unsafe compiler locations");
        errors["truncated"]=true;
        require(!Json::parse(runner.observation(store,"first",errors.dump())).contains("reported_error_locations"),
                "incomplete diagnostics summarized");
        const auto suite=checked_command(exe,"suite-output",false);
        const auto summary=Json::parse(runner.observation(store,"first",suite.dump()));
        const auto tail=summary.at("stdout").at("tail").get<std::string>();
        require(summary.at("reported_tests").at("failed")==24 && tail.size()<=2048 &&
                tail.find("1 - failure_case_1_with_long_name")!=tail.npos && tail.find("24 - failure_case_24_")!=tail.npos,
                "CTest failure list cut off despite fitting one page");
        const auto large_suite=checked_command(exe,"large-suite-output",false);
        const auto saved=Json::parse(runner.observation(store,"first",large_suite.dump()));
        require(large_suite.at("truncated")==true && saved.at("truncated")==true &&
                saved.at("exit_code")==8 && saved.at("reported_tests")==summary.at("reported_tests") &&
                saved.at("stdout").at("tail")==tail,"saved suite did not reach model observation");
        Json request{{"operation_id","verbose"},{"channel","stdout"},{"offset",0}};
        const auto first=Json::parse(runner.output(store,"first",request.dump()));
        require(first.at("next_offset")==2047 && first.at("encoding")=="utf-8","page split a multibyte character");
        request["offset"]=first["next_offset"];
        const auto next=Json::parse(runner.output(store,"first",request.dump()));
        require(next.at("data").get<std::string>().starts_with("€"),"multibyte character lost");
        request.erase("offset");
        require(Json::parse(runner.output(store,"first",request.dump()))["data"].get<std::string>().ends_with("last stdout line"),"tail lost");
        int fd=listener(0);
        sockaddr_in a{};socklen_t len=sizeof(a);
        require(getsockname(fd,reinterpret_cast<sockaddr*>(&a),&len)==0,"port");
        int port=ntohs(a.sin_port);
        auto server=[&](std::string run,std::string action){
            Json args{{"action",action},{"port",port}};
            if(action=="start"){args["path"]="";args["executable"]=exe;args["arguments"]=Json::array({"serve",std::to_string(port)});}
            return runner.server(store,run,action,args.dump(),expiry,{});
        };
        require(Json::parse(server("first","start"))["error"]["code"]=="port_in_use","took over occupied port");
        close(fd);
        auto started=review("start",[&]{return server("first","start");});
        require(started["state"]=="ready" && started["http_status"]==200,"server not ready");
        store.complete_run("first",R"({"content":"ready"})").get();
        begin("second","other");
        auto legacy=saved;
        legacy.erase("reported_tests");
        auto historical=[&](const std::string& current,Json prior,std::string call_id="call",std::string prompt="What failed?"){
            ModelRequest request;
            request.messages={{MessageRole::assistant,"",{{"call","run_command","{}"}}},
                              {MessageRole::tool,prior.dump(),{},call_id},{MessageRole::user,prompt}};
            runner.restore_test_counts(store,current,request);
            return Json::parse(request.messages[1].content);
        };
        require(historical("second",legacy)==legacy,"saved counts crossed sessions");
        const auto diagnose=[&](std::string run,Json prior,int index,std::string call="verified"){
            ModelRequest diagnosis;
            const auto name="failure_case_"+std::to_string(index)+"_with_long_name";
            diagnosis.messages={{MessageRole::assistant,"",{{"verified","run_command","{}"}}},
                                {MessageRole::tool,prior.dump(),{},call},{MessageRole::user,"Diagnose "+name}};
            runner.restore_test_counts(store,run,diagnosis,name);
            return diagnosis.prior_test_diagnostic;
        };
        require(diagnose("second",saved,1).empty(),"diagnostic crossed sessions");
        bool private_log=false;
        try{(void)runner.output(store,"second",request.dump());}
        catch(const ToolAccessDenied&){private_log=true;}
        require(private_log,"another run retrieved private output");
        require(server_failure("stop",Json::parse(server("second","stop")))=="no_server_in_session","wrong session stopped server");
        require(server_failure("start",started).empty(),"healthy server marked failed");
        require(server_failure("check",Json{{"passed",false}})=="browser_check_failed","failed browser check marked successful");
        require(server_failure("check",Json{{"passed",true}}).empty(),"successful browser check marked failed");
        require(server_failure("status",Json{{"state","stopped"}})=="server_exited","unexpected exit marked successful");
        require(server_failure("stop",Json{{"state","stopped"}}).empty(),"intentional stop marked failed");
        store.complete_run("second",R"({"content":"isolated"})").get();
        begin("third","owner");
        for(auto prior:{summary,saved}){
            const auto detail=Json::parse(diagnose("third",prior,1));
            require(detail.at("missing_module")=="sample.plugin"&&detail.at("test").at("id")==1&&
                    detail.dump().find("PRIVATE")==std::string::npos,"failed import evidence missing or unsafe");
            const auto assertion=Json::parse(diagnose("third",prior,2));
            require(assertion.at("error")=="AssertionError"&&assertion.dump().find("PRIVATE")==std::string::npos,
                    "included arbitrary test message");
            require(diagnose("third",prior,3).empty()&&diagnose("third",prior,4).empty()&&
                    diagnose("third",prior,6).empty()&&diagnose("third",prior,7).empty()&&
                    diagnose("third",prior,25).empty()&&diagnose("third",prior,1,"other").empty(),
                    "unbound diagnostic or unsafe module");
            prior["stdout"]["tail"]="changed";
            require(diagnose("third",prior,1).empty(),"crossed historical capture");
        }
        require(historical("third",legacy)==saved,"prior suite totals lost");
        for(const auto& prior:{saved,legacy}){
            const auto named=historical("third",prior,"call","Which tests failed?");
            require(named.at("failed_tests").size()==24 && named.at("failed_tests")[0]["name"]=="failure_case_1_with_long_name" &&
                    named.at("stdout")==saved.at("stdout"),"historical failure list lost or expanded raw output");
        }
        require(historical("third",legacy,"another")==legacy,"unbound prior receipt");
        auto altered=legacy;
        altered["stdout"]["tail"]="foreign";
        require(historical("third",altered)==altered,"mismatched prior stdout");
        altered=legacy;altered["exit_code"]=0;
        require(historical("third",altered)==altered,"mismatched prior exit");
        require(Json::parse(server("third","status"))["state"]=="ready","lost server across turns");
        const auto path=Json{{"action","status"},{"port",port},{"path","/index.html"}};
        require(Json::parse(runner.server(store,"third","check",path.dump(),expiry,{}))["url"]==
            "http://127.0.0.1:"+std::to_string(port)+"/index.html","page URL missing");
        auto missing=path;
        missing["path"]="/missing";
        const auto absent=Json::parse(runner.server(store,"third","missing",missing.dump(),expiry,{}));
        require(server_failure("status",absent)=="server_http_error" && absent["http_status"]==404 && !absent.contains("url"),"failed HTTP check returned a link");
        auto bad=path;
        for(auto invalid:{"/../outside","/a/./b","/app?query","/app#hash","/app%20name","/a/.."}){
            bad["path"]=invalid;
            require(Json::parse(runner.server(store,"third","bad",bad.dump(),expiry,{})).contains("error"),"unsafe path accepted");
        }
        (void)runner.server(store,"third","restore",path.dump(),expiry,{});
        bad["path"]="//remote.example";
        require(Json::parse(runner.server(store,"third","bad",bad.dump(),expiry,{})).contains("error"),"external URL accepted");
        require(review("restart",[&]{return server("third","restart");})["state"]=="ready","restart failed");
        const auto stopped=server("third","stop");
        require(Json::parse(stopped)["process_tree_retired"]==true,"stop failed");
        require(Json::parse(runner.observation(store,"third",stopped)).contains("stdout"),"same-turn server output lost");
        store.complete_run("third",R"({"content":"done"})").get();
        begin("fourth","owner");
        Json launch{{"action","start"},{"port",port},{"executable",exe},{"arguments",Json::array({"serve",std::to_string(port)})}};
        require(review("new-server",[&]{return runner.server(store,"fourth","new-server",launch.dump(),expiry,{});})["state"]=="ready","second server failed");
        store.complete_run("fourth",R"({"content":"ready"})").get();
        begin("fifth","owner");
        Json stop{{"action","stop"},{"port",port}};
        auto receipt=runner.server(store,"fifth","stop-next",stop.dump(),expiry,{});
        auto observed=Json::parse(runner.observation(store,"fifth",receipt));
        require(observed.at("state")=="stopped" && !observed.contains("stdout") && !observed.contains("stderr"),"previous output crossed turn");
        bool foreign=false;
        try{(void)runner.observation(store,"second",receipt);}catch(const ToolAccessDenied&){foreign=true;}
        require(foreign,"unrelated session obtained stop result");
        store.complete_run("fifth",R"({"content":"done"})").get();
        close(listener(port));
        begin("sixth","owner");
        for(const std::string op:{"cancel-pending","cancel-tree","cancel-paused"}){
            const bool dispatch=op!="cancel-pending",paused=op=="cancel-paused";
            const std::string run=paused?"paused-run":"sixth";
            if(paused)begin(run,"owner");
            std::stop_source stop;
            auto work=std::async(std::launch::async,[&]{
                return runner.command(store,run,op,exe,{paused?"paused-tree":"wait-tree"},expiry,stop.get_token());
            });
            bool proposed=false,started=false;
            const auto until=std::chrono::steady_clock::now()+4s;
            while(std::chrono::steady_clock::now()<until && work.wait_for(10ms)!=std::future_status::ready){
                try{
                    if(!proposed){
                        if(store.operation(op).get().state!=OperationState::awaiting_approval)break;
                        proposed=true;
                        if(!dispatch)break;
                        store.decide_operation(op,OperationDecision::allow,"local-owner").get();
                    }
                    for(const auto& event:store.events(run).get()){
                        if(event.kind=="process.output" && Json::parse(event.json).at("operation_id")==op)started=true;
                    }
                    if(started)break;
                }catch(const NotFound&){}
            }
            const auto request=std::chrono::steady_clock::now();
            stop.request_stop();
            bool cancelled=false;
            try{(void)work.get();}
            catch(const PermissionCancelled&){cancelled=!dispatch;}
            catch(const ProcessEffectUncertain&){cancelled=dispatch;}
            require(proposed && started==dispatch && cancelled,"cancel did not reach the expected operation phase");
            require(std::chrono::steady_clock::now()-request<5s,"local cancellation took too long");
            const auto record=store.operation(op).get();
            if(!dispatch){
                require(record.state==OperationState::cancelled,"cancel left an open permission request");
                continue;
            }
            const auto result=Json::parse(record.result_json);
            require(record.state==OperationState::uncertain && result.at("termination")=="cancelled" &&
                result.at("process_tree_retired")==true,"interrupted process effects must remain unconfirmed");
            std::istringstream report_ids(result.at("stdout").at("data").get<std::string>());
            pid_t child=0,group=0,stubborn=0;
            require(bool(report_ids>>child>>group>>stubborn)&&stubborn>1&&child>1&&group>1,"cancel fixture identities missing");
            const int root_pid=result.at("pid");
            for(const auto pid:{root_pid,child,stubborn,group,-group})require(::kill(pid,0)<0 && errno==ESRCH,"cancel left a live process");
            store.transition(run,RunState::running,RunState::cancelled).get();
            // Reconcile only our fixture, after verifying every process above.
            store.reconcile_interrupted_process(op,"local-owner",
                "Verified the fixture group retired after cancellation.").get();
        }
        for(bool stop_early:{true,false}){
            const std::string op=stop_early?"stop-quiet":"timeout-quiet";
            begin(op,"owner");
            std::stop_source stop;
            const auto until=std::chrono::duration_cast<std::chrono::milliseconds>(
                (std::chrono::system_clock::now()+(stop_early?12s:2s)).time_since_epoch()).count();
            auto work=std::async(std::launch::async,[&]{
                return review(op,[&]{return runner.command(store,op,op,exe,{"quiet-worker"},until,stop.get_token());});
            });
            if(stop_early){
                pid_t worker=0,group=0;
                while(work.wait_for(15ms)!=std::future_status::ready){
                    if(!group){
                        for(const auto& e:store.events(op).get())if(e.kind=="process.output"){
                            std::istringstream ids(store.read_process_output(op,"stdout",0,128).get().bytes);
                            if(!(ids>>worker>>group))group=0;
                        }
                    }
                    if(group>1&&::getpgid(group)!=group)break;
                }
                stop.request_stop();
            }
            const auto start=std::chrono::steady_clock::now();
            bool interrupted=false;
            try{work.get();}
            catch(const ProcessTimeoutUncertain&){interrupted=!stop_early;}
            catch(const ProcessEffectUncertain&){interrupted=stop_early;}
            require(interrupted&&std::chrono::steady_clock::now()-start<5s,"quiet worker escaped command deadline or Stop");
            const auto record=store.operation(op).get();
            const auto result=Json::parse(record.result_json);
            require(record.state==OperationState::uncertain && result.value("termination","")==(stop_early?"cancelled":"timed_out") &&
                result.at("process_tree_retired")==true&&result.at("output_artifact").at("state")=="complete",
                "quiet worker retirement was not verified");
            pid_t worker=0,group=0;
            std::istringstream ids(result.at("stdout").at("data").get<std::string>());
            require(bool(ids>>worker>>group)&&worker>1&&group>1,"quiet worker identities missing");
            for(const auto pid:{worker,group,-group})require(::kill(pid,0)<0&&errno==ESRCH,"quiet worker survived");
            store.transition(op,RunState::running,RunState::cancelled).get();
            store.reconcile_interrupted_process(op,"local-owner","Verified the quiet worker and guard are gone.").get();
        }
        std::cout<<"Quiet worker Stop and timeout after driver exit passed"<<std::endl;
        begin("timeout-run","owner");
        const auto timeout_expiry=std::chrono::duration_cast<std::chrono::milliseconds>(
            (std::chrono::system_clock::now()+2s).time_since_epoch()).count();
        bool timed_out=false;
        try{review("timeout-tree",[&]{
            return runner.command(store,"timeout-run","timeout-tree",exe,{"paused-tree"},timeout_expiry,{});
        });}catch(const ProcessTimeoutUncertain&){timed_out=true;}
        require(timed_out,"timeout did not preserve its specific uncertain outcome");
        const auto interrupted=store.operation("timeout-tree").get();
        const auto receipt_timeout=Json::parse(interrupted.result_json);
        require(interrupted.state==OperationState::uncertain && receipt_timeout.at("termination")=="timed_out" &&
            receipt_timeout.at("process_tree_retired")==true && receipt_timeout.at("output_artifact").at("state")=="complete",
            "timeout lost output or quarantine");
        pid_t child=0,group=0,stubborn=0;
        std::istringstream identities(receipt_timeout.at("stdout").at("data").get<std::string>());
        require(bool(identities>>child>>group>>stubborn)&&stubborn>1&&child>1&&group>1,"timeout fixture identities missing");
        for(const auto pid:{receipt_timeout.at("pid").get<int>(),child,stubborn,group,-group})
            require(::kill(pid,0)<0 && errno==ESRCH,"timeout left a live process");
        std::cout<<"Paused build driver forwarded Stop and timeout to separate workers"<<std::endl;
        store.transition("timeout-run",RunState::running,RunState::failed,
            R"({"reason":"process_timeout_uncertain"})").get();
        begin("after-timeout","owner");
        auto next_spec=interrupted.spec;
        next_spec.run_id="after-timeout";
        bool quarantined=false;
        try{store.request_operation("blocked-retry",next_spec,expiry).get();}
        catch(const WorkspaceEffectUncertain&){quarantined=true;}
        const auto timeout_retry=store.operation("blocked-retry").get();
        require(quarantined && timeout_retry.state==OperationState::cancelled &&
                timeout_retry.decision_actor.empty(),"Quarantined command reached approval");
        store.transition("after-timeout",RunState::running,RunState::cancelled).get();
        const auto settled=store.reconcile_interrupted_process("timeout-tree","local-owner",
            "Inspected the wait-only fixture output and verified process retirement.").get();
        require(settled.state==OperationState::failed && Json::parse(settled.result_json).at("termination")=="timed_out",
            "reconciliation erased the timeout or implied success");
        // Exercise actual Ninja process groups when both tools are supplied.
        if(const auto cmake=std::getenv("XMIND_TEST_CMAKE")){
            const auto ninja=std::getenv("XMIND_TEST_NINJA");
            require(ninja && std::filesystem::equivalent(exe,root+"/xmind_posix_commands_contract"),
                    "real Ninja fixture requires the native build directory and Ninja");
            // A sibling of the command must survive both cleanup paths.
            const pid_t sibling=fork();
            require(sibling>=0,"cannot start unrelated process");
            if(sibling==0){
                alarm(20);
                for(;;)pause();
            }
            struct SiblingGuard{
                pid_t pid;
                ~SiblingGuard(){
                    if(pid<=0)return;
                    kill(pid,SIGKILL);
                    while(waitpid(pid,nullptr,0)<0&&errno==EINTR){}
                }
            } sibling_guard{sibling};
            for(bool stop:{true,false}){
                const std::string op=stop?"ninja-stop":"ninja-timeout";
                const auto stem=op+"-"+std::to_string(getpid());
                Cleanup rules{root+"/"+stem+".ninja"},report{root+"/"+stem+".pid"};
                std::ofstream(rules.db)<<"rule waitworker\n  command = exec ./xmind_posix_commands_contract ninja-worker "
                    <<stem<<".pid\nbuild "<<stem<<".out: waitworker\n";
                begin(op,"owner");
                const auto deadline=std::chrono::duration_cast<std::chrono::milliseconds>(
                    (std::chrono::system_clock::now()+(stop?6s:3s)).time_since_epoch()).count();
                std::stop_source source;
                auto run=std::async(std::launch::async,[&]{
                    return runner.command(store,op,op,cmake,{"-E","env",ninja,"-f",stem+".ninja"},deadline,source.get_token());
                });
                pid_t worker=0,worker_group=0,driver=0;
                bool approved=false;
                while(run.wait_for(10ms)!=std::future_status::ready){
                    if(!approved){
                        try{
                            const auto item=store.operation(op).get();
                            if(item.state!=OperationState::awaiting_approval)continue;
                            require(Json::parse(item.spec.arguments_json).at("executable")==std::filesystem::canonical(cmake).string(),"wrong build tool");
                            store.decide_operation(op,OperationDecision::allow,"local-owner").get();
                            approved=true;
                        }catch(const NotFound&){}
                    }
                    pid_t observed=0;
                    if(!worker && (std::ifstream(report.db)>>observed>>worker_group>>driver)){
                        worker=observed;
                        require(worker>1&&driver>1&&worker_group==worker&&getpgid(driver)!=worker_group,"expected a distinct Ninja worker group");
                        if(stop)source.request_stop();
                    }
                }
                try{(void)run.get();throw std::runtime_error("interrupted build returned success");}
                catch(const ProcessEffectUncertain&){}
                const auto record=store.operation(op).get();
                const auto receipt=Json::parse(record.result_json);
                require(approved&&worker>1&&driver>1&&record.state==OperationState::uncertain&&
                        receipt.at("termination")== (stop?"cancelled":"timed_out"),"missing build interruption");
                for(auto id:{worker,-worker_group,driver,receipt.at("pid").get<int>()}){
                    for(int n=0;n<50&&kill(id,0)==0;++n)poll(nullptr,0,10);
                    require(kill(id,0)<0&&errno==ESRCH,"build process survived interruption");
                }
                store.transition(op,RunState::running,stop?RunState::cancelled:RunState::failed,
                    stop?"{}":R"({"reason":"process_timeout_uncertain"})").get();
                store.reconcile_interrupted_process(op,"local-owner","Verified the test build and its worker group exited.").get();
                if(waitpid(sibling,nullptr,WNOHANG)!=0){
                    sibling_guard.pid=-1;
                    throw std::runtime_error("unrelated process did not survive");
                }
                std::cout<<op<<" retired CMake, Ninja and worker "<<worker<<" and preserved sibling "<<sibling<<std::endl;
            }
        }
        // Seal the artifact while the approved child is still producing
        // output. The next append must fail without disclosing its contents.
        begin("capture-run","owner");
        auto capture=std::async(std::launch::async,[&]{
            return runner.command(store,"capture-run","capture-loss",exe,{"capture-loss"},expiry,{});
        });
        bool allowed=false;
        pid_t writer=0,leader=0;
        while(capture.wait_for(10ms)!=std::future_status::ready){
            try{
                if(!allowed){
                    if(store.operation("capture-loss").get().state!=OperationState::awaiting_approval)continue;
                    store.decide_operation("capture-loss",OperationDecision::allow,"local-owner").get();
                    allowed=true;
                }
                const auto bytes=store.read_process_output("capture-loss","stdout",0,128).get().bytes;
                if(!bytes.ends_with('\n'))continue;
                std::istringstream ids(bytes);
                require(bool(ids>>writer>>leader)&&writer>1&&leader>1,"missing output fixture identities");
                store.finish_process_output("capture-loss","capture-run",false).get();
                break;
            }catch(const NotFound&){}
        }
        bool lost=false;
        try{(void)capture.get();}catch(const ProcessEffectUncertain&){lost=true;}
        const auto record=store.operation("capture-loss").get();
        require(lost&&writer>1&&leader>1&&record.state==OperationState::uncertain,"capture loss was not quarantined");
        for(auto pid:{writer,leader,-leader})
            require(::kill(pid,0)<0&&errno==ESRCH,"capture loss left a live process");
        const auto diagnostic=Json::parse(record.result_json);
        require(diagnostic==Json{{"reason","process_effect_uncertain"},{"operation_id","capture-loss"},
            {"profile_id","workspace-command"},{"failure_stage","output_capture"}},
            "capture loss missing bounded stage or leaked untrusted output");
        store.transition("capture-run",RunState::running,RunState::failed,
            R"({"reason":"process_effect_uncertain"})").get();
        bool incomplete_refused=false;
        try{store.reconcile_interrupted_process("capture-loss","local-owner",
            "The output artifact was deliberately sealed early.").get();}
        catch(const Conflict&){incomplete_refused=true;}
        require(incomplete_refused && store.operation("capture-loss").get().state==OperationState::uncertain,
            "incomplete capture was released by a reconciliation note");
        begin("after-capture-loss","owner");
        auto blocked=record.spec;
        blocked.run_id="after-capture-loss";
        bool capture_refused=false;
        try{store.request_operation("capture-retry",blocked,expiry).get();}
        catch(const WorkspaceEffectUncertain&){capture_refused=true;}
        const auto capture_retry=store.operation("capture-retry").get();
        require(capture_refused && capture_retry.state==OperationState::cancelled &&
                capture_retry.decision_actor.empty(),"Quarantined command reached approval");
        store.transition("after-capture-loss",RunState::running,RunState::cancelled).get();
        std::cout<<"Command decisions, paged diagnostics, run isolation, occupied port, HTTP readiness, session ownership, restart and cleanup passed\n";
    }catch(const std::exception& e){std::cerr<<e.what()<<'\n';return 1;}
}
