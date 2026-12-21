#pragma once
#include "nlohmann/json.hpp"
#include <stdexcept>
#include <string>
#include <sys/stat.h>
#include <unistd.h>

namespace agentflow {
// Use the same search order for discovery and dispatch. Never consult the
// current directory, shell aliases or the parent process's environment.
inline std::string find_installed_program(const std::string& name){
    if(name.empty() || name=="." || name==".." || name.find('/')!=name.npos ||
       name.find('\0')!=name.npos)return {};
    for(const char* root:{"/opt/homebrew/bin/","/usr/local/bin/","/usr/bin/","/bin/"}){
        auto candidate=root+name;
        if(::access(candidate.c_str(),X_OK)!=0)continue;
        struct stat info{};
        // Never fall through a shadowing directory to a different binary.
        if(::stat(candidate.c_str(),&info)!=0 || !S_ISREG(info.st_mode))return {};
        return candidate;
    }
    return {};
}

inline bool valid_program_query(const std::string& name){
    constexpr auto allowed="abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    return !name.empty() && name.size()<=128 && name.find_first_of(allowed)==0 &&
        name.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.+_-@")==name.npos;
}

inline nlohmann::json lookup_program(const nlohmann::json& args){
    if(!args.is_object() || args.size()!=1 || !args.contains("executable") ||
       !args.at("executable").is_string())throw std::invalid_argument("Expected one program name");
    const auto& name=args.at("executable").get_ref<const std::string&>();
    if(!valid_program_query(name))throw std::invalid_argument("Invalid program name");
    // Report availability only. The command runner resolves and binds the
    // executable again under its own approval and identity checks.
    return {{"executable",name},{"found",!find_installed_program(name).empty()},
            {"scope","local_command_search"},{"executed",false}};
}
}
