#pragma once
#include "agentflow/model_provider.hpp"
#include "agentflow/command_prompt.hpp"
#include "nlohmann/json.hpp"
#include <algorithm>
#include <map>
#include <optional>
#include <set>
#include <stdexcept>
#include <utility>
#include <vector>

namespace agentflow {
// One run only. Match literal argv or profile, ignoring model call IDs.
// An explicit no-retry request retains confirmed exits for the entire run.
// Model recovery can reuse the last success across read-only observations.
class CommandReplay {
    using Json = nlohmann::json;
    // Infer a restriction only from a matching package path and test request
    // in this user turn. Never infer permission or a command from file data.
    std::string test_package_;
    std::string no_argument_program_;
    bool direct_invocation_=false;
    std::string exit_request_, compile_operation_;

    // Only constrain proposals. Never turn text into a dispatch, shell
    // expansion or approval. Compare original bytes, including case.
    struct Launch {std::string executable; std::vector<std::string> arguments;};
    std::vector<Launch> requested_;
    std::size_t next_=0;
    std::optional<std::size_t> corrected_launch_;
    bool report_output_=false;
    std::string stdout_report_,last_report_id_;
    std::set<std::string> report_ids_;
    static std::vector<Launch> launch_scope(std::string_view lower,std::string_view original,bool& report_output){
        if(lower.size()!=original.size()||lower.size()>4096||!lower.starts_with("run "))return {};
        lower.remove_prefix(4);
        original.remove_prefix(4);
        const bool exact=lower.starts_with("exactly ");
        if(exact){lower.remove_prefix(8);original.remove_prefix(8);}
        // Only simple workspace invocations. Leave requests involving
        // shell syntax, quoting, edits or other steps to existing policy.
        if(!lower.starts_with("./")||lower.find_first_not_of(
            "abcdefghijklmnopqrstuvwxyz0123456789_./+-= ")!=lower.npos)return {};
        while(lower.ends_with(' '))lower.remove_suffix(1);
        if(lower.ends_with('.'))lower.remove_suffix(1);
        const auto report=std::min({lower.find(". show "),lower.find(". report "),
                                    lower.find(" and show "),lower.find(" and report ")});
        if(report!=lower.npos){
            auto tail=lower.substr(report);
            const bool needs_stderr=tail.find("stderr")!=tail.npos;
            for(std::string_view restriction:{". no compilation or edits",". no edits",". no compilation",". do not rebuild"})
                if(tail.ends_with(restriction)){tail.remove_suffix(restriction.size());break;}
            tail.remove_prefix(tail.starts_with(". ")?2:5);
            while(!tail.empty()){
                const auto end=tail.find(' ');
                const auto word=tail.substr(0,end);
                constexpr std::string_view words=" show report me the its their actual of both programs and output outputs stdout stderr exit code codes status results ";
                if(word.empty()||words.find(" "+std::string(word)+" ")==words.npos)return {};
                if(!needs_stderr && (word=="output"||word=="outputs"||word=="stdout"))report_output=true;
                if(end==tail.npos)break;
                tail.remove_prefix(end+1);
            }
            lower=lower.substr(0,report);
        }
        if(lower.ends_with(" now"))lower.remove_suffix(4);
        std::vector<Launch> launches;
        while(!lower.empty()){
            const auto split=lower.find(" and ./");
            auto command=lower.substr(0,split);
            const auto space=command.find(' ');
            auto name=command.substr(0,space);
            if(!name.starts_with("./")||name.size()<3||name.ends_with('.')||name.ends_with('/')||
               name.find("..")!=name.npos||name.find("//")!=name.npos||launches.size()>=8)return {};
            Launch item{std::string(original.substr(0,name.size())),{}};
            for(std::size_t pos=name.size();pos<command.size();){
                ++pos;
                const auto end=command.find(' ',pos);
                const auto arg=command.substr(pos,end-pos);
                if(arg.empty()||arg=="-"||arg=="and"||arg=="then"||item.arguments.size()>=64)return {};
                if(!exact && !arg.starts_with('-') && !arg.starts_with("./") &&
                   (arg.find_first_of("0123456789")==arg.npos || arg.find_first_not_of("0123456789.+")!=arg.npos))return {};
                item.arguments.emplace_back(original.substr(pos,arg.size()));
                pos+=arg.size();
            }
            // Repeated invocations may be intentional. Leave retry handling
            // to the existing replay policy instead of consuming a skip.
            for(const auto& prior:launches)
                if(prior.executable==item.executable && prior.arguments==item.arguments)return {};
            launches.push_back(std::move(item));
            if(split==lower.npos)break;
            lower.remove_prefix(split+5);
            original.remove_prefix(split+5);
        }
        // Preserve the older no-argument and rebuild policy for bare runs.
        if(!exact && report==lower.npos && launches.size()==1 && launches.front().arguments.empty())return {};
        return launches;
    }

    // Format only complete, short stdout requested by the user. Never
    // substitute a preview or provider text for a missing result.
    static bool append_output(const Launch& launch,const Json& result,std::string& report){
        if(!result.contains("profile_id")||result["profile_id"]!="workspace-command"||
           !result.contains("truncated")||result["truncated"]!=false||
           !result.contains("output_artifact")||!result.contains("stdout")||!result.contains("stderr"))return false;
        const auto& artifact=result["output_artifact"];
        if(!artifact.contains("operation_id")||artifact["operation_id"]!=result["operation_id"]||
           !artifact.contains("state")||artifact["state"]!="complete")return false;
        for(const auto* name:{"stdout","stderr"}){
            const auto& channel=result[name];
            if(!channel.contains("encoding")||channel["encoding"]!="utf-8"||channel.contains("excerpt")||
               !channel.contains("data")||!channel["data"].is_string())return false;
            const auto& bytes=channel["data"].get_ref<const std::string&>();
            const auto field=std::string(name)+"_bytes";
            if(bytes.size()>768||!channel.contains("byte_count")||channel["byte_count"]!=bytes.size()||
               !channel.contains("retained_bytes")||channel["retained_bytes"]!=bytes.size()||
               !artifact.contains(field)||artifact[field]!=bytes.size())return false;
        }
        const auto& out=result["stdout"]["data"].get_ref<const std::string&>();
        if(result["stderr"]["data"]!=""||out.empty()||out.find("```")!=out.npos||
           std::ranges::any_of(out,[](unsigned char c){return (c<32&&c!='\n'&&c!='\t')||c==127;}))return false;
        if(!report.empty())report+="\n\n";
        report+="`"+launch.executable+"` · exit code 0\n\n```text\n"+out;
        if(!out.ends_with('\n'))report+='\n';
        report+="```";
        return true;
    }

    static std::string package_scope(std::string_view task){
        for(auto broad:{"all tests","all the tests","entire suite","full suite","whole suite","all packages"})
            if(task.find(broad)!=task.npos)return {};
        constexpr std::string_view boundary=" \t\r\n`'\"(,";
        constexpr std::string_view prefix="packages/";
        std::string selected;
        for(auto pos=task.find(prefix);pos!=task.npos;pos=task.find(prefix,pos+prefix.size())){
            if(pos&&boundary.find(task[pos-1])==boundary.npos)continue;
            const auto tail=task.substr(pos+prefix.size());
            auto name=tail.substr(0,tail.find_first_of("/ \t\r\n`'\"),;:"));
            if(name.ends_with('.'))name.remove_suffix(1);
            if(name.empty()||name.size()>100||name.front()=='-'||
               name.find_first_not_of("abcdefghijklmnopqrstuvwxyz0123456789_-")!=name.npos)continue;
            const auto package=std::string(prefix)+std::string(name);
            if(!selected.empty()&&selected!=package)return {};
            selected=package;
        }
        if(selected.empty())return {};
        const auto name=selected.substr(prefix.size());
        for(const auto& phrase:{"run the "+name+" tests","run "+name+" tests","run tests for "+selected}){
            const auto pos=task.find(phrase);
            if(pos==task.npos||(pos&&boundary.find(task[pos-1])==boundary.npos))continue;
            const auto end=pos+phrase.size();
            if(end==task.size()||std::string_view(".,;!? \t\r\n").find(task[end])!=task.npos)return selected;
        }
        return {};
    }

