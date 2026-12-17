#pragma once
#include <algorithm>
#include <string_view>

namespace agentflow {
inline bool existing_test_repair(std::string_view task){
    return (task.find("failing test")!=task.npos||task.find("failing regression test")!=task.npos)&&
        (task.find("existing")!=task.npos||task.find("already")!=task.npos)&&
        (task.find("fix ")!=task.npos||task.find("repair ")!=task.npos);
}

// Use the same request boundary for early source inspection and for the
// provider's test-only draft. An existing failure is not a request to add tests.
inline bool requests_test_first(std::string_view task){
    const auto wanted=task.find("failing regression test");
    const auto fix=std::min(task.find(" fix "),task.find(" repair "));
    if(wanted==task.npos||fix==task.npos||fix<wanted)return false;
    const auto before=std::string_view(task).substr(0,wanted);
    if(!before.ends_with("add a ")&&!before.ends_with("write a ")&&!before.ends_with("create a ")&&
       !(before.ends_with("with a ")&&before.find("reproduce ")!=before.npos))return false;
    for(auto term:{"do not add","don't add","do not write","don't write","without adding","without writing",
                   "do not create","do not reproduce","read only","read-only","no edits","no changes","plan first","before adding"})
        if(task.find(term)!=task.npos)return false;
    return true;
}
}
