#pragma once
#include <optional>
#include <string>
#include <string_view>

namespace agentflow {
// Anchor both the directory and quoted literal to the current user instruction.
// Free-form searches remain model selected. Never infer a query from file data.
inline bool source_read_vetoed(std::string_view lower);
struct RequestedSearch { std::string path, query; };
inline std::optional<RequestedSearch> requested_search(std::string_view prompt) {
    if (!prompt.starts_with("Search ") && !prompt.starts_with("search ")) return {};
    prompt.remove_prefix(7);
    const auto split = prompt.find(" for ");
    if (!split || split == prompt.npos || split > 4096) return {};
    const auto path = prompt.substr(0, split);
    if (path != "." && (path.starts_with('/') || path.starts_with('.') ||
        path.find("/.") != path.npos || path.find("//") != path.npos ||
        path.find_first_of(" :?#*|<>\\\"'\x60") != path.npos)) return {};
    for (unsigned char c : path) if (c < 32 || c == 127) return {};
    prompt.remove_prefix(split + 5);
    for (const auto prefix : {"the ", "literal ", "text "})
        if (prompt.starts_with(prefix)) prompt.remove_prefix(std::string_view(prefix).size());
    if (prompt.empty() || (prompt.front()!='\x60' && prompt.front()!='"' && prompt.front()!='\'')) return {};
    const auto end = prompt.find(prompt.front(), 1);
    if (end == prompt.npos || end <= 1 || end > 257 || prompt[end-1]=='\\') return {};
    const auto query = prompt.substr(1, end-1);
    for (unsigned char c : query) if (c < 32 || c == 127) return {};
    if (end+1 < prompt.size() && std::string_view(" .,;?!\n").find(prompt[end+1]) == prompt.npos) return {};
    // Only the instruction after the closing quote can veto the search.
    std::string tail(prompt.substr(end+1));
    for(auto& c:tail)if(c>='A'&&c<='Z')c+='a'-'A';
    if(source_read_vetoed(tail))return {};
    return RequestedSearch{std::string(path),std::string(query)};
}

inline bool source_read_vetoed(std::string_view lower){
    std::string normalized;
    if(lower.find("\xe2\x80\x99")!=lower.npos){
        normalized.reserve(lower.size());
        while(!lower.empty()){
            if(lower.starts_with("\xe2\x80\x99")){
                normalized+='\'';
                lower.remove_prefix(3);
            }else{
                normalized+=lower.front();
                lower.remove_prefix(1);
            }
        }
        lower=normalized;
    }
    for(auto term:{"do not search","don't search","never search","without searching",
                   "do not read","don't read","without reading","no tools","without tools",
                   "do not use tools","don't use tools","do not use any tools","don't use any tools",
                   "without using tools","without using any tools","without any tools","from memory","without opening",
                   "do not open","don't open","do not inspect","don't inspect","without inspecting",
                   "do not access","don't access","never read","never open","never inspect"})
        if(lower.find(term)!=lower.npos)return true;
    return false;
}

// An explicitly named build can seed a root lookup. The name is not a
// filename or an authorization to change anything.
inline std::optional<std::string> requested_build_stem(std::string_view prompt){
    std::string lower(prompt);
    for(auto& c:lower)if(c>='A'&&c<='Z')c+=('a'-'A');
    std::string_view task=lower;
    if(task.starts_with("please "))task.remove_prefix(7);
    if(task.starts_with("fix "))task.remove_prefix(4);
    else if(task.starts_with("repair "))task.remove_prefix(7);
    else return {};
    if(task.starts_with("the "))task.remove_prefix(4);
    const auto end=task.find(' ');
    if(end<2||end>128||task.substr(0,end).find_first_not_of("abcdefghijklmnopqrstuvwxyz0123456789_-")!=task.npos)return {};
    const auto tail=task.substr(end+1);
    const auto starts=[&](std::string_view phrase){
        return tail.starts_with(phrase)&&(tail.size()==phrase.size()||
            std::string_view(" .,;!").find(tail[phrase.size()])!=tail.npos);
    };
    if(!(starts("build")||starts("test build")||starts("linker error")||starts("linker errors"))||
       source_read_vetoed(lower))return {};
    bool testing=false;
    constexpr std::string_view separators=" .,;!";
    for(auto rest=tail;!rest.empty();){
        const auto split=rest.find_first_of(separators);
        const auto word=rest.substr(0,split);
        if(word=="test"||word=="tests"||word=="testing")testing=true;
        if(word=="not"||word=="unless"||word=="first"||word=="restrict"||word=="excluding"||
           word=="instead"||word=="ignore"||word=="exclude"||word=="wait")return {};
        if(split==rest.npos)break;
        if(rest[split]=='.'&&split+1<rest.size()&&rest[split+1]!=' ')return {};
        rest.remove_prefix(split+1);
    }
    if(!testing)return {};
    for(auto veto:{"only","except","before","avoid","skip ","ask ","plan ","without ","do not ","don't ",
                   "don’t ","never ","no "," in ","directory","folder","/","\\","?","\n"})
        if(tail.find(veto)!=tail.npos)return {};
    return std::string(prompt.substr(prompt.size()-task.size(),end));
}

// A named project is a directory hint, never an edit target. Limit the
// initial lookup to a single visible workspace child in a repair request.
inline std::optional<std::string> requested_project_listing(std::string_view prompt){
    std::string lower(prompt);
    for(auto& c:lower)if(c>='A'&&c<='Z')c+=('a'-'A');
    if(!lower.starts_with("in ")||source_read_vetoed(lower)||lower.find("test")==lower.npos||
       (lower.find(" fix ")==lower.npos&&lower.find(" repair ")==lower.npos))return {};
    for(auto term:{"do not list","don't list","never list","without listing","no listing","no file",
                   "do not browse","don't browse","no directory","plan first","ask first","before inspecting"})
        if(lower.find(term)!=lower.npos)return {};
    const auto start=lower.starts_with("in the ")?7u:3u;
    const auto end=lower.find(" project,",start);
    if(end==lower.npos||end<=start||end-start>255)return {};
    auto name=prompt.substr(start,end-start);
    if(name.starts_with('.')||name.ends_with('.')||name.find_first_of(" /\\:?#*|<>\"'`")!=name.npos)return {};
    for(unsigned char c:name)if(c<32||c==127)return {};
    return std::string(name);
}

// Consume a simple function signature as a single noun in an add request.
// Bound the grammar so an example, path or nested instruction cannot supply
// a second target. Leave complex declarations to normal tool selection.
inline std::size_t signature_length(std::string_view phrase){
    constexpr std::string_view letters="abcdefghijklmnopqrstuvwxyz_$";
    constexpr std::string_view name="abcdefghijklmnopqrstuvwxyz_$0123456789";
    const auto identifier=[&](std::string_view part){
        return !part.empty()&&letters.find(part.front())!=letters.npos&&part.find_first_not_of(name)==part.npos;
    };
    const auto open=phrase.find('(');
    if(open>96||!identifier(phrase.substr(0,open)))return 0;
    const auto close=phrase.find(')',open+1);
    if(close>256)return 0;
    auto args=phrase.substr(open+1,close-open-1);
    while(!args.empty()){
        const auto comma=args.find(", ");
        const auto arg=args.substr(0,comma);
        const auto colon=arg.find(": ");
        if(!identifier(arg.substr(0,colon))||
           (colon!=arg.npos&&!identifier(arg.substr(colon+2))))return 0;
        if(comma==args.npos)break;
        args.remove_prefix(comma+2);
        if(args.empty())return 0;
    }
    auto end=close+1;
    if(phrase.substr(end).starts_with(": ")){
        const auto space=phrase.find(' ',end+2);
        if(space==phrase.npos||!identifier(phrase.substr(end+2,space-end-2)))return 0;
        end=space;
    }
    return end<phrase.size()&&phrase[end]==' '?end:0;
}

// Recognize only an initial, explicit source read or edit. Never scan conversation
// history, tool output, arbitrary mentions, URLs or filesystem candidates.
inline std::optional<std::string> requested_source(std::string_view prompt,bool explicit_range=false) {
    using namespace std::literals;
    std::string_view required_module;
    const bool read=prompt.starts_with("Read ") || prompt.starts_with("read ");
    if(read){
        prompt.remove_prefix(5);
        std::string lower(prompt);
        for(auto& c:lower)if(c>='A'&&c<='Z')c+='a'-'A';
        if(source_read_vetoed(lower))return {};
    }else {
        // Supply current source before the first proposed replacement. This
        // only selects a read through the normal workspace tool and policy.
        if(prompt.starts_with("Please ")||prompt.starts_with("please "))prompt.remove_prefix(7);
        bool edit=false;
        for(auto verb:{"Fix "sv,"fix "sv,"Edit "sv,"edit "sv,"Update "sv,"update "sv,"Change "sv,"change "sv,
                       "Refactor "sv,"refactor "sv,"Optimize "sv,"optimize "sv,"Rewrite "sv,"rewrite "sv}){
            if(!prompt.starts_with(verb))continue;
            prompt.remove_prefix(verb.size());
            edit=true;
            break;
        }
        std::string lower(prompt);
        for(auto& c:lower)if(c>='A'&&c<='Z')c+='a'-'A';
        if(source_read_vetoed(lower))return {};
        // A path-first edit must bind an imperative directly to one file.
        // Keep the original case and pass the exact path through the same
        // extension, quoting and workspace-relative checks below.
        const bool path_first=!edit && lower.starts_with("in ");
        if(path_first){
            const auto target=prompt.substr(3);
            if(target.empty())return {};
            const char delimiter=target.front();
            const bool quoted=delimiter=='\''||delimiter=='"'||delimiter=='`';
            const auto end=quoted?target.find(delimiter,1):target.find_first_of(", ");
            if(!end || end==target.npos || end>4097)return {};
            if(!quoted && target.substr(0,end).find_first_of("\r\n;:?")!=target.npos)return {};
            const auto size=end+(quoted?1u:0u);
            auto action=std::string_view(lower).substr(3+size);
            if(action.starts_with(", "))action.remove_prefix(2);
            else if(action.starts_with(" "))action.remove_prefix(1);
            else return {};
            if(action.starts_with("please "))action.remove_prefix(7);
            bool imperative=false;
            for(auto verb:{"add "sv,"insert "sv,"fix "sv,"update "sv,"refactor "sv,"replace "sv,"print "sv,"change "sv}){
                if(action.starts_with(verb)&&action.size()>verb.size()){imperative=true;break;}
            }
            if(!imperative)return {};
            prompt=target.substr(0,size);
            edit=true;
        }
        // Distinguish "strengthen src/test.ts" from "strengthen tests in src/test.ts".
        if(!edit&&(lower.starts_with("strengthen ")||lower.starts_with("improve "))){
            const auto target=prompt.substr(lower.find(' ')+1);
            const auto first=target.substr(0,target.find_first_of(" \t\r\n"));
            if(first.find_first_of("./`'\"")!=first.npos){
                prompt=target;
                edit=true;
                lower.erase(0,lower.find(' ')+1);
            }
        }
        // A continuation may follow an interrupted write. Resolve only the
        // explicit target of the current instruction, never a prior tool path.
        if(!edit){
            for(auto prefix:{"continue the existing "sv,"resume the existing "sv,
                             "continue working on "sv,"resume work on "sv}){
                if(!lower.starts_with(prefix))continue;
                prompt.remove_prefix(prefix.size());
                edit=true;
                break;
            }
        }else if(!path_first){
            // A function target can precede the path. Require an explicit
            // function spelling or a declaration kind, never arbitrary prose.
            const auto split=lower.find(" in ");
            if(split!=lower.npos&&split>0&&split<=256){
                auto symbol=std::string_view(lower).substr(0,split);
                if(symbol.starts_with("the "))symbol.remove_prefix(4);
                bool named=false;
                for(auto kind:{"function "sv,"method "sv,"class "sv,"struct "sv}){
                    if(!symbol.starts_with(kind))continue;
                    named=true;
                    symbol.remove_prefix(kind.size());
                    break;
                }
                if(symbol.size()>1&&symbol.front()=='`'&&symbol.back()=='`'){
                    symbol.remove_prefix(1);symbol.remove_suffix(1);
                    named=named||symbol.find('.')==symbol.npos;
                }
                if(symbol.ends_with("()")){symbol.remove_suffix(2);named=true;}
                const auto identifier=[](std::string_view value){
                    return !value.empty()&&!(value.front()>='0'&&value.front()<='9')&&
                        value.find_first_not_of("abcdefghijklmnopqrstuvwxyz0123456789_")==value.npos;
                };
                while(named){
                    const auto sep=symbol.find_first_of(".:");
                    if(!identifier(symbol.substr(0,sep))){named=false;break;}
                    if(sep==symbol.npos)break;
                    symbol.remove_prefix(sep);
                    if(symbol.starts_with("::"))symbol.remove_prefix(2);
                    else if(symbol.front()=='.')symbol.remove_prefix(1);
                    else {named=false;break;}
                }
                if(named)prompt.remove_prefix(split+4);
            }
        }
        if(!edit){
            // "Add a check to src/main.cc". Stop at the first preposition.
            // Don't skip past punctuation, examples or a different target.
            std::string_view phrase(lower);
            if(phrase.starts_with("please "))phrase.remove_prefix(7);
            if(phrase.starts_with("add "))phrase.remove_prefix(4);
            else if(phrase.starts_with("insert "))phrase.remove_prefix(7);
            else if(phrase.starts_with("strengthen "))phrase.remove_prefix(11);
            else if(phrase.starts_with("improve "))phrase.remove_prefix(8);
            else if(phrase.starts_with("finish "))phrase.remove_prefix(7);
            else return {};
            unsigned words=0;
            bool signature=false;
            for(;;){
                if(!signature && words<5){
                    if(const auto length=signature_length(phrase)){
                        phrase.remove_prefix(length+1);
                        signature=true;
                        ++words;
                        continue;
                    }
                }
                const auto space=phrase.find(' ');
                if(!space || space==phrase.npos || space>48)return {};
                const auto word=phrase.substr(0,space);
                phrase.remove_prefix(space+1);
                if(word=="in" || word=="to" || word=="into"){
                    if(!words)return {};
                    // "to @scope/package in path" names a package first.
                    // Only the subsequent explicit source is a read target.
                    if(signature&&word=="to"&&phrase.starts_with("@")){
                        const auto space=phrase.find(' ');
                        if(space>214||!phrase.substr(space).starts_with(" in "))return {};
                        const auto package=phrase.substr(1,space-1);
                        const auto slash=package.find('/');
                        if(!slash||slash==package.npos||slash+1==package.size()||
                           package.find('/',slash+1)!=package.npos||
                           package.find_first_not_of("abcdefghijklmnopqrstuvwxyz0123456789_-/")!=package.npos)return {};
                        phrase.remove_prefix(space+4);
                    }else if(signature&&word=="to"){
                        // A project and module can precede an explicit path.
                        // Require the module as a complete directory of that
                        // same path. Never search other sentences for a match.
                        const auto original=prompt.substr(prompt.size()-phrase.size());
                        const auto split=original.find(" in ");
                        if(split<=97){
                            const auto pair=original.substr(0,split);
                            const auto space=pair.find(' ');
                            const auto identifier=[](std::string_view name){
                                return !name.empty()&&name.size()<=48&&
                                    name.find_first_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ")==0&&
                                    name.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-")==name.npos;
                            };
                            if(space!=pair.npos&&identifier(pair.substr(0,space))&&
                               pair.front()>='A'&&pair.front()<='Z'&&identifier(pair.substr(space+1))){
                                required_module=pair.substr(space+1);
                                phrase.remove_prefix(split+4);
                            }
                        }
                    }
                    prompt=prompt.substr(prompt.size()-phrase.size());
                    break;
                }
                if(++words>12 || word=="not" || word=="except" || word=="without" ||
                   word.find_first_not_of("abcdefghijklmnopqrstuvwxyz0123456789_-")!=word.npos)return {};
            }
        }
    }
    if (prompt.empty()) return {};
    const char quote=prompt.front();
    const bool quoted=quote=='`'||quote=='"'||quote=='\'';
    if (quoted) prompt.remove_prefix(1);
    const auto end=quoted ? prompt.find(quote) : prompt.find_first_of("\n\r,;:?");
    const auto candidate=prompt.substr(0,end);
    if (quoted && end==prompt.npos) return {};
    if (!read && quoted && end+1<prompt.size() &&
        " \r\n,;:?"sv.find(prompt[end+1])==prompt.npos &&
        !(prompt[end+1]=='.' && (end+2==prompt.size()||prompt[end+2]==' '))) return {};
    for (std::size_t i=0;i<candidate.size()&&i<4096;++i) {
        const char c=candidate[i];
        if (static_cast<unsigned char>(c)<32 || c=='\\' || c==':' || c=='#' || c=='?' ||
            c=='*' || c=='|' || c=='<' || c=='>' || c=='"' || c=='`') return {};
        if ((i==0 || candidate[i-1]=='/') && (c=='.'||c=='/'||c==' ')) return {};
        if (c!='.') continue;
        for (auto suffix : {".cpp"sv,".hpp"sv,".cc"sv,".c"sv,".h"sv,".js"sv,".mjs"sv,".cjs"sv,
                            ".ts"sv,".tsx"sv,".jsx"sv,".vue"sv,".html"sv,".css"sv,".py"sv,
                            ".sh"sv,".bash"sv,".zsh"sv,".ps1"sv,".bat"sv,".cmd"sv,
                            ".go"sv,".rs"sv,".java"sv,".cs"sv,".swift"sv,".kt"sv,".x"sv,".mk"sv,".cmake"sv,".txt"sv}) {
            if (!candidate.substr(i).starts_with(suffix)) continue;
            // CMake's project file is source. Keep arbitrary text files
            // outside automatic context selection.
            if(suffix==".txt"sv){
                const auto stem=candidate.substr(0,i);
                // Generated caches can contain private settings. Only seed an
                // explicit line range, never a whole-file read or edit target.
                const bool cache=read&&explicit_range&&(stem=="CMakeCache"sv||stem.ends_with("/CMakeCache"sv));
                if(!cache&&stem!="CMakeLists"sv&&!stem.ends_with("/CMakeLists"sv))continue;
            }
            const auto n=i+suffix.size();
            if (n>4096) return {};
            if (quoted && n!=candidate.size()) continue;
            if (!quoted && n<candidate.size() && candidate[n]!=' ' &&
                !(candidate[n]=='.' && (n+1==candidate.size()||candidate[n+1]==' '))) continue;
            const auto path=candidate.substr(0,n);
            // Bare names containing spaces need a directory prefix. Quote
            // root filenames with spaces to distinguish them from prose.
            if (!quoted && (path.find(' ')<path.find('/') || (!read && path.find(' ')!=path.npos))) return {};
            if(!required_module.empty()){
                auto rest=path;
                for(;;){
                    const auto slash=rest.find('/');
                    if(slash==rest.npos)return {};
                    if(rest.substr(0,slash)==required_module)break;
                    rest.remove_prefix(slash+1);
                }
            }
            return std::string(path);
        }
    }
    return {};
}
}
