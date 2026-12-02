// Native yaml-cpp parser + real encrypted profile registry/xlang3 SQLite.
// Keys, catalogue identities and source YAML below are explicitly synthetic.
#include "agentflow/provider_yaml_config.hpp"
#include "agentflow/provider_profile_runtime.hpp"
#include "agentflow/xlang_sqlite.hpp"
#include "nlohmann/json.hpp"
#include <algorithm>
#include <barrier>
#include <filesystem>
#include <fstream>
#include <future>
#include <iostream>
#include <random>

using namespace agentflow;
namespace {
using Json=nlohmann::json;
const std::string claude_key="synthetic-yaml-claude-key-not-live";
const std::string openai_key="synthetic-yaml-openai-key-not-live";
const std::vector<std::string> allowed={"anthropic.messages","openai.responses","openai.chat","openrouter.chat"};
void require(bool value,const char* reason){if(!value)throw std::runtime_error(reason);}
template<class E,class F>void rejects(F call){try{call();}catch(const E&){return;}throw std::runtime_error("Expected native YAML/profile rejection did not occur");}
void reject_yaml(const std::string& source,std::optional<ProviderYamlErrorCode> code={}){
    try{parse_provider_yaml_config(source,allowed);}
    catch(const ProviderYamlError& error){require(std::string(error.what())=="Provider YAML configuration rejected","No YAML exception/scalar/key/path may enter diagnostics");if(code)require(error.code()==*code,"Expected fixed YAML error classification");return;}
    throw std::runtime_error("Expected bounded native YAML rejection did not occur");
}
SecretBytes secret(const std::string& value){return SecretBytes({reinterpret_cast<const std::uint8_t*>(value.data()),value.size()});}
bool same(const SecretBytes& actual,const std::string& value){const auto bytes=actual.view();return bytes.size()==value.size()&&std::equal(bytes.begin(),bytes.end(),value.begin(),[](std::uint8_t a,char b){return a==static_cast<unsigned char>(b);});}
const SavedProviderProfile& profile(const ProviderProfileSnapshot& state,const std::string& id){const auto found=std::find_if(state.profiles.begin(),state.profiles.end(),[&](const auto& item){return item.id==id;});if(found==state.profiles.end())throw std::runtime_error("Expected actual saved profile missing");return *found;}
std::vector<ProviderProfileRoute> policy(const std::string& origin){return {
    {"anthropic.messages","anthropic",origin+"/messages","server","fixture:yaml:anthropic",ProviderWire::anthropic_messages},
    {"openai.responses","openai",origin+"/responses","server","fixture:yaml:responses",ProviderWire::responses},
    {"openai.chat","openai",origin+"/chat/completions","server","fixture:yaml:chat",ProviderWire::chat_completions}};}
std::vector<ProviderProfileExecutionPolicy> runtime_policy(const std::string& origin){std::vector<ProviderProfileExecutionPolicy> result;for(const auto& route:policy(origin)){ChatProviderConfig provider;provider.endpoint=route.endpoint;provider.wire=route.wire;provider.tools=Capability::supported;provider.stream_usage=Capability::supported;provider.output_limit=Capability::supported;provider.deadline=std::chrono::seconds(5);provider.idle_timeout=std::chrono::seconds(3);result.push_back({route,provider,route.provider=="anthropic"?std::optional<ProviderCataloguePolicy>{{origin+"/claude-models",ProviderCatalogueFormat::anthropic}}:std::nullopt});}return result;}
ProviderProfileSnapshot apply(ProviderProfiles& profiles,const std::string& source,std::int64_t expected,
    ProviderProfiles::Validator each={},ProviderProfiles::Validator active={}){auto config=parse_provider_yaml_config(source,allowed);return profiles.save_config(std::move(config.profiles),std::move(config.active_profile),expected,std::move(each),std::move(active));}
std::string document(){return "# Explicit synthetic native YAML fixture.\nversion: 1\nactive_profile: claude\nprofiles:\n  claude:\n    route: anthropic.messages\n    api_key: \""+claude_key+"\"\n  openai:\n    route: openai.responses\n    api_key: '"+openai_key+"'\n    model: synthetic-openai-model\n";}
void pure_parser(const std::filesystem::path& root){
    auto parsed=parse_provider_yaml_config(document(),allowed);
    parsed=parse_provider_yaml_config("version: 1\nopenai_compatible: {base_url: 'http://127.0.0.1:19445/v1/', tools: unsupported, stream_usage: unsupported}\nprofiles: {cantorserve: {route: openai.compatible}}\n",allowed);
    require(parsed.openai_compatible&&parsed.openai_compatible->base_url=="http://127.0.0.1:19445/v1"&&parsed.openai_compatible->tools==Capability::unsupported&&parsed.openai_compatible->stream_usage==Capability::unsupported&&parsed.profiles[0].route_id=="openai.compatible","Trusted local configuration registers a normalized compatible endpoint without inventing capabilities");
    for(const auto& base:std::vector<std::string>{"https://serve.example.com/v1","http://localhost:19445/v1","http://[::1]:19445/v1"}){
        const auto value=parse_provider_yaml_config("version: 1\nopenai_compatible: {base_url: '"+base+"'}\nprofiles: {}\n",allowed);
        require(value.openai_compatible->tools==Capability::unknown&&value.openai_compatible->stream_usage==Capability::unknown,"A compatible endpoint alone cannot grant tool or usage capabilities");
    }
    for(const auto& base:std::vector<std::string>{"http://serve.example.com/v1","https://user:password@example.com/v1","https://example.com/v1?key=private","https://example.com/v1#fragment","file:///v1","https:///v1","http://127.0.0.1:0/v1","http://127.0.0.1:65536/v1","http://127.0.0.1:/v1","https://example.com\\v1"})
        reject_yaml("version: 1\nopenai_compatible: {base_url: '"+base+"'}\nprofiles: {}\n",ProviderYamlErrorCode::invalid_schema);
    reject_yaml("version: 1\nopenai_compatible: {base_url: 'https://example.com/v1', tools: invented}\nprofiles: {}\n",ProviderYamlErrorCode::invalid_schema);
    reject_yaml("version: 1\nprofiles: {cantorserve: {route: openai.compatible}}\n",ProviderYamlErrorCode::route_unavailable);
    parsed=parse_provider_yaml_config("version: 1\nopenai_compatible: {base_url: 'http://127.0.0.1:19446/v1', model: qwen3.5-2b-code-32k, tools: supported, stream_usage: supported}\nprofiles: {}\n",allowed);
    require(parsed.openai_compatible->model=="qwen3.5-2b-code-32k","Compatible declarations can bind capabilities to one exact qualified model");
    parsed=parse_provider_yaml_config("version: 1\nopenai_compatible: {base_url: 'http://127.0.0.1:19446/v1', tools: supported, stream_usage: supported, models: {qualified-local: {}, qualified-remote: {tools: unsupported}}}\nprofiles: {}\n",allowed);
    const auto qualified=compatible_model_policy(*parsed.openai_compatible);
    require(qualified&&qualified->models.size()==2&&qualified->models.at("qualified-local").tools==Capability::supported&&qualified->models.at("qualified-remote").tools==Capability::unsupported,"Exact per-model capabilities preserve independent qualification");
    const std::string limits_prefix="version: 1\nprofiles: {}\nopenai_compatible:\n  base_url: https://example.com/v1\n  model_input_limits: ";
    parsed=parse_provider_yaml_config(limits_prefix+"{fixture-small: 3072, fixture-wide: 32768}\n",allowed);
    require(parsed.openai_compatible&&parsed.openai_compatible->model_input_limits.size()==2&&!compatible_model_policy(*parsed.openai_compatible),"Trusted input limits preserve unrestricted model membership");
    ChatProviderConfig capacity;capacity.model_input_limits=parsed.openai_compatible->model_input_limits;
    capacity.model="fixture-small";require(capacity.max_input_tokens()==3072,"Exact small model input limit");
    capacity.model="fixture-wide";require(capacity.max_input_tokens()==32768,"Exact wide model input limit");
    capacity.model="Fixture-small";require(!capacity.max_input_tokens(),"Input limits are case-sensitive");
    capacity.model="fixture-unknown";require(!capacity.max_input_tokens(),"Unlisted models inherit no input limit");
    capacity.model="fixture-small";capacity.wire=ProviderWire::responses;
    require(!capacity.max_input_tokens(),"Chat input limits leave Responses capacity independent");
    for(const auto& value:std::vector<std::string>{"0","-1","4294967296","3072.0","'3072'","true","{}"})
        reject_yaml(limits_prefix+"{fixture-small: "+value+"}\n",ProviderYamlErrorCode::invalid_schema);
    reject_yaml(limits_prefix+"{fixture-small: 3072, fixture-small: 4096}\n",ProviderYamlErrorCode::duplicate_field);
    reject_yaml(limits_prefix+"{sk-private-key: 3072}\n",ProviderYamlErrorCode::invalid_schema);
    for(const auto& invalid:std::vector<std::string>{"models: {}","model: one, models: {two: {}}","models: {one: {tools: invented}}","provider_name: ''","provider_name: 'contains spaces'","models: {one: {endpoint: 'https://elsewhere.invalid'}}"})
        reject_yaml("version: 1\nopenai_compatible: {base_url: 'https://example.com/v1', "+invalid+"}\nprofiles: {}\n",ProviderYamlErrorCode::invalid_schema);
    reject_yaml("version: 1\nopenai_compatible: {base_url: 'https://example.com/v1', models: {one: {}, one: {}}}\nprofiles: {}\n",ProviderYamlErrorCode::duplicate_field);
    reject_yaml("version: 1\nopenai_compatible: {base_url: 'https://example.com/v1', models: {private-fixture-key: {}}}\nprofiles: {one: {route: openai.compatible, api_key: private-fixture-key}}\n",ProviderYamlErrorCode::invalid_schema);
    reject_yaml("version: 1\nopenai_compatible: {base_url: 'https://example.com/v1', model: ''}\nprofiles: {}\n",ProviderYamlErrorCode::invalid_schema);
    parsed=parse_provider_yaml_config(document(),allowed);
    require(parsed.profiles.size()==2&&parsed.active_profile=="claude"&&parsed.profiles[0].id=="claude"&&!parsed.profiles[0].model&&same(parsed.profiles[0].key,claude_key),"Genuine block YAML preserves a real key-only input without inventing a model");
    parsed=parse_provider_yaml_config("\xef\xbb\xbf"+document(),allowed);
    require(parsed.profiles.size()==2,"Native YAML reads valid UTF8 BOM and comments");
    parsed=parse_provider_yaml_config("version: 1\nprofiles: {claude: {route: anthropic.messages, api_key: \"\"}}\n",allowed);
    require(parsed.profiles.size()==1&&parsed.profiles[0].key.view().empty()&&!parsed.profiles[0].model,"Empty-key template is syntactically valid but does not grant enrollment");
    parsed=parse_provider_yaml_config("version: 1\nprofiles: {openrouter: {route: openrouter.chat, api_key: synthetic-openrouter-key-not-live}}\n",allowed);
    require(parsed.profiles.size()==1&&parsed.profiles[0].id=="openrouter"&&parsed.profiles[0].route_id=="openrouter.chat"&&same(parsed.profiles[0].key,"synthetic-openrouter-key-not-live"),"OpenRouter can be configured through the same native provider YAML profile contract");
    parsed=parse_provider_yaml_config("version: 1\nprofiles: {\"clau\\u0064e\": {route: anthropic.messages, api_key: 'synthetic-flow-key'}}\n",allowed);
    require(parsed.profiles[0].id=="claude"&&same(parsed.profiles[0].key,"synthetic-flow-key"),"Native quoted/flow YAML decoding is real parser behavior");
    const auto synthetic_file=root/"synthetic-providers.yaml";
    {std::ofstream file(synthetic_file,std::ios::binary);file<<document();require(static_cast<bool>(file),"Synthetic fixture file write failed");}
    parsed=read_provider_yaml_config(synthetic_file,allowed);
    require(parsed.profiles.size()==2&&same(parsed.profiles[0].key,claude_key),"Native bounded file import reads only the owned synthetic file");
    rejects<ProviderYamlError>([&]{read_provider_yaml_config(std::filesystem::path("relative-fixture.yaml"),allowed);});
    rejects<ProviderYamlError>([&]{read_provider_yaml_config(root/"absent-fixture.yaml",allowed);});
    for(const auto& source:std::vector<std::string>{
        "version: 1\nversion: 1\nprofiles: {}\n",
        "version: 1\nprofiles: {claude: {route: anthropic.messages, route: anthropic.messages}}\n",
        "version: 1\nprofiles: {claude: {route: anthropic.messages}, \"clau\\u0064e\": {route: anthropic.messages}}\n"})reject_yaml(source,ProviderYamlErrorCode::duplicate_field);
    for(const auto& source:std::vector<std::string>{
        "version: 1\nprofiles: &profiles {}\n", "version: 1\nprofiles: *missing\n",
        "version: 1\nprofiles: !private {}\n", "version: 1\nprofiles: []\n",
        "version: 1\nprofiles: {}\n---\nversion: 1\nprofiles: {}\n",
        "version: 1\nprofiles: {claude: {route: anthropic.messages, api_key: !!int 12345}}\n",
        "version: 1\nprofiles: {claude: {route: anthropic.messages, api_key: null}}\n",
        "version: 1\nprofiles: {claude: {route: anthropic.messages, api_key: \"private malformed key}}\n"})reject_yaml(source);
    for(const auto& source:std::vector<std::string>{
        "version: 2\nprofiles: {}\n", "version: '1'\nprofiles: {}\n", "profiles: {}\n",
        "version: 1\nprofiles: {}\nendpoint: https://unapproved.invalid\n",
        "version: 1\nprofiles: {claude: {route: anthropic.messages, endpoint: https://unapproved.invalid}}\n",
        "version: 1\nprofiles: {claude: {route: anthropic.messages, models: [fake]}}\n",
        "version: 1\nprofiles: {claude: {route: anthropic.messages, model: \"\"}}\n",
        "version: 1\nprofiles: {claude: {route: anthropic.messages}}\nactive_profile: {}\n",
        "version: 1\nprofiles: {claude: {route: anthropic.messages, api_key: 'contains spaces'}}\n"})reject_yaml(source);
    reject_yaml("version: 1\nprofiles: {claude: {route: unapproved.route}}\n",ProviderYamlErrorCode::route_unavailable);
    reject_yaml(std::string("version: 1\nprofiles: {}\n#")+std::string("\xc0\xaf",2),ProviderYamlErrorCode::invalid_utf8);
    reject_yaml(std::string("version: 1\nprofiles: {}\n#")+std::string("\xed\xa0\x80",3),ProviderYamlErrorCode::invalid_utf8);
    reject_yaml(std::string("version: 1\nprofiles: {}\n#")+std::string(1,'\0'),ProviderYamlErrorCode::invalid_utf8);
    const std::string prefix="version: 1\nprofiles: {}\n#";
    parsed=parse_provider_yaml_config(prefix+std::string(256*1024-prefix.size(),'c'),allowed);require(parsed.profiles.empty(),"Exact bounded file-size YAML remains valid");
    reject_yaml(prefix+std::string(256*1024-prefix.size()+1,'c'),ProviderYamlErrorCode::exceeds_limits);
    parsed=parse_provider_yaml_config("version: 1\nprofiles: {claude: {route: anthropic.messages, api_key: '"+std::string(32768,'A')+"'}}",allowed);require(parsed.profiles[0].key.view().size()==32768,"Exact native scalar/key boundary is supported");
    reject_yaml("version: 1\nprofiles: {claude: {route: anthropic.messages, api_key: '"+std::string(32769,'A')+"'}}",ProviderYamlErrorCode::exceeds_limits);
    std::string profiles32="version: 1\nprofiles:\n";for(int i=0;i<32;++i)profiles32+="  p"+std::to_string(i)+": {route: anthropic.messages}\n";
    require(parse_provider_yaml_config(profiles32,allowed).profiles.size()==32,"Exact 32 native profile bound is supported");reject_yaml(profiles32+"  p32: {route: anthropic.messages}\n",ProviderYamlErrorCode::invalid_schema);
    std::string depth="version: 1\nprofiles: ";for(int i=0;i<12;++i)depth+="{nested: ";depth+="{}";for(int i=0;i<12;++i)depth+="}";reject_yaml(depth,ProviderYamlErrorCode::exceeds_limits);
    std::string many_nodes="version: 1\nprofiles: {}\n";for(int i=0;i<260;++i)many_nodes+="field"+std::to_string(i)+": value\n";reject_yaml(many_nodes,ProviderYamlErrorCode::exceeds_limits);
}
void registry(const std::filesystem::path& root,const std::vector<std::string>& imports,const std::string& origin){
    {
        PersistenceService store((root/"compatible-route.sqlite").string(),imports);
        ProviderProfileRoute route{"openai.compatible","openai-compatible",origin+"/chat/completions","server","fixture:yaml:compatible",ProviderWire::chat_completions};
        ChatProviderConfig provider;provider.endpoint=route.endpoint;provider.tools=Capability::unsupported;
        ProviderProfileRuntime runtime(store,{},{{route,provider,ProviderCataloguePolicy{origin+"/models",ProviderCatalogueFormat::openai}}});
        const auto file=root/"compatible-route.yaml";
        const auto write=[&](const std::string& base,const std::string& tools){std::ofstream output(file);output<<"version: 1\nopenai_compatible: {base_url: '"<<base<<"', tools: "<<tools<<"}\nprofiles: {cantorserve: {route: openai.compatible, api_key: synthetic-compatible-key}}\nactive_profile: cantorserve\n";};
        write(origin,"unsupported");const auto saved=runtime.import_yaml_configuration(file,0);
        require(saved.active=="cantorserve"&&saved.profiles.size()==1&&saved.profiles[0].model.empty(),"Compatible native startup encrypts a key-only profile without inventing a selected model");
        const auto original=store.information("native-provider-profiles","registry").get();
        write(origin+"/changed","unsupported");rejects<Conflict>([&]{runtime.import_yaml_configuration(file,saved.revision);});
        write(origin,"supported");rejects<Conflict>([&]{runtime.import_yaml_configuration(file,saved.revision);});
        {std::ofstream output(file);output<<"version: 1\nopenai_compatible: {base_url: '"<<origin<<"', tools: unsupported, model: unqualified}\nprofiles: {}\n";}
        rejects<Conflict>([&]{runtime.import_yaml_configuration(file,saved.revision);});
        {std::ofstream output(file);output<<"version: 1\nopenai_compatible: {base_url: '"<<origin<<"', tools: unsupported, model_input_limits: {fixture-small: 3072}}\nprofiles: {}\n";}
        rejects<Conflict>([&]{runtime.import_yaml_configuration(file,saved.revision);});
        require(store.information("native-provider-profiles","registry").get()==original&&store.credentials("server").get().size()==1,"Endpoint, capacity or capability edits cannot redirect saved credentials or partially mutate a running generation");
    }
    {
        PersistenceService store((root/"branded-compatible.sqlite").string(),imports);
        const std::string source="version: 1\nopenai_compatible: {base_url: '"+origin+"', tools: supported, stream_usage: supported, models: {qualified-local: {}, qualified-remote: {}}}\nprofiles: {cantorserve: {route: openai.compatible, api_key: synthetic-branded-key, model: qualified-local}}\nactive_profile: cantorserve\n";
        const auto configuration=parse_provider_yaml_config(source,allowed);
        ProviderProfileRoute route{"openai.compatible","openai-compatible",origin+"/chat/completions","server","fixture:yaml:branded",ProviderWire::chat_completions};
        ChatProviderConfig provider;provider.endpoint=route.endpoint;provider.tools=Capability::supported;provider.stream_usage=Capability::supported;
        ProviderProfileExecutionPolicy policy{route,provider,ProviderCataloguePolicy{origin+"/models",ProviderCatalogueFormat::openai}};
        policy.model_capabilities=compatible_model_policy(*configuration.openai_compatible);
        ProviderProfileRuntime runtime(store,{}, {policy});
        const auto file=root/"branded-compatible.yaml";
        {std::ofstream output(file);output<<source;}
        const auto saved=runtime.import_yaml_configuration(file,0);
        require(runtime.profile_routes().back().provider=="openai-compatible"&&runtime.configuration().profiles.back().provider=="openai-compatible","Adding models preserves the existing provider and saved credential identity");
        const auto discovered=runtime.discover_models("cantorserve","openai.compatible",secret(""),saved.revision);
        require(discovered==std::vector<std::string>{"qualified-local","qualified-remote"},"Actual catalogue discovery admits both qualified models and filters the unqualified entry");
        const auto original=store.information("native-provider-profiles","registry").get();
        for(const bool add_model: {false,true}){
            auto update=source;
            const auto original_models=std::string("qualified-remote: {}");
            update.replace(update.find(original_models),original_models.size(),add_model?"qualified-remote: {}, qualified-third: {}":"qualified-remote: {tools: unsupported}");
            {std::ofstream output(file);output<<update;}
            rejects<Conflict>([&]{runtime.import_yaml_configuration(file,saved.revision);});
        }
        require(store.information("native-provider-profiles","registry").get()==original&&runtime.configuration().active=="cantorserve","Changing live model membership or capabilities cannot alter active selection or credentials");
    }
    const auto database=(root/"provider-yaml.sqlite").string();ProviderProfileSnapshot saved;
    {
        PersistenceService store(database,imports);ProviderProfiles profiles(store,policy(origin));
        std::size_t each=0,prepared=0;
        saved=apply(profiles,document(),0,[&](const auto& value,const auto& route){++each;auto owned=store.resolve_credential(route.credential_scope,value.credential_id,route.credential_purpose).get();require(same(owned,value.id=="claude"?claude_key:openai_key),"Each native candidate already owns an encrypted key before validation");},[&](const auto& value,const auto&){++prepared;require(value.id=="claude"&&value.model.empty(),"Only final active key-only candidate is prepared");});
        require(saved.revision==1&&saved.active=="claude"&&saved.profiles.size()==2&&profile(saved,"claude").model.empty()&&each==2&&prepared==1,"Entire native document publishes once with an honest key-only active profile");
        const auto source=store.information("native-provider-profiles","registry").get();require(source.find(claude_key)==std::string::npos&&source.find(openai_key)==std::string::npos,"Registry metadata never contains plaintext YAML keys");
        const auto credential_count=store.credentials("server").get().size();
        require(credential_count==2&&same(profiles.credential("claude"),claude_key),"Key-only native profile is genuinely encrypted and independently resolvable");
        auto unchanged=apply(profiles,document(),1);
        require(unchanged.revision==1&&profile(unchanged,"claude").revision==1&&profile(unchanged,"claude").credential_id==profile(saved,"claude").credential_id&&store.credentials("server").get().size()==2,"Identical startup config cannot rotate credential/profile/registry revisions");
        {
            auto config=parse_provider_yaml_config(document(),allowed);bool guarded=false,prepared_again=false;
            unchanged=profiles.save_config(std::move(config.profiles),std::move(config.active_profile),1,{},
                [&](const auto&,const auto&){prepared_again=true;},[&]{guarded=true;throw Conflict("Synthetic busy owner");});
            require(!guarded&&!prepared_again&&unchanged.revision==1,
                "Identical config verifies CAS without entering a mutation guard or preparing an execution service");
            config=parse_provider_yaml_config("version: 1\nprofiles: {claude: {route: anthropic.messages, api_key: synthetic-guarded-new-key}}\n",allowed);
            rejects<Conflict>([&]{profiles.save_config(std::move(config.profiles),std::move(config.active_profile),1,{},
                [&](const auto&,const auto&){prepared_again=true;},[&]{guarded=true;throw Conflict("Synthetic busy owner");});});
            require(guarded&&!prepared_again&&store.credentials("server").get().size()==credential_count&&
                store.information("native-provider-profiles","registry").get()==source,
                "A semantic-change guard runs before any credential publication or execution-service preparation");
        }
        unchanged=apply(profiles,"version: 1\nprofiles: {claude: {route: anthropic.messages}, openai: {route: openai.responses, api_key: \"\"}}\n",1);
        require(unchanged.revision==1&&profile(unchanged,"openai").model=="synthetic-openai-model"&&store.information("native-provider-profiles","registry").get()==source,"Missing model and empty/omitted key reuse exact existing choices/references");
        rejects<std::invalid_argument>([&]{profiles.save("public-key-only","anthropic.messages","",secret(claude_key),1);});
        rejects<std::invalid_argument>([&]{apply(profiles,"version: 1\nprofiles: {new: {route: anthropic.messages, api_key: \"\"}}",1);});
        rejects<NotFound>([&]{apply(profiles,"version: 1\nactive_profile: absent\nprofiles: {claude: {route: anthropic.messages, api_key: synthetic-unpublished-key}}",1);});
        require(store.credentials("server").get().size()==credential_count,"Unknown final active selection is checked before any candidate encryption");
        // Semantically valid YAML, bad SECOND native provider-family mutation.
        rejects<std::invalid_argument>([&]{apply(profiles,"version: 1\nprofiles: {new: {route: openai.responses, api_key: synthetic-new-key}, claude: {route: openai.chat, api_key: synthetic-changed-family-key}}",1);});
        require(store.information("native-provider-profiles","registry").get()==source&&store.credentials("server").get().size()==credential_count&&same(profiles.credential("claude"),claude_key),"Bad second profile cannot publish first candidate or write credentials before complete semantic validation");
        rejects<std::invalid_argument>([&]{apply(profiles,"version: 1\nprofiles: {claude: {route: anthropic.messages, api_key: synthetic-new-claude}, new: {route: openai.responses, api_key: synthetic-new-openai}}",1,[&](const auto& value,const auto&){if(value.id=="new")throw std::invalid_argument("Synthetic second static validation refusal");});});
        require(store.information("native-provider-profiles","registry").get()==source&&same(profiles.credential("claude"),claude_key),"Second candidate validator failure leaves only unreferenced encrypted candidates; no active ref or registry publication");
        {XlangSqlite inject(database,imports);inject.execute("CREATE TRIGGER injected_yaml_registry BEFORE UPDATE ON information WHEN NEW.category='native-provider-profiles' BEGIN SELECT RAISE(ABORT,'synthetic YAML CAS publication fault'); END");}
        rejects<DatabaseError>([&]{apply(profiles,"version: 1\nactive_profile: openai\nprofiles: {claude: {route: anthropic.messages, api_key: synthetic-fault-key}}",1);});
        require(store.information("native-provider-profiles","registry").get()==source&&profiles.snapshot().active=="claude"&&same(profiles.credential("claude"),claude_key),"Actual SQLite publication fault preserves committed active credential and registry");
        {XlangSqlite inject(database,imports);inject.execute("DROP TRIGGER injected_yaml_registry");const auto rows=inject.execute("SELECT ciphertext FROM credentials WHERE id=?",{profile(saved,"claude").credential_id}).rows;require(rows.size()==1&&std::holds_alternative<SqlBytes>(rows[0][0]),"Real encrypted key-only storage must hold a ciphertext BLOB");const auto& blob=std::get<SqlBytes>(rows[0][0]);require(std::search(blob.begin(),blob.end(),claude_key.begin(),claude_key.end())==blob.end(),"Actual stored credential cannot be plaintext YAML bytes");}
        rejects<Conflict>([&]{apply(profiles,document(),0);});
        store.close();
    }
    {
        PersistenceService store(database,imports);ProviderProfiles profiles(store,policy(origin));
        const auto restored=profiles.snapshot();require(restored.revision==1&&profile(restored,"claude").model.empty()&&profile(restored,"claude").credential_id==profile(saved,"claude").credential_id&&same(profiles.credential("claude"),claude_key),"Restart preserves actual encrypted key-only profile/reference without rotation");
        AgentSettings base;ProviderProfileRuntime runtime(store,base,runtime_policy(origin),1,8);
        require(runtime.available()&&runtime.models().empty()&&runtime.configuration().active=="claude","Key-only active runtime retains its authenticated route without publishing a fictional model");
        auto discovered=runtime.discover_models("claude","anthropic.messages",secret(""),1);
        require(discovered==std::vector<std::string>{"claude-synthetic-a","claude-synthetic-b"},"Existing native catalogue can use the actual encrypted key-only profile");
        require(profile(profiles.snapshot(),"claude").model.empty(),"Discovery does not secretly select or invent a model");
        const auto selected=runtime.save_profile("claude","anthropic.messages",discovered[0],secret(""),1,true);
        require(selected.revision==2&&runtime.available()&&runtime.models()==std::vector<std::string>{discovered[0]},"Public native model selection can complete the genuinely stored key-only configuration");
        auto again=apply(profiles,document(),2);
        require(again.revision==2&&profile(again,"claude").model==discovered[0],"YAML without model preserves the later GUI/API-selected model instead of resetting it");
    }
    {
        PersistenceService store((root/"yaml-selection-only.sqlite").string(),imports);ProviderProfiles profiles(store,policy(origin));
        const auto first=apply(profiles,document(),0);const auto credential_count=store.credentials("server").get().size();std::size_t prepared=0;
        auto selected=profiles.save_config({},std::string("openai"),1,{},[&](const auto& value,const auto&){++prepared;require(value.id=="openai","Selection-only import prepares exactly its merged existing profile");});
        require(selected.revision==2&&selected.active=="openai"&&selected.profiles.size()==2&&prepared==1&&profile(selected,"claude").credential_id==profile(first,"claude").credential_id&&store.credentials("server").get().size()==credential_count,"Empty supplied batch plus explicit existing selection publishes once without key rotation");
        selected=profiles.save_config({},std::string("openai"),2);
        require(selected.revision==2&&store.credentials("server").get().size()==credential_count,"Identical selection-only document rechecks CAS without increment or encryption");
        rejects<NotFound>([&]{profiles.save_config({},std::string("absent"),2);});
        rejects<std::invalid_argument>([&]{profiles.save_config({},std::nullopt,2);});
        rejects<Conflict>([&]{profiles.save_config({},std::string("claude"),1);});
        require(profiles.snapshot().revision==2&&profiles.snapshot().active=="openai","Bad empty-batch selection cannot mutate actual merged registry");
    }
    {
        const auto database=(root/"yaml-file-selection.sqlite").string();
        const auto from_file=[&](ProviderProfiles& profiles,std::optional<std::string> active,std::int64_t expected,
            ProviderProfiles::Validator prepare={},std::function<void()> guard={}){
            return profiles.save_config({},std::move(active),expected,{},std::move(prepare),std::move(guard),ProviderConfigSelection::file_default);
        };
        {
            PersistenceService store(database,imports);ProviderProfiles profiles(store,policy(origin));
            auto config=parse_provider_yaml_config(document(),allowed);
            const auto initialized=profiles.save_config(std::move(config.profiles),std::move(config.active_profile),0,{},{},{},ProviderConfigSelection::file_default);
            require(initialized.revision==1&&initialized.active=="claude","A fresh registry applies the file default");
            profiles.select("openai",1);const auto source=store.information("native-provider-profiles","registry").get();
            bool prepared=false,guarded=false;
            auto repeated=from_file(profiles,"claude",2,[&](const auto&,const auto&){prepared=true;},[&]{guarded=true;throw Conflict("Synthetic busy owner");});
            require(repeated.active=="openai"&&repeated.revision==2&&!prepared&&!guarded&&store.information("native-provider-profiles","registry").get()==source,
                "Unchanged file default preserves the later user selection without service preparation or registry writes");
        }
        {
            PersistenceService store(database,imports);ProviderProfiles profiles(store,policy(origin));
            auto repeated=from_file(profiles,"claude",2);require(repeated.active=="openai"&&repeated.revision==2,"File selection provenance survives native SQLite reopen");
            repeated=from_file(profiles,"openai",2);require(repeated.active=="openai"&&repeated.revision==2,"Changing the file to the already selected provider records provenance without rotating keys/revisions");
            profiles.select("claude",2);repeated=from_file(profiles,"openai",3);
            require(repeated.active=="claude"&&repeated.revision==3,"A later user selection wins against another repeated file attachment");
            from_file(profiles,"claude",3);const auto source=store.information("native-provider-profiles","registry").get();
            rejects<Conflict>([&]{from_file(profiles,"openai",3,{},[]{throw Conflict("Synthetic busy owner");});});
            require(store.information("native-provider-profiles","registry").get()==source,"Busy selection change cannot publish its file marker");
            {XlangSqlite inject(database,imports);inject.execute("CREATE TRIGGER reject_file_selection BEFORE UPDATE ON information WHEN NEW.category='native-provider-profiles' BEGIN SELECT RAISE(ABORT,'synthetic file selection publication failure'); END");}
            rejects<DatabaseError>([&]{from_file(profiles,"openai",3);});
            require(store.information("native-provider-profiles","registry").get()==source&&profiles.snapshot().active=="claude","Actual SQL failure rolls back file provenance and active selection together");
            {XlangSqlite inject(database,imports);inject.execute("DROP TRIGGER reject_file_selection");}
            std::size_t prepared=0;
            repeated=from_file(profiles,"openai",3,[&](const auto& selected,const auto&){++prepared;require(selected.id=="openai","Changed file prepares its actual selected provider");});
            require(repeated.active=="openai"&&repeated.revision==4&&prepared==1,"A deliberate changed file default applies once after failed publication");
            from_file(profiles,std::nullopt,4);profiles.select("claude",4);
            repeated=from_file(profiles,"openai",5);require(repeated.active=="openai"&&repeated.revision==6,"Removing then restoring a file directive is an explicit file change");
            rejects<NotFound>([&]{from_file(profiles,"absent",6);});rejects<Conflict>([&]{from_file(profiles,"openai",5);});
            require(profiles.snapshot().revision==6&&store.credentials("server").get().size()==2,"File selection operations never rotate credentials or weaken the expected revision");
        }
        // First attaching a file records its default without discarding a user choice.
        PersistenceService store((root/"yaml-existing-selection.sqlite").string(),imports);ProviderProfiles profiles(store,policy(origin));
        apply(profiles,document(),0);profiles.select("openai",1);
        require(from_file(profiles,"claude",2).active=="openai"&&profiles.snapshot().revision==2,"First file observation preserves an existing user-selected provider");
    }
    {
        PersistenceService store((root/"yaml-runtime-import.sqlite").string(),imports);AgentSettings base;ProviderProfileRuntime runtime(store,base,runtime_policy(origin),1,8);
        const auto file=root/"synthetic-runtime-providers.yaml";auto write=[&](const std::string& raw){std::ofstream stream(file,std::ios::binary|std::ios::trunc);stream<<raw;require(static_cast<bool>(stream),"Owned synthetic runtime YAML write failed");};
        write("version: 1\nprofiles: {claude: {route: anthropic.messages, api_key: \"\"}}\n");
        auto observed=runtime.import_yaml_configuration(file,0);
        require(observed.revision==0&&observed.active.empty()&&observed.profiles.empty()&&!runtime.available()&&store.credentials("server").get().empty(),"Real startup importer keeps a fresh empty template unconfigured without fake key/model/active selection");
        write(document());observed=runtime.import_yaml_configuration(file,0);
        require(observed.revision==1&&observed.active=="claude"&&observed.profiles.size()==2&&observed.profiles[0].model.empty()&&runtime.available()&&runtime.models().empty(),"Real startup importer retains the authenticated key-only route without inferring or publishing a model");
        const auto registry_bytes=store.information("native-provider-profiles","registry").get();const auto credentials=store.credentials("server").get().size();
        observed=runtime.import_yaml_configuration(file,1);
        require(observed.revision==1&&store.information("native-provider-profiles","registry").get()==registry_bytes&&store.credentials("server").get().size()==credentials,"Real repeated startup import cannot rotate encrypted references/revisions");
        write("version: 1\nactive_profile: openai\nprofiles: {new_placeholder: {route: anthropic.messages, api_key: \"\"}}\n");
        observed=runtime.import_yaml_configuration(file,1);
        require(observed.revision==2&&observed.active=="openai"&&observed.profiles.size()==2&&runtime.available()&&runtime.models()==std::vector<std::string>{"synthetic-openai-model"}&&store.credentials("server").get().size()==credentials,"Filtered zero-entry document may select a real existing executable profile without enrollment or provider inference");
        const auto selected_bytes=store.information("native-provider-profiles","registry").get();
        write("version: 1\nprofiles: {new: {route: openai.responses, api_key: synthetic-unpublished-key}, claude: {route: openai.chat, api_key: synthetic-bad-family-key}}\n");
        rejects<std::invalid_argument>([&]{runtime.import_yaml_configuration(file,2);});
        require(runtime.configuration().revision==2&&runtime.configuration().active=="openai"&&runtime.available()&&store.information("native-provider-profiles","registry").get()==selected_bytes&&store.credentials("server").get().size()==credentials,"Bad second runtime profile preserves actual service/registry/key references before encryption/publication");
    }
    {
        PersistenceService store((root/"yaml-race.sqlite").string(),imports);ProviderProfiles left(store,policy(origin)),right(store,policy(origin));
        apply(left,"version: 1\nprofiles: {claude: {route: anthropic.messages, api_key: '"+claude_key+"'}}",0);
        std::barrier admitted(2);
        auto writer=[&](ProviderProfiles& registry,const std::string& id){try{return apply(registry,"version: 1\nprofiles: {"+id+": {route: openai.responses, api_key: '"+openai_key+"'}}",1,[&](const auto&,const auto&){admitted.arrive_and_wait();}).revision==2;}catch(const Conflict&){return false;}};
        auto a=std::async(std::launch::async,[&]{return writer(left,"left");}),b=std::async(std::launch::async,[&]{return writer(right,"right");});
        require(static_cast<int>(a.get())+static_cast<int>(b.get())==1&&left.snapshot().revision==2&&left.snapshot().profiles.size()==2,"Two whole-document publishers have exactly one registry CAS winner");
    }
    {
        PersistenceService store((root/"yaml-max-revision.sqlite").string(),imports);ProviderProfiles profiles(store,policy(origin));
        store.put_credential("server","max-fixture-key","fixture:yaml:anthropic","Synthetic migration revision boundary",secret(claude_key),0).get();
        profiles.import_existing("claude","anthropic.messages","","max-fixture-key",9007199254740991);
        const auto unchanged=apply(profiles,"version: 1\nprofiles: {claude: {route: anthropic.messages, api_key: '"+claude_key+"'}}",9007199254740991);
        require(unchanged.revision==9007199254740991&&profile(unchanged,"claude").credential_id=="max-fixture-key","Exact maximum revision still permits idempotent config CAS without increment/rotation");
        rejects<Conflict>([&]{apply(profiles,"version: 1\nprofiles: {new: {route: openai.responses, api_key: '"+openai_key+"'}}",9007199254740991);});
        require(store.credentials("server").get().size()==1,"Exhausted changed document cannot encrypt candidates or publish overflow");
    }
}
}
int main(int argc,char** argv){if(argc!=5)return 2;try{const std::filesystem::path root=argv[1];const std::vector<std::string> imports={argv[2],argv[3]};pure_parser(root);registry(root,imports,argv[4]);std::cout<<"Native provider YAML contract passed genuine bounded YAML syntax, value-free rejects, atomic full-document candidate/CAS publication, encrypted key-only profile/restart, unchanged configuration idempotency and existing native catalogue/model-selection integration. YAML/key/catalogue replies are synthetic; no provider inference/live startup file was tested.\n";return 0;}catch(const std::exception& error){try{std::ofstream private_log(std::filesystem::u8path(argv[1])/"native-yaml-fixture-failure-private.log",std::ios::binary);private_log<<error.what();}catch(...){}std::cerr<<"Native synthetic provider YAML contract failed; private diagnostics retained, no source/key/parser exception is printed.\n";return 1;}}