    // Check common direct test forms before the approval or process boundary.
    // Unknown wrappers and scripts still require ordinary command review.
    bool outside_package(const Json& command)const{
        auto program=std::string_view(command.at("executable").get_ref<const std::string&>());
        program.remove_prefix(program.find_last_of("/\\")+1);
        const auto& args=command.at("arguments");
        std::size_t i=0;
        auto take=[&](std::string_view token){
            if(i>=args.size()||args[i]!=std::string(token))return false;
            ++i;
            return true;
        };
        if(program=="npm"||program=="npm-cli.js"||program=="pnpm"||program=="yarn"){
            take("run");
            if(!take("test")&&!take("t"))return false;
            if(!take("--")&&(program=="npm"||program=="npm-cli.js"))return true;
        }else if(program=="vitest"||program=="jest"){
            if(program=="vitest")take("run");
        }else return false;
        bool matched=false;
        for(;i<args.size();++i){
            if(args[i]==test_package_||args[i]=="./"+test_package_)matched=true;
            else if(args[i]!="--silent"&&args[i]!="--run"&&args[i]!="--verbose")return true;
        }
        return !matched;
    }

    struct Receipt {
        std::string operation;
        int code;
        bool warned = false;
        bool retry_available = false;
        bool retried = false;
    };
    std::map<std::string, Receipt> failed_;
    // Retain a no-argument check only across successful examples of
    // the same freshly built executable in this turn.
    bool test_and_example_=false;
    struct Check { std::string program, key; Receipt receipt; };
    std::optional<Check> check_;
    // Separate from normal retry eligibility. A read, edit or setup command
    // does not revoke an explicit no-retry instruction in this user turn.
    bool no_retry_=false;
    std::map<std::string, Receipt> no_retry_receipts_;
    // Edits reset retry limits, but only a matching exit can resolve a prior result.
    std::set<std::string> unresolved_;
    std::set<std::string> launch_warnings_;
    // This is a diagnostic hint, never proof of a child exit or grounds
    // to change the receipt, grant access, or rerun a command.
    static bool missing_program_hint(const Json& result){
        if(!result.contains("stderr"))return false;
        const auto& channel=result.at("stderr");
        if(!text(channel,"data")||!channel.contains("encoding")||channel.at("encoding")!="utf-8")return false;
        std::string_view lines=channel.at("data").get_ref<const std::string&>();
        if(!channel.contains("byte_count")||channel.at("byte_count")!=lines.size())return false;
        while(!lines.empty()){
            const auto next=lines.find('\n');
            auto line=lines.substr(0,next);
            if(line.ends_with('\r'))line.remove_suffix(1);
            if((line.starts_with("sh: ")||line.starts_with("/bin/sh: ")||line.starts_with("bash: ")||
                line.starts_with("/bin/bash: "))&&(line.ends_with(": No such file or directory")||
                line.ends_with(": not found")||line.ends_with(": command not found")))return true;
            if(next==lines.npos)break;
            lines.remove_prefix(next+1);
        }
        return false;
    }
    std::optional<std::pair<std::string, Receipt>> success_;
    bool immediate_success_=false, recovering_success_=false;
    bool warned_ = false;
    int exit_ = 0;
    std::size_t finished_ = 0, skipped_ = 0;
    std::size_t file_changes_ = 0;
    // Track direct compiler inputs. Neither command output nor a
    // filename mentioned in a prompt can establish a build dependency.
    struct Build {
        std::set<std::string> inputs;
        bool stale=false;
        bool failed=false;
        bool historical_change=false;
    };
    std::map<std::string,Build> builds_;
    const Build* blocked_program() const {
        if(next_>=requested_.size() && (!direct_invocation_||no_argument_program_.empty()))return nullptr;
        const auto found=builds_.find(next_<requested_.size()?relative(requested_[next_].executable):no_argument_program_);
        if(found==builds_.end()||(!found->second.failed&&!found->second.stale))return nullptr;
        return &found->second;
    }
    std::string workspace_prefix_;
    std::string relative(std::string_view path) const{
        if(!workspace_prefix_.empty()&&path.starts_with(workspace_prefix_))
            path.remove_prefix(workspace_prefix_.size());
        while(path.starts_with("./"))path.remove_prefix(2);
        if(path.empty() || path.starts_with('/') || path.starts_with('-') ||
           path.find("../")!=path.npos || path.find("/./")!=path.npos ||
           path.find("//")!=path.npos)return {};
        return std::string(path);
    }
    void remember_build(std::string_view name,const Json& argv,bool failed,bool historical=false){
        if(name!="g++" && name!="clang++" && name!="c++" && name!="cc" &&
           name!="gcc" && name!="clang" && name!="rustc")return;
        Build build;
        build.failed=failed;
        build.historical_change=historical;
        std::string output;
        for(std::size_t i=0;i<argv.size();++i){
            const auto& arg=argv[i].get_ref<const std::string&>();
            if(arg=="-c" || arg=="-S" || arg=="-E" || arg=="-fsyntax-only" ||
               arg=="-M" || arg=="-MM" || arg=="-shared" || arg=="--")return;
            if(arg=="-o"){
                if(!output.empty() || ++i==argv.size())return;
                output=relative(argv[i].get_ref<const std::string&>());
                if(output.empty())return;
            }else if(arg.ends_with(".cpp") || arg.ends_with(".cc") || arg.ends_with(".cxx") ||
                     arg.ends_with(".c") || arg.ends_with(".rs")){
                auto input=relative(arg);
                if(!input.empty())build.inputs.insert(std::move(input));
            }
        }
        if(!output.empty() && !build.inputs.empty())builds_[output]=std::move(build);
    }
    std::optional<int> exit_after_write_;
    std::string applied_files() const {
        return std::to_string(file_changes_) + (file_changes_==1?" file change":" file changes");
    }
    // A test runner's exit cannot attest to a separate console example.
    // Keep small literal local invocations within this turn only. Never
    // execute or pass the model's claimed command back to the tool layer.
    bool real_example_=false;
    std::map<std::string,std::string> examples_;
    void record_example(const std::string& executable,const Json& argv,const Json& result,int code){
        if(!real_example_ || !executable.starts_with("./"))return;
        const auto literal=[](const std::string& arg){
            return !arg.empty() && arg.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_./:+,=-")==arg.npos;
        };
        if(!literal(executable))return;
        std::string line=executable;
        for(const auto& value:argv){
            const auto& arg=value.get_ref<const std::string&>();
            if(!literal(arg)||line.size()+arg.size()>4096)return;
            line+=" "+arg;
        }
        examples_.erase(line);
        if(code!=0||examples_.size()>=32||!result.contains("stdout")||
           !result.contains("truncated")||result.at("truncated")!=false)return;
        const auto& out=result.at("stdout");
        if(!text(out,"data")||!out.contains("byte_count")||!out.contains("encoding")||out.at("encoding")!="utf-8")return;
        const auto& data=out.at("data").get_ref<const std::string&>();
        if(data.size()>32768||out.at("byte_count")!=data.size())return;
        examples_.emplace(std::move(line),data);
    }
    bool unsupported_example(std::string_view reply)const{
        if(!real_example_)return false;
        auto take=[](std::string_view& text){
            const auto end=text.find('\n');
            auto line=text.substr(0,end);
            text.remove_prefix(end==text.npos?text.size():end+1);
            if(line.ends_with('\r'))line.remove_suffix(1);
            return line;
        };
        bool fenced=false;
        while(!reply.empty()){
            auto line=take(reply);
            const auto start=line.find_first_not_of(" \t");
            if(start==line.npos)continue;
            if(line.substr(start).starts_with("```")){fenced=!fenced;continue;}
            if(!line.substr(start).starts_with("$ ./"))continue;
            auto command=line.substr(start+2);
            const auto found=examples_.find(std::string(command));
            if(found==examples_.end())return true;
            auto output=std::string_view(found->second);
            while(!output.empty()){
                if(reply.empty()||take(reply)!=take(output))return true;
            }
            if(fenced){
                auto remaining=reply;
                while(!remaining.empty()){
                    auto next=take(remaining);
                    const auto at=next.find_first_not_of(" \t");
                    if(at==next.npos)continue;
                    if(!next.substr(at).starts_with("```")&&!next.substr(at).starts_with("$ ./"))return true;
                    break;
                }
            }
        }
        return false;
    }
    bool command_requested_=false, command_attempted_=false, edit_first_=false;
    bool explain_output_=false,verify_build_=false;
    static bool prohibits_retry(std::string_view task) {
        task=task.substr(0,task.find("\n\nattached workspace files:"));
        // Match a direct prohibition or two verbs under one negation.
        // Never carry negation across a sentence into an explicit retry.
        for(const std::string_view prefix:{"do not ","don't ","don’t "}){
            for(auto at=task.find(prefix);at!=task.npos;at=task.find(prefix,at+prefix.size())){
                if(at&&std::string_view(" \r\n\t,.;:!").find(task[at-1])==task.npos)continue;
                auto clause=task.substr(at+prefix.size());
                auto consume=[&](std::string_view phrase){
                    if(!clause.starts_with(phrase))return false;
                    clause.remove_prefix(phrase.size());
                    return true;
                };
                if(consume("change ")||consume("modify ")||consume("edit ")){
                    consume("any ");
                    if(!consume("files or "))continue;
                }
                if(!consume("retry")&&!consume("rerun"))continue;
                consume(" it");
                if(clause.empty()||clause.starts_with(" or ")||clause.find_first_of(".,;!\r\n")==0)return true;
            }
        }
        return false;
    }
    static bool ordered_edit(std::string_view task) {
        if(task.starts_with("please "))task.remove_prefix(7);
        if(!task.starts_with("edit ")&&!task.starts_with("modify ")&&!task.starts_with("update ")&&
           !task.starts_with("change ")&&!task.starts_with("add a regression test ")&&
           !task.starts_with("add a test ")&&!task.starts_with("add a regression check "))return false;
        // A separate execution directive follows an imperative edit. Avoid
        // treating examples in attached files or a baseline run as a gate.
        task=task.substr(0,task.find("\n\nattached workspace files:"));
        const auto at=task.find("then run ");
        const auto after=task.find("after saving the edit, run ");
        const auto split=std::min(at,after);
        if(split==task.npos||!split||std::string_view(" \t\n").find(task[split-1])==task.npos)return false;
        const auto lead=task.substr(0,split);
        if(lead.find(" run ")!=lead.npos||lead.find("before editing")!=lead.npos||
           lead.find("first run")!=lead.npos||lead.find('?')!=lead.npos)return false;
        const auto end=lead.find_last_not_of(" \t\r\n");
        return end!=lead.npos&&(lead.ends_with(" and ")||std::string_view(".,;!").find(lead[end])!=lead.npos);
    }
    std::optional<int> latest_exit_;
    std::optional<int> latest_signal_;
    bool saw_failure_ = false;
    bool failed_without_arguments_ = false;
    std::string latest_tests_;
    int latest_failed_tests_=0;
    std::string incomplete_tests_;
    bool build_driver_=false;
    bool shell_test_=false;
    // Output can echo arbitrary commands. Cite adjacent lines only, never
    // treat them as execution evidence, structured counts or instructions.
    struct BuildExcerpt {
        std::string path, count, label;
        std::string citation(std::string_view reply) const {
            if(count.empty()||reply.find(path)!=reply.npos)return {};
            for(auto i=reply.find(count);i!=reply.npos;i=reply.find(count,i+1)){
                const auto prefix=reply.substr(0,i);
                if(i&&std::string_view(" \n\t*(`").find(reply[i-1])==reply.npos&&
                   !prefix.ends_with("\xE2\x80\xAF")&&!prefix.ends_with("\xC2\xA0"))continue;
                auto suffix=reply.substr(i+count.size());
                if(suffix.starts_with("**"))suffix.remove_prefix(2);
                if(!suffix.starts_with(label)&&!suffix.starts_with(" checks")&&!suffix.starts_with(" tests"))continue;
                return "**xMind build output** · `"+path+"` appears immediately before `PASS "+count+
                    "` in stdout. This line alone cannot establish a build-wide total.\n\n";
            }
            return {};
        }
    };
    BuildExcerpt build_excerpt_;
    static BuildExcerpt build_excerpt(const Json& result){
        if(!result.contains("stdout")||!result.contains("truncated")||result.at("truncated")!=false)return {};
        const auto& out=result.at("stdout");
        const bool tail=out.contains("excerpt")&&out.at("excerpt")==true;
        const auto key=tail?"tail":"data";
        if(!text(out,key)||!out.contains("encoding")||out.at("encoding")!="utf-8"||
           !out.contains("byte_count")||!out.at("byte_count").is_number_unsigned())return {};
        std::string_view lines=out.at(key).get_ref<const std::string&>();
        const auto bytes=out.at("byte_count").get<std::uint64_t>();
        if(bytes<lines.size()||!lines.ends_with('\n'))return {};
        if(tail){
            if(!out.contains("offset")||out.at("offset")!=bytes-lines.size())return {};
            lines.remove_prefix(lines.find('\n')+1); // First line may start mid-command.
        }else if(bytes!=lines.size())return {};
        if(lines.empty())return {};
        lines.remove_suffix(1);
        const auto split=lines.rfind('\n');
        if(split==lines.npos)return {};
        auto footer=lines.substr(split+1);
        const auto before=lines.substr(0,split);
        const auto path=before.substr(before.rfind('\n')+1);
        if(!path.starts_with("./")||path.size()<3||path.size()>82||
           path.substr(2).find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-")!=path.npos||
           !footer.starts_with("PASS ")||footer.size()>128||
           !(footer.ends_with(" checks")||footer.ends_with(" tests")))return {};
        footer.remove_prefix(5);
        auto count=footer.substr(0,footer.find(' '));
        if(count.empty()||count.size()>9||count.find_first_not_of("0123456789")!=count.npos)return {};
        return {std::string(path),std::string(count),std::string(footer.substr(count.size()))};
    }
    // A command driver can launch several independent test programs. Never
    // promote a number from its output to a verified aggregate.
    static bool claims_combined_count(std::string_view reply){
        while(!reply.empty()){
            const auto end=reply.find_first_of(".!?\n");
            const auto sentence=reply.substr(0,end);
            const bool combined=sentence.find("combined total")!=sentence.npos ||
                sentence.find("overall total")!=sentence.npos ||
                (sentence.find("total of ")!=sentence.npos &&
                 (sentence.find(" plus ")!=sentence.npos || sentence.find("including ")!=sentence.npos));
            if(combined&&sentence.find_first_of("0123456789")!=sentence.npos&&
               (sentence.find("test")!=sentence.npos||sentence.find("check")!=sentence.npos))return true;
            if(end==reply.npos)break;
            reply.remove_prefix(end+1);
        }
        return false;
    }
    static constexpr std::string_view no_tests="0 tests. No test passed in this invocation.";
    static std::string test_summary(const Json& result){
        if(!result.contains("reported_tests"))return {};
        const auto& counts=result.at("reported_tests");
        if(!counts.is_object())return {};
        for(auto key:{"passed","failed","skipped","todo","total"}){
            const auto it=counts.find(key);
            if(it==counts.end()||!it->is_number_integer()||*it<0||*it>99999999)return {};
        }
        const auto passed=counts.at("passed").get<int>(),failed=counts.at("failed").get<int>();
        const auto skipped=counts.at("skipped").get<int>(),todo=counts.at("todo").get<int>();
        const auto cancelled=counts.find("cancelled");
        if(cancelled!=counts.end()&&(!cancelled->is_number_integer()||*cancelled<0||*cancelled>99999999))return {};
        const int aborted=counts.value("cancelled",0);
        if(passed+failed+skipped+todo+aborted!=counts.at("total"))return {};
        if(counts.at("total")==0)return std::string(no_tests);
        return std::to_string(passed)+" passed, "+std::to_string(failed)+" failed, "+
               std::to_string(skipped)+" skipped, "+std::to_string(todo)+" todo"+
               (aborted?", "+std::to_string(aborted)+" cancelled.":".");
    }

