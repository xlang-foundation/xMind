#include "agentflow/agent_authority.hpp"
#include "agentflow/agent_runner.hpp"
#include <algorithm>
#include <iostream>
#include <stdexcept>

using namespace agentflow;
namespace {
void require(bool value,const char* message){if(!value)throw std::runtime_error(message);}
template<class Action>void rejected(Action action){try{action();}catch(const std::invalid_argument&){return;}throw std::runtime_error("Invalid authority binding was accepted");}
template<class Action>void metadata_rejected(Action action){try{action();}catch(const Conflict&){return;}throw std::runtime_error("Invalid credential metadata selection was accepted");}
AgentSettings settings(){
    AgentSettings value;value.workspace="D:/synthetic/workspace";
    value.provider={"https://provider.example.test/v1/responses","synthetic-model"};
    value.provider.wire=ProviderWire::responses;value.provider.tools=Capability::supported;
    value.credential=CredentialReference{"synthetic","provider","provider:synthetic"};
    value.provider_identity=ProviderExecutionIdentity{"synthetic-profile","synthetic-route","synthetic-provider",3};
    value.instructions="Synthetic backend instructions";
    value.instruction_policy.instructions="Synthetic policy with no persisted revision";
    value.approved_edits=true;value.delegation=AgentDelegationPolicy{};
    value.process_profiles.push_back({"synthetic-process","C:/synthetic/tool.exe",1,{"verify"},std::chrono::milliseconds(5000),"synthetic-executable-object"});
    value.mcp_servers.push_back({"synthetic-peer","C:/synthetic/peer.exe","D:/synthetic/workspace",1,true,{"--synthetic"},{{"PEER_KEY","synthetic","peer"}}});
    return value;
}
std::vector<AgentAuthorityCredentialVersion> versions(const AgentSettings& value){
    return {{value.credential->scope,value.credential->id,value.credential->purpose,3},
        {"synthetic","peer",mcp_credential_purpose(value.mcp_servers.front(),value.mcp_servers.front().credentials.front().name),7}};
}
std::string identity(const AgentSettings& value,const std::vector<AgentAuthorityCredentialVersion>& credentials){
    return agent_authority_identity(value,value.provider.model,"synthetic-workspace-object",credentials);
}
}
int main(){try{
    const auto base=settings();const auto metadata=versions(base);const auto bound=identity(base,metadata);
    {
        auto http=base;auto& peer=http.mcp_servers.front();peer.executable.clear();peer.working_directory.clear();peer.arguments.clear();peer.credentials.clear();peer.transport="http";peer.endpoint="https://fixture.example.test/mcp";peer.bearer=McpBearerCredential{"server","http-fixture"};
        const auto versions=[&](const AgentSettings& value){return std::vector<AgentAuthorityCredentialVersion>{{value.credential->scope,value.credential->id,value.credential->purpose,3},{"server",value.mcp_servers.front().bearer->id,mcp_credential_purpose(value.mcp_servers.front(),"BEARER"),7}};};
        const auto selected=identity(http,versions(http));require(selected!=bound,"HTTP transport and credential reference must change private authority");
        auto changed=http;changed.mcp_servers.front().endpoint="https://other.example.test/mcp";require(identity(changed,versions(changed))!=selected,"HTTP destination must bind authority and credential purpose");
        changed=http;changed.mcp_servers.front().bearer->id="other-key";require(identity(changed,versions(changed))!=selected,"HTTP credential account reference must bind authority");
        auto rotated=versions(http);rotated.back().revision++;require(identity(http,rotated)!=selected,"HTTP credential rotation must change authority");
        changed=http;changed.mcp_servers.front().arguments.push_back("ambiguous-process");rejected([&]{identity(changed,versions(changed));});
        changed=http;changed.mcp_servers.front().endpoint="http://remote.example.test/mcp";rejected([&]{identity(changed,versions(changed));});
    }
    require(bound.size()==64&&bound.find_first_not_of("0123456789abcdef")==std::string::npos,"Invalid private authority digest");
    {
        auto oauth=base;auto& peer=oauth.mcp_servers.front();peer.executable.clear();peer.working_directory.clear();peer.arguments.clear();peer.credentials.clear();peer.transport="http";peer.endpoint="https://resource.example.test/mcp";peer.oauth=McpOAuthCredential{"server","oauth-account-grant","https://issuer.example.test/tenant","synthetic-public-client"};
        const auto versions=[&](const AgentSettings& value){return std::vector<AgentAuthorityCredentialVersion>{{value.credential->scope,value.credential->id,value.credential->purpose,3},{"server",value.mcp_servers.front().oauth->id,mcp_credential_purpose(value.mcp_servers.front(),"OAUTH"),7}};};
        const auto selected=identity(oauth,versions(oauth));auto rotated=versions(oauth);rotated.back().revision++;require(identity(oauth,rotated)!=selected,"OAuth grant rotation must change admitted authority");
        auto changed=oauth;changed.mcp_servers.front().oauth->client_id+="-other";require(identity(changed,versions(changed))!=selected,"OAuth public client must bind credential purpose and authority");
        changed=oauth;changed.mcp_servers.front().oauth->issuer+="/other";require(identity(changed,versions(changed))!=selected,"OAuth selected issuer must bind authority");
        changed=oauth;changed.mcp_servers.front().oauth->id+="-other";require(identity(changed,versions(changed))!=selected,"OAuth account credential reference must bind authority");
        changed=oauth;changed.mcp_servers.front().oauth->callback.path="/oauth2redirect/registered-client";require(identity(changed,versions(changed))!=selected,"OAuth registered callback path must bind authority");
        changed=oauth;changed.mcp_servers.front().oauth->callback.port=43210;require(identity(changed,versions(changed))!=selected,"OAuth registered callback port must bind authority");
        changed=oauth;changed.mcp_servers.front().bearer=McpBearerCredential{"server","ambiguous"};rejected([&]{identity(changed,versions(changed));});
    }
    require(agent_authority_identity(base,"","synthetic-workspace-object",metadata)==bound,"Default model admission changed authority");
    auto alternative=base;alternative.selectable_models.push_back("synthetic-alternate");
    require(agent_authority_identity(alternative,"synthetic-alternate","synthetic-workspace-object",metadata)!=identity(alternative,metadata),"Selected alternate model was not bound");
    auto profile_selected=base;profile_selected.selectable_models.clear();
    require(context_authority_identity(profile_selected,"session-selected-profile-model","synthetic-workspace-object",metadata)!=
        context_authority_identity(profile_selected,profile_selected.provider.model,"synthetic-workspace-object",metadata),
        "A provider-bound context run must bind its validated session model without requiring a global default catalogue");
    {
        auto changed=base;changed.tool_allowlist=std::vector<std::string>{};const auto empty=identity(changed,metadata);require(empty!=bound,"Absent and empty tool authority must differ");
        changed.tool_allowlist=std::vector<std::string>{"read_file"};require(identity(changed,metadata)!=empty&&identity(changed,metadata)!=bound,"Exact selected tools must bind authority");
        changed=base;changed.permission_rules={{"read_file","private/**","deny"}};const auto denied=identity(changed,metadata);require(denied!=bound,"Global permission policy must bind authority");
        changed.permission_rules.front().effect="allow";require(identity(changed,metadata)!=denied,"Permission widening must change authority");
        changed=base;changed.permission_rules={{"read_file","**","deny"},{"read_file","public/**","allow"}};const auto ordered=identity(changed,metadata);std::reverse(changed.permission_rules.begin(),changed.permission_rules.end());require(identity(changed,metadata)!=ordered,"Rule order must bind authority");
        changed=base;changed.inherited_permission_rule_layers={{{"read_file","private/**","deny"}}};require(identity(changed,metadata)==denied,"Canonical effective layers must preserve equivalent global policy");
        changed.inherited_permission_rule_layers.push_back({{"read_file","public/**","ask"}});const auto layers=identity(changed,metadata);std::reverse(changed.inherited_permission_rule_layers.begin(),changed.inherited_permission_rule_layers.end());require(identity(changed,metadata)!=layers,"Inherited layer order must bind authority");
        const auto effective=effective_agent_settings(base,"Selected trusted instructions",std::vector<std::string>{"read_file"},{{"read_file","private/**","deny"}});
        require(identity(effective,metadata)!=bound&&identity(effective_agent_settings(effective),metadata)==identity(effective,metadata),"Admission and execution must derive one idempotent selected policy");
        require(effective.instructions.find("Selected trusted instructions")!=std::string::npos&&effective.tool_allowlist==std::optional<std::vector<std::string>>(std::vector<std::string>{"read_file"})&&effective.permission_rules.empty()&&effective.inherited_permission_rule_layers.size()==1,"Selected effective instructions/tools/permission snapshot must be retained");
        changed=base;changed.permission_rules={{"read_file","../escape","allow"}};rejected([&]{identity(changed,metadata);});
        changed=base;changed.inherited_permission_rule_layers={{{"read_file","**","invalid"}}};rejected([&]{identity(changed,metadata);});
        changed=base;changed.tool_allowlist=std::vector<std::string>{"read_file","read_file"};rejected([&]{identity(changed,metadata);});
    }
    auto reordered=metadata;std::reverse(reordered.begin(),reordered.end());require(identity(base,reordered)==bound,"Metadata order changed authority");
    auto different=base;different.instructions+=" changed";require(identity(different,metadata)!=bound,"Instructions were not bound");
    different=base;different.instruction_policy.instructions+=" changed";require(identity(different,metadata)!=bound,"Revision-zero policy content was not bound");
    different=base;different.instruction_policy.revision=1;require(identity(different,metadata)!=bound,"Instruction revision was not bound");
    different=base;different.provider.endpoint="https://other.example.test/v1/responses";require(identity(different,metadata)!=bound,"Private destination was not bound");
    different=base;different.provider.wire=ProviderWire::anthropic_messages;require(identity(different,metadata)!=bound,"Provider wire was not bound");
    different=base;different.provider_identity->profile_revision=4;require(identity(different,metadata)!=bound,"Admitted provider generation was not bound");
    different=base;different.provider.deadline+=std::chrono::milliseconds(1);require(identity(different,metadata)!=bound,"Transport policy was not bound");
    different=base;different.approved_edits=false;require(identity(different,metadata)!=bound,"Effect capability was not bound");
    different=base;different.a2a_enabled=false;require(identity(different,metadata)!=bound,"Remote-agent capability was not bound");
    different=base;different.process_profiles.front().prefix_arguments.push_back("changed");require(identity(different,metadata)!=bound,"Trusted process command was not bound");
    different=base;different.process_profiles.front().powershell_module_paths={"C:/synthetic/modules-one","C:/synthetic/modules-two"};const auto module_bound=identity(different,metadata);require(module_bound!=bound,"Trusted process module paths must affect authority");
    std::reverse(different.process_profiles.front().powershell_module_paths.begin(),different.process_profiles.front().powershell_module_paths.end());require(identity(different,metadata)!=module_bound,"Module search order must affect authority even with an unchanged explicit revision");
    different=base;different.process_profiles.front().powershell_module_paths={"relative"};rejected([&]{identity(different,metadata);});
    different=base;different.process_profiles.front().path_extensions={"C:/synthetic/bin","C:/synthetic/tools"};
    const auto paths_bound=identity(different,metadata);require(paths_bound!=bound,"Search directories must affect authority");
    std::reverse(different.process_profiles.front().path_extensions.begin(),different.process_profiles.front().path_extensions.end());
    require(identity(different,metadata)!=paths_bound,"Search order must affect authority");
    different=base;different.process_profiles.front().executable_id="other-executable-object";require(identity(different,metadata)!=bound,"Executable identity was not bound");
    different=base;different.mcp_servers.front().arguments.push_back("changed");require(identity(different,versions(different))!=bound,"MCP command/purpose was not bound");
    different=base;different.mcp_servers.front().revision=2;require(identity(different,versions(different))!=bound,"MCP generation was not bound");
    different=base;different.mcp_servers.front().credentials.front().name="ALTERNATE_KEY";require(identity(different,versions(different))!=bound,"MCP environment destination was not bound");
    different=base;different.credential->purpose="provider:other";require(identity(different,versions(different))!=bound,"Provider credential purpose was not bound");
    different=base;different.delegation->max_model_calls=16;require(identity(different,metadata)!=bound,"Shared budget policy was not bound");
    different=base;different.max_turns=8;require(identity(different,metadata)!=bound,"Parent turn quota was not bound");
    different=base;different.planning=DynamicPlanningPolicy{};const auto planning=identity(different,metadata);
    different.planning->human_expiry_ms--;require(identity(different,metadata)!=planning,"Human pause policy was not bound");
    different=base;different.planning=DynamicPlanningPolicy{};different.planning->max_nodes--;require(identity(different,metadata)!=planning,"Plan label policy was not bound");
    auto rotated=metadata;rotated.front().revision++;require(identity(base,rotated)!=bound,"Credential version was not bound");
    require(agent_authority_identity(base,base.provider.model,"other-workspace-object",metadata)!=bound,"Workspace object was not bound");
    auto invalid=metadata;invalid.pop_back();rejected([&]{identity(base,invalid);});
    invalid=metadata;invalid.push_back(metadata.front());rejected([&]{identity(base,invalid);});
    invalid=metadata;invalid.push_back({"synthetic","unused","provider:unused",1});rejected([&]{identity(base,invalid);});
    invalid=metadata;invalid.front().purpose="provider:other";rejected([&]{identity(base,invalid);});
    invalid=metadata;invalid.front().revision=0;rejected([&]{identity(base,invalid);});
    invalid=metadata;invalid.front().revision=9007199254740992;rejected([&]{identity(base,invalid);});
    rejected([&]{agent_authority_identity(base,"unconfigured-model","synthetic-workspace-object",metadata);});
    different=base;different.workspace.reset();rejected([&]{identity(different,metadata);});
    different=base;different.provider.tools=Capability::unknown;rejected([&]{identity(different,metadata);});
    different=base;different.process_profiles.front().executable_id.clear();rejected([&]{identity(different,metadata);});
    different=base;different.instruction_policy.instructions=std::string(1,static_cast<char>(0xff));rejected([&]{identity(different,metadata);});
    different=base;different.mcp_servers.front().arguments.push_back(std::string(1,static_cast<char>(0xff)));rejected([&]{identity(different,metadata);});
    different=base;different.mcp_servers.front().credentials.front().name=std::string(1,static_cast<char>(0xff));rejected([&]{identity(different,metadata);});
    different=base;different.process_profiles.front().prefix_arguments.resize(33);rejected([&]{identity(different,metadata);});
    different=base;different.selectable_models.resize(65,"synthetic-model");rejected([&]{identity(different,metadata);});
    std::vector<CredentialMetadata> rows;for(const auto& value:metadata)rows.push_back({value.scope,value.id,value.purpose,"Synthetic metadata label",value.revision});
    rows.push_back({"other-scope","provider","unrelated-purpose","Unrelated metadata",999});
    rows.push_back({"synthetic","unrelated","unrelated-purpose","Unrelated metadata",1});
    const auto selected=select_agent_authority_credentials(base,rows);
    require(selected.size()==2&&identity(base,selected)==bound,"Exact metadata selector used the wrong scope, ID or purpose");
    std::reverse(rows.begin(),rows.end());require(identity(base,select_agent_authority_credentials(base,rows))==bound,"Metadata row order changed authority");
    auto badrows=rows;badrows.push_back({"synthetic","provider","provider:synthetic","Duplicate synthetic metadata",3});metadata_rejected([&]{select_agent_authority_credentials(base,badrows);});
    badrows=rows;for(auto& value:badrows)if(value.scope=="synthetic"&&value.id=="provider")value.purpose="provider:wrong";metadata_rejected([&]{select_agent_authority_credentials(base,badrows);});
    badrows=rows;for(auto& value:badrows)if(value.scope=="synthetic"&&value.id=="provider")value.revision=0;metadata_rejected([&]{select_agent_authority_credentials(base,badrows);});
    badrows=rows;std::erase_if(badrows,[](const auto& value){return value.scope=="synthetic"&&value.id=="peer";});metadata_rejected([&]{select_agent_authority_credentials(base,badrows);});
    auto disabled=base;disabled.mcp_servers.front().enabled=false;
    const auto disabled_versions=select_agent_authority_credentials(disabled,badrows);
    require(disabled_versions.size()==1&&identity(disabled,disabled_versions)!=bound,"Disabled MCP incorrectly required peer credential metadata");
    std::cout<<"Native private agent authority bindings passed (synthetic settings and credential metadata; no key resolution, peer or provider execution).\n";
    return 0;
}catch(const std::exception& error){std::cerr<<error.what()<<'\n';return 1;}}
