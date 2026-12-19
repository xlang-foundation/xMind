#pragma once
#include <string_view>
#include "nlohmann/json.hpp"

namespace agentflow {
// Given the object of "fix only", recognize a code identifier before
// "in <path>". Return the untouched path clause for the caller to validate.
// Bare prose such as "whitespace in ..." is not a symbol declaration.
inline std::string_view scoped_symbol_file(std::string_view object){
    const auto split=object.find(" in ");
    if(!split || split>256)return {};
    auto name=object.substr(0,split);
    bool explicit_name=false;
    for(std::string_view kind:{"function ","method ","class ","struct "}){
        if(name.starts_with(kind)){name.remove_prefix(kind.size());explicit_name=true;break;}
    }
    if(name.size()>1 && name.front()=='`' && name.back()=='`'){
        name.remove_prefix(1);
        name.remove_suffix(1);
        explicit_name=true;
    }
    if(name.ends_with("()")){name.remove_suffix(2);explicit_name=true;}
    if(name.empty() || (name.front()>='0'&&name.front()<='9') ||
       name.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_")!=name.npos ||
       (!explicit_name && name.find('_')==name.npos))return {};
    return object.substr(split+4);
}

// Classify literal invocations only. A test-like name does not establish coverage.
inline bool shell_test_script(const nlohmann::json& args){
    if(!args.contains("executable") || !args.contains("arguments"))return false;
    const auto& exe=args["executable"];
    if(exe!="bash" && exe!="sh" && exe!="/bin/bash" && exe!="/bin/sh")return false;
    const auto& argv=args["arguments"];
    if(!argv.is_array() || argv.size()!=1 || !argv.front().is_string())return false;
    std::string_view path=argv.front().get_ref<const std::string&>();
    if(path.starts_with('-') || !path.ends_with(".sh"))return false;
    const auto name=path.substr(path.rfind('/')+1);
    return name=="test.sh" || name=="tests.sh" || name.starts_with("test_") ||
        name.starts_with("test-") || name.ends_with("_test.sh") || name.ends_with(".test.sh");
}

// Use the same opening instruction for provider formatting and execution
// evidence. Return a view so paths and arguments retain their original case.
inline std::string_view command_instruction(std::string_view task) {
    constexpr std::string_view space=" \t\r\n";
    constexpr std::string_view prefix="previous conversation is background only. current request:\n";
    auto equals=[](std::string_view word,std::string_view lower){
        if(word.size()!=lower.size())return false;
        for(std::size_t i=0;i<word.size();++i){
            auto ch=word[i];
            if(ch>='A'&&ch<='Z')ch+='a'-'A';
            if(ch!=lower[i])return false;
        }
        return true;
    };
    if(equals(task.substr(0,prefix.size()),prefix))task.remove_prefix(prefix.size());
    for(;;){
        const auto first=task.find_first_not_of(space);
        if(first==task.npos)return {};
        task.remove_prefix(first);
        const auto split=task.find_first_of(space);
        if(split==task.npos)return task;
        auto word=task.substr(0,split);
        if(word.ends_with(','))word.remove_suffix(1);
        if(!equals(word,"now")&&!equals(word,"then")&&!equals(word,"next")&&!equals(word,"please"))return task;
        task.remove_prefix(split);
    }
}

// A single literal "run ./program" ending a sentence specifies empty
// argv after the executable. Do not infer this for shell syntax,
// multiple invocations or prose describing additional arguments.
inline std::string_view literal_no_argument_program(std::string_view task,std::string_view original){
    if(task.size()!=original.size())return {};
    constexpr std::string_view prefix="run ./";
    const auto start=task.find(prefix);
    if(start==task.npos || (start && task[start-1]!=' ') ||
       task.find(prefix,start+prefix.size())!=task.npos)return {};
    const auto begin=start+4;
    auto name=original.substr(begin);
    name=name.substr(0,name.find_first_of(" \t\r\n"));
    auto suffix=task.substr(begin+name.size());
    if(name.ends_with('.'))name.remove_suffix(1);
    else if(suffix.find_first_not_of(" \t\r\n")!=suffix.npos)return {};
    if(name.size()<=2||name.size()>1024||name.ends_with('.')||
       name.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_./-")!=name.npos)return {};
    name.remove_prefix(2);
    if(name.starts_with('/')||name.starts_with('-')||name.starts_with("./")||
       name.find("../")!=name.npos||name.find("/./")!=name.npos||name.find("//")!=name.npos)return {};
    return name;
}
}