    static bool text(const Json& result, const char* field) {
        const auto it = result.find(field);
        return it != result.end() && it->is_string() && !it->get_ref<const std::string&>().empty();
    }
    static std::string key(const ModelToolCall& call) {
        if (call.name != "run_command" && call.name != "run_validation") return {};
        auto args = Json::parse(call.arguments_json, nullptr, false);
        if (!args.is_object()) return {};
        if (call.name == "run_command") {
            if (args.size()!=2 || !text(args,"executable") || !args.contains("arguments") ||
                !args["arguments"].is_array()) return {};
            for (const auto& arg : args["arguments"]) if (!arg.is_string()) return {};
        } else if (args.size()!=1 || !text(args,"profile_id")) return {};
        return call.name + args.dump();
    }
    static std::optional<int> exit_code(const Json& result) {
        if (!result.is_object() || result.contains("error") || !text(result,"operation_id") ||
            !result.contains("termination") || result.at("termination")!="exited" ||
            !result.contains("process_tree_retired") || result.at("process_tree_retired")!=true ||
            !result.contains("exit_code")) return {};
        const auto& code = result.at("exit_code");
        if (!code.is_number_integer() || code<0 || code>255) return {};
        return code.get<int>();
    }
    static bool write_receipt(const Json& result){
        return !result.contains("error") && !result.contains("skipped") &&
            (!result.contains("executed") || result["executed"]==true) &&
            text(result,"operation_id") && text(result,"file_id") && text(result,"content_sha256");
    }
    static bool valid_revision(const Json& result){
        const auto& hash=result.at("content_sha256").get_ref<const std::string&>();
        return hash.size()==64 && hash.find_first_not_of("0123456789abcdef")==std::string::npos;
    }
    void invalidate_inputs(const ModelToolCall& call,const Json& result,bool historical){
        if(builds_.empty() || !text(result,"path"))return;
        const auto args=Json::parse(call.arguments_json,nullptr,false);
        if(!text(args,"path") || args.at("path")!=result.at("path") ||
           (historical && args.contains("folder_id")))return;
        const auto path=relative(args.at("path").get_ref<const std::string&>());
        for(auto& [output,build]:builds_){
            if(!build.inputs.contains(path))continue;
            build.stale=true;
            build.historical_change=historical;
        }
    }
public:
    CommandReplay()=default;
    explicit CommandReplay(std::string_view root){
        if(root.starts_with('/')){
            workspace_prefix_=root;
            if(!root.ends_with('/'))workspace_prefix_+='/';
        }
    }
    // Recover dependencies and later invalidations in journal order, never
    // approvals or test evidence. A newer successful build replaces its target.
    void restore_build_inputs(const ModelRequest& request) {
        const auto& messages=request.messages;
        auto current=messages.size();
        while(current && messages[current-1].role!=MessageRole::user)--current;
        if(!current)return;
        --current;
        const auto begin=current>256?current-256:0;
        for(auto i=begin;i+1<current;++i){
            const auto& proposal=messages[i];
            const auto& receipt=messages[i+1];
            if(proposal.role!=MessageRole::assistant || proposal.tool_calls.size()!=1 ||
               receipt.role!=MessageRole::tool)continue;
            const auto& call=proposal.tool_calls.front();
            if(call.id.empty() || call.id!=receipt.tool_call_id)continue;
            if(call.name=="edit_file" || call.name=="create_file"){
                if(builds_.empty())continue;
                const auto saved=Json::parse(receipt.content,nullptr,false);
                if(write_receipt(saved) && valid_revision(saved))invalidate_inputs(call,saved,true);
                continue;
            }
            if(call.name!="run_command" || key(call).empty())continue;
            const auto result=Json::parse(receipt.content,nullptr,false);
            // Nonzero compiler exits must survive a new turn too. An
            // existing executable may be left over from the previous build.
            const auto code=exit_code(result);
            if(!code||result.contains("skipped")||
               (result.contains("executed")&&result.at("executed")!=true))continue;
            const auto args=Json::parse(call.arguments_json);
            const auto& exe=args.at("executable").get_ref<const std::string&>();
            remember_build(std::string_view(exe).substr(exe.rfind('/')+1),args.at("arguments"),*code!=0,true);
        }
    }
    // An empty provider reply does not invalidate a confirmed exit. Limit
    // this guard to the last command before the next possible workspace effect.
    void recovering_reply() { recovering_success_=success_.has_value(); }

    // A new run starts without evidence, regardless of the conversation history.
    // Match the entire request against observed literal argv. This only
    // formats durable results. It never proposes or authorizes a command.
    std::string exit_report(const ModelToolCall& call,const Json& result){
        if(report_output_ && !stdout_report_.empty() && next_==requested_.size() &&
           call.name=="run_command" && result.contains("operation_id") && result["operation_id"]==last_report_id_)
            return std::exchange(stdout_report_,{});
        if(exit_request_.empty())return {};
        auto request=std::exchange(exit_request_,{});
        const auto code=exit_code(result);
        if(!code || call.name!="run_command" || key(call).empty() ||
           result.contains("skipped") || (result.contains("executed") && result["executed"]!=true))
            return {};
        const auto args=Json::parse(call.arguments_json);
        const auto& exe=args.at("executable").get_ref<const std::string&>();
        const auto& argv=args.at("arguments");
        auto literal=[](const std::string& word){
            return !word.empty() && word.find_first_not_of(
                "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_./+-=")==word.npos;
        };
        if(!literal(exe))return {};
        auto command=exe;
        std::string source,output;
        for(std::size_t i=0;i<argv.size();++i){
            const auto& word=argv[i].get_ref<const std::string&>();
            if(!literal(word))return {};
            command+=" "+word;
            if(i && argv[i-1]=="-o")output=word;
            else if(word.ends_with(".cpp")||word.ends_with(".cc")||word.ends_with(".c")||
                    word.ends_with(".cxx")||word.ends_with(".rs"))source=word;
        }
        std::string normalized=request;
        for(auto& ch:normalized)if(ch>='A'&&ch<='Z')ch+='a'-'A';
        std::string_view remaining=normalized;
        auto take=[&](std::string_view word,bool exact=false){
            const auto offset=normalized.size()-remaining.size();
            if(!(exact ? std::string_view(request).substr(offset) : remaining).starts_with(word))return false;
            remaining.remove_prefix(word.size());
            return true;
        };
        if(compile_operation_.empty()){
            const bool single=take("run ") || take("execute ");
            if(single){
                if(!take(command,true))return {};
            }else{
                if(*code || source.empty() || output.empty() || no_argument_program_!=output ||
                   (exe!="g++" && exe!="gcc" && exe!="clang++" && exe!="clang" &&
                    exe!="cc" && exe!="c++" && exe!="rustc") ||
                   !take("compile ") || !take(source,true) || !take(" with ") ||
                   !take(command,true) || !take(" and run ./") || !take(output,true))return {};
            }
            if(!(take(". ") || take(" and ")) || !(take("report ") || take("tell me ")))return {};
            if(single){
                if(!(take("its ") || take("the ")) || !take("exit code"))return {};
            }else if(!take("both exit codes"))return {};
            take(".");
            if(!remaining.empty() && remaining!=" leave the source unchanged." &&
               remaining!=" do not edit files.")return {};
            if(single)return "Command exit code **"+std::to_string(*code)+"**.";
            compile_operation_=result.at("operation_id").get<std::string>();
            exit_request_=std::move(request);
            return {};
        }
        if(exe!="./"+no_argument_program_ || !argv.empty() || result.at("operation_id")==compile_operation_)
            return {};
        return "Compiler exit code **0**. Program exit code **"+std::to_string(*code)+"**.";
    }
    // Report receipt state independently of what the model says about execution.
    void observe_request(std::string_view prompt) {
        const auto first=prompt.find_first_not_of(" \t\r\n");
        if(first==prompt.npos)return;
        std::string instruction(prompt.substr(first));
        for(auto& ch:instruction)if(ch>='A'&&ch<='Z')ch+='a'-'A';
        if(instruction.size()<=4096 && instruction.find("exit code")!=instruction.npos){
            exit_request_=command_instruction(prompt.substr(first));
            exit_request_.erase(exit_request_.find_last_not_of(" \t\r\n")+1);
        }
        edit_first_=ordered_edit(instruction);
        no_retry_=no_retry_||prohibits_retry(instruction);
        const auto task=command_instruction(instruction);
        command_requested_=edit_first_ || task.starts_with("run ") || task.starts_with("execute ") ||
            task.starts_with("build and run ") || task.starts_with("compile and run ");
        const auto question=task.substr(0,task.find("\n\nattached workspace files:"));
        report_output_=false;
        stdout_report_.clear();
        report_ids_.clear();
        last_report_id_.clear();
        requested_=launch_scope(question,command_instruction(prompt).substr(0,question.size()),report_output_);
        next_=0;
        corrected_launch_.reset();
        auto mentions=[&](std::string_view word){return question.find(word)!=question.npos;};
        test_and_example_=(mentions("built-in test")||mentions("self-test")||mentions("self test")) &&
            (mentions("demonstrat")||mentions("example")||mentions("sample"));
        for(auto word:{"repeat","twice","again","rerun","re-run","before","after","each","multiple","times","loop","recheck"})
            if(mentions(word))test_and_example_=false;
        verify_build_=(question.starts_with("verify ")||question.starts_with("check "))&&
            (question.find("run the build")!=question.npos||question.find("run the production build")!=question.npos||
             question.find("run a production build")!=question.npos);
        command_requested_=command_requested_||verify_build_;
        direct_invocation_=task.starts_with("run ./");
        no_argument_program_=literal_no_argument_program(question,command_instruction(prompt).substr(0,question.size()));
        // A build followed by a separate "Run ./tests and ./app 1" sentence
        // still needs its compiler. Constrain only the bare first invocation,
        // without switching the whole turn to the launch-only tool set.
        if(no_argument_program_.empty() && requested_.empty() && question.size()<=4096){
            const auto start=question.find("run ./");
            if(start!=question.npos && start>=2 && question.substr(start-2,2)==". " &&
               question.find("run ./",start+1)==question.npos){
                const auto sentence=question.substr(start,question.find(". ",start)-start);
                const auto original=command_instruction(prompt).substr(start,sentence.size());
                bool ignored=false;
                const auto launches=launch_scope(sentence,original,ignored);
                if(launches.size()>=2 && launches.front().arguments.empty()){
                    const auto& exe=launches.front().executable;
                    const auto name=sentence.substr(4,exe.size());
                    if(question.find(name)==start+4 && question.find(name,start+4+name.size())==question.npos)
                        no_argument_program_=exe.substr(2);
                }
            }
        }
        test_package_=package_scope(question);
        if(command_instruction(prompt).substr(0,question.size()).find(test_package_)==prompt.npos)test_package_.clear();
        real_example_=question.find("real example")!=question.npos ||
            question.find("run an example")!=question.npos || question.find("run a sample")!=question.npos;
        explain_output_=command_requested_ && question.find("explain why")!=question.npos;
    }
    void defer_execution(ModelRequest& request) const {
        if(!requested_.empty()){
            std::erase_if(request.tools,[&](const auto& tool){
                return tool.name!="read_command_output" && (tool.name!="run_command" || next_>=requested_.size());
            });
            // Keep user data in the user message. An ordinal alone can be
            // ambiguous after earlier command receipts and failed proposals.
            if(next_<requested_.size() && (!command_attempted_ || remaining_launch()) &&
               !request.answer_only && !request.recovery_read &&
               !blocked_program() && !edit_first_ && !saw_failure_ &&
               std::ranges::all_of(requested_[next_].arguments,[](std::string_view arg){
                   // Do not promote ambiguous prose after "exactly" into an argument hint.
                   return arg.starts_with('-') || arg.starts_with("./") ||
                       arg.find_first_not_of("0123456789.+")==arg.npos;
               }) &&
               std::ranges::any_of(request.tools,[](const auto& t){return t.name=="run_command";})){
                auto user=std::find_if(request.messages.rbegin(),request.messages.rend(),
                    [](const auto& m){return m.role==MessageRole::user;});
                if(user!=request.messages.rend()){
                    const auto& step=requested_[next_];
                    auto argv=Json(step.arguments);
                    argv.insert(argv.begin(),step.executable);
                    user->content+="\nNext requested command for review (literal argv only): "+argv.dump()+
                        "\nRespect all restrictions. Propose this step alone if permitted. Wait for its exit record.";
                }
            }
        }
        if(!edit_first_||file_changes_||request.messages.empty())return;
        const auto removed=std::erase_if(request.tools,[](const auto& tool){
            return tool.name=="run_command"||tool.name=="run_validation"||tool.name=="dev_server";
        });
        if(removed)request.messages.front().content+=
            " The user requested an edit before execution. Propose the file edit first. "
            "Wait for a successful file change receipt before requesting the command.";
    }
    // A clean prefix of an explicit sequence is not evidence for its
    // remaining launches. Never request a retry of an uncertain process.
    bool remaining_launch() const {
        return next_>0 && next_<requested_.size() && latest_exit_==0 && !saw_failure_ && !blocked_program();
    }
    bool awaiting_execution() const {
        return remaining_launch() || (command_requested_ && !command_attempted_ && !finished_);
    }
    bool can_request_command(const ModelRequest& request) const {
        return awaiting_execution() && corrected_launch_!=next_ && !blocked_program() &&
            (!edit_first_||file_changes_) && !request.answer_only &&
            std::ranges::any_of(request.tools,[](const auto& tool){return tool.name=="run_command";});
    }
    void request_command(ModelRequest& request) {
        if(!can_request_command(request))throw std::logic_error("Command recovery is unavailable");
        std::erase_if(request.tools,[](const auto& tool){return tool.name!="run_command";});
        if(remaining_launch()){
            corrected_launch_=next_;
            request.messages.front().content+=
                " The previous reply stopped before all requested programs ran. Do not repeat a completed command. "
                "Propose only the next remaining command for review with its literal arguments. "
                "Wait for its actual result before reporting the outputs.";
            return;
        }
        request.messages.front().content+=
            " The previous reply claimed execution but no command was attempted. "
            "Propose the requested foreground program once using run_command and literal arguments. "
            "Keep the user's restrictions. Do not claim an outcome or invent a command. "
            "If the request cannot be fulfilled, explain why without claiming execution.";
    }
    bool verification_before_launch() const {return verify_build_&&!finished_;}
    bool hold_execution_claims() const {return real_example_||awaiting_execution()||verification_before_launch();}
    bool unsupported_execution(std::string_view reply) const {
        if(remaining_launch())return true;
        if(unsupported_example(reply))return true;
        if(!awaiting_execution()&&!verification_before_launch())return false;
        const auto first=reply.find_first_not_of(" \t\r\n*");
        if(first==reply.npos)return false;
        std::string opening(reply.substr(first,96));
        for(auto& ch:opening)if(ch>='A'&&ch<='Z')ch+='a'-'A';
        // Only a standalone numeric outcome. A definition, question or
        // reference to an earlier exit is not evidence of a new command.
        auto outcome=std::string_view(opening);
        for(std::string_view subject:{"the execution ","the program ","the command ","the process ","it "}){
            if(!outcome.starts_with(subject))continue;
            outcome.remove_prefix(subject.size());
            break;
        }
        for(std::string_view prefix:{"exit code:","exit status:","exited with code ","exited with status ",
                                     "exited with exit code ","returned exit code ","returned exit status "}){
            if(!outcome.starts_with(prefix))continue;
            auto start=outcome.find_first_not_of(" \t*`",prefix.size());
            if(start==outcome.npos)return false;
            if(outcome[start]=='-')++start;
            const auto end=outcome.find_first_not_of("0123456789",start);
            if(start>=outcome.size()||end==start)return false;
            const auto next=outcome.find_first_not_of(" \t*`",end);
            if(next==outcome.npos)return true;
            const auto rest=outcome.substr(next);
            return rest.starts_with('.')||rest.starts_with('\r')||rest.starts_with('\n')||
                rest.starts_with("(success)")||rest.starts_with("(failure)");
        }
        for(std::string_view claim:{"the command has been executed","the command was executed",
            "the build has been executed","the build was executed","the build ran successfully",
            "the build succeeded","the build passed","the build completed successfully","i ran the build",
            "the command ran successfully","command executed successfully","i ran the command",
            "i executed the command","all tests passed","the tests passed"}){
            if(!opening.starts_with(claim))continue;
            const auto next=opening.find_first_not_of(" \t*",claim.size());
            return next==opening.npos || std::string_view(".!:\r\n").find(opening[next])!=opening.npos;
        }
        return false;
    }
    std::string execution_record() const {
        if(!command_requested_&&!command_attempted_){
            if(!file_changes_)return {};
            return "**xMind verification** · Saved "+applied_files()+
                ". No build or test result was recorded after the change.\n\n";
        }
        std::string detail;
        if(!finished_)detail="No command or validation exit was recorded in this turn.";
        else if(file_changes_&&!exit_after_write_)detail="No command or validation exit was recorded after the latest file change.";
        else if(!latest_exit_)detail="The latest command or validation attempt has no confirmed exit.";
        else if(latest_signal_)detail="The launched process terminated on signal "+std::to_string(*latest_signal_)+
            " (exit code "+std::to_string(*latest_exit_)+"). The cause is unconfirmed.";
        else if(*latest_exit_!=0){
            detail="The latest command or validation returned exit code "+std::to_string(*latest_exit_)+".";
            if(!latest_tests_.empty())detail+=" The test run did not pass. The runner reported "+latest_tests_;
        }
        else if(!unresolved_.empty())detail=earlier_exits();
        else if(!launch_warnings_.empty())detail="A command returned exit code 0, but its stderr suggests a child program failed to launch. Verify the intended check ran.";
        else if(shell_test_ && latest_tests_.empty())
            return "**xMind test record** · The script exited 0. xMind did not independently verify which assertions ran.\n\n";
        else return {};
        if(failed_without_arguments_ && (!file_changes_ || exit_after_write_))
            detail+=" The program ran with no arguments. This exit cannot verify a run with a flag.";
        return "**xMind command record** · "+detail+" Check Activity before relying on the model reply.\n\n";
    }
    // Close the final answer with the observed outcome, independent of the
    // language or confidence of the model. Never dispatch a follow-up here.
    std::string verification_footer() const {
        if(file_changes_&&!exit_after_write_)
            return "\n\n**xMind verification** · Change saved. Its effect remains unverified.";
        if(!latest_exit_)return {};
        if(latest_failed_tests_>0){
            const auto count=std::to_string(latest_failed_tests_);
            return "\n\n**xMind verification** · "+count+
                (latest_failed_tests_==1?" test failed":" tests failed")+
                " in the latest run. No passing rerun was recorded.";
        }
        if(latest_tests_==no_tests)
            return "\n\n**xMind verification** · No tests ran. Check the test selection.";
        if(!incomplete_tests_.empty())
            return "\n\n**xMind verification** · "+incomplete_tests_+
                (*latest_exit_?" Command exit code "+std::to_string(*latest_exit_)+".":"");
        if(*latest_exit_!=0&&!latest_tests_.empty())
            return "\n\n**xMind verification** · The test command failed with exit code "+
                std::to_string(*latest_exit_)+".";
        return {};
    }
    // The stream contains pending timing markers before any visible prose.
    // Keep those markers intact and annotate the first visible fragment once.
    static std::optional<std::string> annotate_stream(const ModelEvent& event,std::string& pending){
        if(pending.empty() || event.kind!="model.text")return {};
        auto data=Json::parse(event.json,nullptr,false);
        if(!data.is_object() || !text(data,"text") || (data.contains("pending") && data["pending"]==true))return {};
        data["text"]=pending+data["text"].get_ref<const std::string&>();
        pending.clear();
        return data.dump();
    }
    bool repeated() const { return warned_; }
    int previous_exit_code() const { return exit_; }

    // Scope only consecutive copies of a self-contained command request.
    // Keep other history and the entire current turn, including tool pairs.
    // This projection never changes stored messages or command permissions.
    static void isolate_repeated_requests(ModelRequest& request) {
        auto& messages = request.messages;
        auto user_before = [&](std::size_t end) {
            while (end && messages[end-1].role!=MessageRole::user) --end;
            return end ? end-1 : messages.size();
        };
        const auto current = user_before(messages.size());
        if (current==messages.size()) return;
        const auto& prompt = messages[current].content;
        if (prompt.find('/')==std::string::npos ||
            prompt.find("Attached workspace file")!=std::string::npos) return;
        auto begin = current;
        while (begin) {
            const auto prior = user_before(begin);
            if (prior==messages.size() || messages[prior].content!=prompt) break;
            bool saw_command=false, eligible=true;
            for (auto i=prior+1; i<begin && eligible; ++i) {
                const auto& message=messages[i];
                if (message.role==MessageRole::tool) continue;
                if (message.role!=MessageRole::assistant || !message.refusal.empty()) {
                    eligible=false;
                    break;
                }
                for (const auto& call : message.tool_calls) {
                    if (call.name!="run_command") {eligible=false;break;}
                    const auto args=Json::parse(call.arguments_json,nullptr,false);
                    if (!text(args,"executable")) {eligible=false;break;}
                    const auto& exe=args.at("executable").get_ref<const std::string&>();
                    if ((!exe.starts_with("/") && !exe.starts_with("./")) ||
                        prompt.find(exe)==std::string::npos) {eligible=false;break;}
                    saw_command=true;
                }
            }
            if (!eligible || !saw_command) break;
            begin=prior;
        }
        if (begin==current) return;
        messages.erase(messages.begin()+begin,messages.begin()+current);
        messages.front().content+=" The user repeated a command request. Earlier copies are omitted. "
            "Use only the current turn's tool results when reporting what ran.";
    }

    bool can_correct() const {
        return skipped_==0 && std::ranges::any_of(failed_, [](const auto& entry) {
            return !entry.second.retry_available;
        });
    }
    void limit_correction(ModelRequest& request) const {
        if (!can_correct()) {
            // Keep CantorServe's text projection for prior tool pairs when
            // disabling actions. An empty tool list alone switches the wire.
            request.answer_only=true;
            request.tools.clear();
            request.messages.front().content+=" Report the recorded command results now. No further actions.";
            return;
        }
        std::erase_if(request.tools,[](const auto& tool) {
            return tool.name!="run_command" && tool.name!="run_validation";
        });
        request.messages.front().content+=
            " Your draft claimed a duplicate skip that did not happen. Check the current user request. "
            "If it explicitly requests an outstanding retry of a failed command, return only that exact tool call now. "
            "Otherwise answer from recorded exits. No new action is permitted.";
    }
    bool safe_correction(const ModelCompletion& completion) const {
        if (completion.tool_calls.empty()) return true;
        if (completion.tool_calls.size()!=1 || !can_correct()) return false;
        const auto prior=failed_.find(key(completion.tool_calls.front()));
        return prior!=failed_.end() && !prior->second.retry_available;
    }
    // Project facts into a matching current-run tool reply only. Do not
    // rewrite the stored receipt, a source observation or a prior turn.
    void annotate_latest_exit(ModelRequest& request, bool correcting) const {
        if (failed_.empty() || request.messages.empty()) return;
        auto& last=request.messages.back();
        if (last.role!=MessageRole::tool) return;
        auto result=Json::parse(last.content,nullptr,false);
        const auto code=exit_code(result);
        if (!code || *code==0) return;
        for (const auto& [id, receipt] : failed_) {
            if (receipt.operation!=result.at("operation_id").get_ref<const std::string&>() || receipt.code!=*code) continue;
            result["current_turn"]={{"recorded_exits",finished_},{"duplicate_proposals_skipped",skipped_}};
            if (!skipped_) {
                result["current_turn"]["status"]=correcting ?
                    "No duplicate proposal was received. Correct the unsupported claim. Only an exact duplicate tool call or a factual answer is allowed." :
                    "No duplicate proposal received. If a retry is still requested, submit the actual tool call before describing its outcome.";
            }
            last.content=result.dump();
            return;
        }
    }
    std::string guidance() const {
        auto info=command_guidance();
        if(!requested_.empty()){
            if(next_==requested_.size())info+=" All requested launches have recorded exits. Report the observed results only. Do not propose another command.";
            else info+=" Match program "+std::to_string(next_+1)+" of "+std::to_string(requested_.size())+
                       " in the current request and every argument in order, including case. "
                       "Do not use commands from previous turns. Propose only one command for review at a time.";
        }
        if(latest_signal_&&(!file_changes_||exit_after_write_))
            info+=" The recorded signal applies to the launched process. It does not establish that a child crashed "
                  "or that a warning caused the failure. For a result request, briefly report the exit code, signal, "
                  "observed output and any unknown cause. Do not invent code, a diagnosis or suggested edits.";
        if(const auto* blocked=blocked_program()){
            info+=blocked->failed?
                " The latest recorded build of the requested program failed. An older executable may remain.":
                " The requested executable predates a source change.";
            info+=" Do not launch this program until successfully rebuilt. If rebuilding is prohibited, "
                "explain the block and say there is no new exit code. Do not reuse a previous exit.";
        }else if(!no_argument_program_.empty())
            info+=" The literal program invocation ./"+no_argument_program_+
                " has no arguments. For this executable use an empty arguments array. Never repeat the executable in arguments.";
        if(!test_package_.empty())
            info+=" The requested test scope is "+test_package_+
                ". Do not run an unfiltered repository suite. Keep the package path as a literal test filter. "
                "For a root npm test script using Vitest, the argument vector is "+
                Json::array({"test","--",test_package_}).dump()+". This restriction does not authorize running a command.";
        if(shell_test_ && latest_exit_ && *latest_exit_!=0)
            info+=" Diagnose the failed shell test before changing any expectation. Check how the harness "
                  "captures each invocation. Whitespace splitting loses empty fields and command substitution "
                  "strips trailing newlines. Keep stdout and stderr separate, save the exit status immediately, "
                  "and clean up temporary files on every exit. Preserve the requested assertions. "
                  "If repair is in scope, fix the cause and rerun the suite within the allowed limits.";
        if(shell_test_ && latest_exit_==0)
            info+=" A successful script exit alone cannot establish test coverage. Compare each requested check "
                  "with actual assertions in the latest script. Read it if needed and allowed. Output printed "
                  "to stderr is not proof the script checked stderr. Verify stdout, stderr and exit status "
                  "separately where requested. Repair missing checks within scope or state what remains unverified.";
        if(real_example_)info+=" A real example requires a separate direct invocation of the local program if allowed. "
            "A test script alone cannot verify an example. Use the recorded command and exact stdout. "
            "If unavailable, state what is missing instead of showing a simulated transcript.";
        if(explain_output_&&finished_)
            info+=" A single output does not establish how the program works. Before explaining why it printed that value, "
                  "inspect the relevant implementation with a permitted read tool if available. "
                  "If you cannot verify the algorithm, report only observed behavior and state the uncertainty. "
                  "Do not rerun the program to guess.";
        if(std::ranges::any_of(builds_,[](const auto& pair){return pair.second.failed&&!pair.second.historical_change;}))
            info+=" A compiler command failed. Its output path might still contain an older executable. "
                  "Inspect the compiler diagnostics and obtain a successful rebuild before testing that output. "
                  "When adding a missing header, retain the existing include lines in the replacement. "
                  "Check that every declaration used by the unchanged code remains available.";
        if(!launch_warnings_.empty())info+=" A successful parent command printed a possible child launch error. "
            "Check the recorded stderr and distinguish the parent exit from verification of the child. "
            "Do not claim all tests passed from the parent status alone.";
        // Do not prompt unrelated new tasks to rebuild an earlier target.
        if(std::ranges::any_of(builds_,[](const auto& pair){return pair.second.stale&&!pair.second.failed&&!pair.second.historical_change;}))
            info+=" A source used by a successful compiler command changed. Rebuild the affected program "
                  "using the earlier compiler arguments before running it again. Wait for a successful "
                  "compiler exit before proposing the test. Respect user limits and approvals.";
        if(no_retry_ && !no_retry_receipts_.empty())
            info+=" The user prohibited retries. Use the recorded exit and output. For missing lines use read_command_output with the previous operation ID and byte offset. Do not rerun with different display options.";
        if(failed_without_arguments_ && (!file_changes_ || exit_after_write_))
            info+=" The last program ran with no arguments. No option was passed. A usage message alone cannot "
                  "establish a test result. Check the requested mode against the actual arguments before reporting. "
                  "If the requested check remains and is permitted, propose the correct invocation for review.";
        if(latest_exit_==0 && !unresolved_.empty())
            info+=" "+earlier_exits()+" Check earlier results against the task before claiming success.";
        if(latest_exit_&&*latest_exit_!=0&&!latest_tests_.empty())
            info+=" The test invocation failed. Distinguish delivering a requested report from resolving failures. "
                "Do not conclude that no further work is needed. Respect limits on retries and edits.";
        if(build_driver_)info+=" Attribute each test count to the child program that printed it when known. "
            "Quote a command echoed immediately before a test summary as output, not proof of execution. "
            "Describe build recipe checks separately. A passing build does not establish a combined total. "
            "Never include a new recipe check in a child program's count.";
        if(!latest_tests_.empty())info+=" Latest test runner summary: "+latest_tests_+
            " Distinguish tests from files. Report these counts and the observed exit separately. Limit claims to this invocation. Do not imply the entire project was tested.";
        if(!incomplete_tests_.empty())info+=" "+incomplete_tests_+" Do not claim verification succeeded.";
        if(!file_changes_)return info;
        info+=" This turn applied "+applied_files()+". "
              "Acknowledge the applied changes even if no further edits are needed.";
        if(exit_after_write_)info+=" The latest command after the last change returned exit code "+
            std::to_string(*exit_after_write_)+". Use its receipt. Respect retry limits.";
        else info+=" No command or validation exit was recorded after the latest file change. "
            "Describe the saved change and its intended effect. Do not say the issue is resolved, the build succeeded, "
            "tests passed or no further action is needed. Earlier results do not verify this revision. "
            "If commands are prohibited, respect that limit and leave verification for a later turn.";
        return info;
    }
    // Preserve the model answer and distinguish the run's verified effects
    // from an unqualified opening claim. Never infer a write from prose.
    std::string test_record(std::string reply) const {
        if(latest_tests_.empty()&&!build_driver_)return {};
        if(latest_tests_==no_tests)
            return "**xMind test record** · The latest runner reported "+latest_tests_+
                   " Check the test selector and working directory in Activity.\n\n";
        if(!incomplete_tests_.empty())
            return "**xMind test record** · The latest runner reported "+latest_tests_+" "+incomplete_tests_+"\n\n";
        const auto citation=build_driver_?build_excerpt_.citation(reply):std::string{};
        for(auto& c:reply)if(c>='A'&&c<='Z')c+='a'-'A';
        if(build_driver_&&claims_combined_count(reply)){
            std::string note="**xMind test record** · xMind could not verify a combined total. "
                "A child program’s count can exclude checks performed by the build recipe.";
            if(!latest_tests_.empty())note+=" The latest runner reported "+latest_tests_;
            return note+" See Activity for the command output.\n\n";
        }
        if(latest_tests_.empty())return citation;
        for(auto phrase:{"all tests passed","all test suites passed","all suites passed","all tests pass","all tests now pass","all tests have passed","all suites now pass"})
            if(reply.find(phrase)!=reply.npos)
                return "**xMind test record** · The latest runner reported "+latest_tests_+
                       " These counts cover only that invocation. Check Activity for the command and its scope.\n\n";
        return {};
    }
    std::string file_record(std::string_view reply) const {
        if(!file_changes_)return {};
        const auto first=reply.find_first_not_of(" \t\r\n");
        if(first==reply.npos)return {};
        reply.remove_prefix(first);
        const auto end=reply.find_first_of(".!\r\n");
        if(std::min(end,reply.size())>64)return {};
        std::string claim(reply.substr(0,end));
        for(char& ch:claim)if(ch>='A'&&ch<='Z')ch+='a'-'A';
        for(auto phrase:{"no edit needed","no edits needed","no changes needed","no changes made",
                         "no edits were made","no changes were made","no files were changed"}){
            if(claim==phrase)return "**xMind file record** · This turn applied "+applied_files()+
                ". See Activity for the recorded operations. The model reply below describes the final state.\n\n";
        }
        return {};
    }
private:
    std::string earlier_exits() const {
        return std::to_string(unresolved_.size())+
            (unresolved_.size()==1?" distinct command or validation":" distinct commands or validations")+
            " returned a nonzero exit with no matching zero exit afterward.";
    }
    std::string command_guidance() const {
        if (!saw_failure_) return {};
        if (skipped_) return " Current turn only: " + std::to_string(finished_) +
            " command or validation exits recorded, " + std::to_string(skipped_) +
            " duplicate proposals skipped. A skipped proposal did not launch a process.";
        return " Current turn only: " + std::to_string(finished_) +
            " command or validation exits recorded, " + std::to_string(skipped_) +
            " duplicate proposals skipped. Never infer an attempt or skip from earlier turns. "
            "Compare each nonzero exit and both output channels with the expected behavior. Invalid input may require a nonzero exit. "
            "If the user explicitly requested a retry, propose that tool call and wait for its receipt before reporting it.";
    }
public:
    // Keep the model response for inspection. Flag an unsupported duplicate
    // claim separately and never dispatch a tool based on generated prose.
    bool unverified_skip(std::string text) const {
        if (!saw_failure_ || skipped_!=0) return false;
        for (char& ch : text) if (ch>='A' && ch<='Z') ch+='a'-'A';
        return text.find("duplicate")!=std::string::npos &&
               (text.find("skipped")!=std::string::npos || text.find("recognized as a duplicate")!=std::string::npos ||
                text.find("not executed")!=std::string::npos || text.find("did not run")!=std::string::npos) &&
               (text.find("command")!=std::string::npos || text.find("retry")!=std::string::npos);
    }
    std::string correction() const {
        return "**xMind command record** · " + std::to_string(finished_) +
            " command or validation exits recorded. No duplicate command was skipped in this turn. "
            "Any claim of a duplicate skip in the model reply below is unverified.\n\n";
    }

    template<class Dispatch,class Notice>
    Json invoke(const ModelToolCall& call, bool single, Dispatch dispatch, Notice notice) {
        const auto id = key(call);
        const bool scoped=!requested_.empty() && call.name!="read_command_output";
        if(scoped){
            const auto args=Json::parse(call.arguments_json,nullptr,false);
            if(next_>=requested_.size() || id.empty() || call.name!="run_command" ||
               args.at("executable")!=requested_[next_].executable ||
               args.at("arguments")!=Json(requested_[next_].arguments))
                return {{"executed",false},{"error",{{"code","command_scope_mismatch"},
                    {"message",next_>=requested_.size()?"No command ran. Report the existing results without further launches.":
                        "No command ran. Match the next program and every argument in the latest request exactly, in order."}}}};
        }
        // A name lookup has no process or filesystem effects. Preserve the
        // prior command receipt, including the guard during reply recovery.
        if(call.name=="find_program")return dispatch();
        if(!id.empty()&&!test_package_.empty()&&call.name=="run_command"&&outside_package(Json::parse(call.arguments_json)))
            return {{"executed",false},{"error",{{"code","test_scope_mismatch"},
                {"message","No process started. Use only the requested test selector "+test_package_+" or clarify the command."}}}};
        std::string program;
        bool no_args=false;
        if(!id.empty() && call.name=="run_command" && (!builds_.empty()||!no_argument_program_.empty())){
            const auto proposal=Json::parse(call.arguments_json);
            const auto& exe=proposal.at("executable").get_ref<const std::string&>();
            if(!no_argument_program_.empty()&&relative(exe)==no_argument_program_&&!proposal.at("arguments").empty())
                return {{"executed",false},{"error",{{"code","unexpected_arguments"},
                    {"message","No command ran. The requested program takes no arguments for this invocation. Propose it again with an empty arguments array."}}}};
            const bool local=exe.starts_with("./")||(!workspace_prefix_.empty()&&exe.starts_with(workspace_prefix_));
            const auto found=builds_.find(relative(exe));
            if(single && test_and_example_ && file_changes_ && local && found!=builds_.end() &&
               !found->second.historical_change && !found->second.failed && !found->second.stale){
                program=exe;
                no_args=proposal.at("arguments").empty();
            }
            if(local && found!=builds_.end() && found->second.failed)
                return {{"executed",false},{"error",{{"code","build_failed"},
                    {"message","The compiler failed for this output. Rebuild successfully before testing. No command was launched."}}}};
            if(local && found!=builds_.end() && found->second.stale)
                return {{"executed",false},{"error",{{"code","rebuild_required"},
                    {"message","This executable predates a source edit. Rebuild it before testing. No command was launched."}}}};
        }
        const auto prior = failed_.find(id);
        Receipt* skip = nullptr;
        if (prior != failed_.end() && !prior->second.retry_available) skip = &prior->second;
        else if (check_ && check_->key==id && check_->program==program) skip=&check_->receipt;
        else if (success_ && success_->first == id &&
                 (recovering_success_ || (single && immediate_success_))) skip = &success_->second;
        if(auto once=no_retry_receipts_.find(id);once!=no_retry_receipts_.end()){
            auto& receipt=once->second;
            exit_=receipt.code;
            notice(receipt.operation,receipt.warned);
            ++skipped_;
            warned_=receipt.warned=true;
            return {{"skipped","duplicate_command"},{"executed",false},
                    {"previous_operation_id",receipt.operation},{"previous_exit_code",exit_},
                    {"message","Retry skipped as requested. Use the earlier output or read_command_output. Report the observed result."}};
        }
        if (skip) {
            exit_ = skip->code;
            notice(skip->operation,skip->warned);
            ++skipped_;
            warned_ = skip->warned = true;
            return {{"skipped","duplicate_command"},{"executed",false},
                    {"previous_operation_id",skip->operation},{"previous_exit_code",exit_},
                    {"message",exit_==0 ?
                        "The identical command already succeeded. Use its previous output. Report the result or continue with a different step." :
                        "The identical command returned a nonzero exit. Compare the earlier result with the expected behavior. Diagnose a mismatch or report the observed result."}};
        }

        if(check_ && check_->program!=program)check_.reset();
        immediate_success_=false;
        if(call.name!="read_file" && call.name!="list_files" && call.name!="search_files" &&
           call.name!="read_command_output"){
            success_.reset();
            recovering_success_=false;
        }
        warned_ = false;
        exit_ = 0;
        if (prior != failed_.end()) {
            prior->second.retry_available = false;
            prior->second.retried = true;
        }
        Json result = dispatch();
        if(call.name=="run_command" || call.name=="run_validation"){
            command_attempted_=true;
            latest_exit_.reset();
            latest_signal_.reset();
            failed_without_arguments_=false;
            shell_test_=false;
            build_driver_=false;
            latest_tests_.clear();
            latest_failed_tests_=0;
            incomplete_tests_.clear();
        }
        if (id.empty()) {
            if ((call.name=="edit_file" || call.name=="create_file") && write_receipt(result)){
                failed_.clear();
                if(!valid_revision(result))return result;
                invalidate_inputs(call,result,false);
                latest_tests_.clear();
                latest_failed_tests_=0;
                incomplete_tests_.clear();
                shell_test_=false;
                build_driver_=false;
                examples_.clear();
                ++file_changes_;
                exit_after_write_.reset();
            }
            return result;
        }
        const auto code = exit_code(result);
        if(scoped && (result.contains("skipped") || (result.contains("executed") && result["executed"]!=true)))
            return result;
        if(scoped && code){
            if(report_output_){
                last_report_id_=result["operation_id"].get<std::string>();
                report_output_=*code==0 && report_ids_.insert(last_report_id_).second &&
                    append_output(requested_[next_],result,stdout_report_);
            }
            ++next_;
        }
        if(!code || *code!=0)check_.reset();
        if (!code) return result;
        latest_exit_=*code;
        // A program can also explicitly exit 128+N. Require the actual
        // signal from the native wait status before attributing it.
        if(*code>128 && result.contains("termination_signal") && result.at("termination_signal").is_number_integer() &&
           result.at("termination_signal")==*code-128)
            latest_signal_=*code-128;
        if(*code==0){
            if(missing_program_hint(result))launch_warnings_.insert(id);
            else launch_warnings_.erase(id);
        }
        // A nonempty command key validates the literal argument array. Never
        // infer the invocation from untrusted stdout or usage examples.
        if(call.name=="run_command"){
            const auto args=Json::parse(call.arguments_json);
            const auto& argv=args.at("arguments");
            shell_test_=shell_test_script(args);
            failed_without_arguments_=*code!=0&&argv.empty();
            const auto& executable=args.at("executable").get_ref<const std::string&>();
            const auto name=std::string_view(executable).substr(executable.rfind('/')+1);
            record_example(executable,argv,result,*code);
            remember_build(name,argv,*code!=0);
            build_driver_=name=="make"||name=="gmake"||name=="ninja"||
                (name=="cmake"&&!argv.empty()&&argv.front()=="--build");
            if(build_driver_)build_excerpt_=*code==0?build_excerpt(result):BuildExcerpt{};
        }
        latest_tests_=test_summary(result);
        if(!latest_tests_.empty()){
            const auto& counts=result.at("reported_tests");
            latest_failed_tests_=counts.at("failed").get<int>();
            if(counts.value("cancelled",0)>0)
                incomplete_tests_="The runner reported cancelled tests. Verification is incomplete.";
            else if(counts.at("total")!=0&&counts.at("passed")==0&&!latest_failed_tests_)
                incomplete_tests_="No test passed or failed. All selected tests were skipped or marked todo.";
        }
        if(file_changes_)exit_after_write_=*code;
        ++finished_;
        Receipt receipt{result.at("operation_id").get<std::string>(),*code};
        if(no_args && *code==0)check_=Check{program,id,receipt};
        if(no_retry_){
            no_retry_receipts_.emplace(id,receipt);
            // Only an appended display flag on an observed CTest run.
            // Never drop arbitrary argv elements, filters or option values.
            if(call.name=="run_command" && !latest_tests_.empty() && result["reported_tests"].value("runner","")=="CTest"){
                auto args=Json::parse(call.arguments_json);
                const auto& exe=args["executable"].get_ref<const std::string&>();
                if(exe=="ctest" || exe.ends_with("/ctest")){
                    for(auto flag:{"-V","-VV","--verbose","--extra-verbose","--output-on-failure"}){
                        args["arguments"].push_back(flag);
                        no_retry_receipts_.emplace(call.name+args.dump(),receipt);
                        args["arguments"].erase(args["arguments"].end()-1);
                    }
                }
            }
        }
        if (*code!=0) {
            unresolved_.insert(id);
            saw_failure_ = true;
            receipt.retried = prior != failed_.end();
            failed_.insert_or_assign(id,std::move(receipt));
        } else {
            unresolved_.erase(id);
            failed_.erase(id);
            // A successful setup step may repair a failed build. Bound this
            // exception so alternating a failing test and a probe cannot loop.
            if (call.name=="run_command") {
                for (auto& [name, failure] : failed_)
                    if (!failure.retried) failure.retry_available = true;
                immediate_success_=single;
            }
            success_.emplace(id,std::move(receipt));
        }
        return result;
    }
};
}
