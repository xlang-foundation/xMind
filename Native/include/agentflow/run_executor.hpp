#pragma once
#include "agentflow/records.hpp"
#include "agentflow/context_control.hpp"
#include "agentflow/skill_records.hpp"
#include "agentflow/agent_definition_records.hpp"
#include "agentflow/session_model_records.hpp"
#include "agentflow/workspace_tools.hpp"
#include "agentflow/language_server.hpp"
#include <cstdint>
#include <utility>
#include <optional>
#include <string_view>
#include <vector>

namespace agentflow {
struct RunBusy : std::runtime_error {using std::runtime_error::runtime_error;};
struct RunUnavailable : std::runtime_error {using std::runtime_error::runtime_error;};
struct ProviderKeyUnavailable : RunUnavailable {
    ProviderKeyUnavailable() : RunUnavailable("xMind could not unlock the saved provider key. Restore access to the key or save it again in Settings, then retry.") {}
};
struct ProviderProfileAdmission {std::string id;std::int64_t revision=0;};
// Public workspace-generation binding. This nonce is not the private authority
// digest used by planning/context and contains no settings or credential data.
struct ExecutionWorkspaceMetadata {bool configured=false;std::string root,workspace_id,authority_id;};
struct WorkspaceSkillCatalogue {ExecutionWorkspaceMetadata workspace;std::string catalogue_json;};
struct LanguageServerMetadata {std::string id,language_id;std::int64_t revision=0;std::vector<std::string> extensions;};
struct WorkspaceVcsFileStatus {std::string file;std::uint64_t additions=0,deletions=0;std::string status;};
struct WorkspaceVcsFileDiff {std::string file,patch,status;std::uint64_t additions=0,deletions=0;};
struct WorkspaceVcsReviewBase {std::string name,ref,source;};
struct WorkspaceVcsInfo {std::string current_branch,default_branch;std::vector<std::string> local_branches;bool repository=false;};
struct WorkspaceAdmission {std::string workspace_id,authority_id;std::int64_t revision=0;};
struct WorkspaceSessionSkills {ExecutionWorkspaceMetadata workspace;SessionSkillState state;};
inline void validate_workspace_admission(const WorkspaceAdmission& expected,const ExecutionWorkspaceMetadata& actual){
    if(expected.workspace_id.empty()||expected.workspace_id.size()>256||expected.authority_id.size()!=32||
       expected.authority_id.find_first_not_of("0123456789abcdef")!=std::string::npos)
        throw std::invalid_argument("Invalid workspace admission binding");
    if(!actual.configured)throw Conflict("Execution workspace is not configured at admission");
    if(expected.workspace_id!=actual.workspace_id)throw Conflict("Execution workspace identity changed before admission");
    if(expected.authority_id!=actual.authority_id)throw Conflict("Execution workspace authority changed before admission");
}
// Transport-neutral backend execution boundary; HTTP/CLI do not own run state.
class RunExecutor {
public:
    virtual ~RunExecutor()=default;
    virtual Run restore_saved_edit(std::string,std::string,std::string){
        throw RunUnavailable("Saved edit restore is unavailable");
    }
    virtual Run submit(std::string id,std::string session_id,std::string prompt)=0;
    virtual std::vector<std::string> models() const {return {};}
    virtual ExecutionWorkspaceMetadata execution_workspace()const{return {};}
    virtual WorkspaceMembershipSnapshot workspace_membership_snapshot()const{throw RunUnavailable("Workspace membership is unavailable");}
    virtual void initialize_vcs(std::string_view,std::string={}){throw RunUnavailable("Workspace version control initialization is unavailable");}
    virtual std::vector<WorkspaceVcsFileStatus> vcs_status(std::string={})const{throw RunUnavailable("Workspace version control status is unavailable");}
    virtual WorkspaceVcsInfo vcs_info(std::string={})const{throw RunUnavailable("Workspace version control metadata is unavailable");}
    virtual std::optional<WorkspaceVcsReviewBase> vcs_base(std::string={})const{throw RunUnavailable("Workspace VCS review base is unavailable");}
    virtual std::vector<WorkspaceVcsFileDiff> vcs_diff(std::string_view,std::optional<std::string>,unsigned,std::string={})const{throw RunUnavailable("Workspace VCS diff is unavailable");}
    virtual bool supports_dev_servers()const{return false;}
    virtual bool supports_server_browser_checks()const{return false;}
    virtual bool supports_workspace_browsing()const{return false;}
    virtual WorkspaceListing browse_workspace_files(const std::string&)const{throw RunUnavailable("Workspace browsing is unavailable");}
    virtual WorkspaceFind find_workspace_files(const std::string&,const std::string&,std::size_t,bool,bool,std::string)const{throw RunUnavailable("Workspace filename search is unavailable");}
    virtual WorkspaceFile browse_workspace_file(const std::string&)const{throw RunUnavailable("Workspace file preview is unavailable");}
    virtual bool supports_file_edit_proposals()const{return false;}
    virtual bool supports_skill_catalogue()const{return false;}
    virtual bool supports_session_skills()const{return false;}
    virtual bool supports_agent_selection()const{return false;}
    virtual bool supports_session_models()const{return false;}
    virtual std::vector<AgentDefinitionMetadata> agent_definitions()const{throw RunUnavailable("Named agent definitions are unavailable");}
    virtual AgentDefinition agent_definition(const std::string&)const{throw RunUnavailable("Named agent definitions are unavailable");}
    virtual SessionAgentState session_agent(const std::string&)const{throw RunUnavailable("Conversation agent selection is unavailable");}
    virtual SessionAgentState select_session_agent(const std::string&,std::optional<AgentDefinitionMetadata>,std::int64_t){throw RunUnavailable("Conversation agent selection is unavailable");}
    virtual SessionModelState session_model(const std::string&)const{throw RunUnavailable("Conversation model selection is unavailable");}
    virtual SessionModelState select_session_model(const std::string&,std::optional<std::string>,std::int64_t,ProviderProfileAdmission){throw RunUnavailable("Conversation model selection is unavailable");}
    virtual std::pair<bool,std::int64_t> mcp_access(const std::string&)const{
        throw RunUnavailable("Local MCP settings unavailable");
    }
    virtual void set_mcp_enabled(const std::string&,std::int64_t,std::int64_t,bool){
        throw RunUnavailable("Local MCP settings unavailable");
    }
    virtual std::string inspect_mcp_server(const std::string&,std::int64_t){
        throw RunUnavailable("Local MCP inspection is unavailable");
    }
    virtual WorkspaceSkillCatalogue workspace_skills()const{throw RunUnavailable("Workspace skill inspection is unavailable");}
    virtual std::vector<LanguageServerMetadata> language_server_profiles()const{return {};}
    virtual std::string language_server_query(const LanguageServerRequest&){throw RunUnavailable("Language-server queries are unavailable");}
    virtual WorkspaceSessionSkills session_skills(const std::string&)const{throw RunUnavailable("Session skill controls are unavailable");}
    virtual WorkspaceSessionSkills replace_session_skills(const std::string&,std::vector<std::string>,std::int64_t,WorkspaceAdmission){throw RunUnavailable("Session skill controls are unavailable");}
    virtual Run submit_workspace(std::string,std::string,std::string,std::string,WorkspaceAdmission,
        std::optional<ProviderProfileAdmission> = {}){throw RunUnavailable("Workspace-bound admission is unavailable");}
    virtual Run submit_with_attachments(std::string id,std::string session,std::string prompt,std::string model,
        std::vector<PromptFileAttachment> files,std::optional<WorkspaceAdmission> workspace={},
        std::optional<ProviderProfileAdmission> profile={}){
        if(!files.empty())throw RunUnavailable("Workspace file attachments are unavailable");
        if(workspace)return submit_workspace(std::move(id),std::move(session),std::move(prompt),std::move(model),*workspace,std::move(profile));
        if(profile)return submit_profile(std::move(id),std::move(session),std::move(prompt),std::move(model),*profile);
        return submit_model(std::move(id),std::move(session),std::move(prompt),std::move(model));
    }
    virtual bool supports_profile_admission()const{return false;}
    virtual bool supports_delegation()const{return false;}
    virtual bool supports_dynamic_planning()const{return false;}
    virtual bool supports_context()const{return false;}
    virtual ContextControlSnapshot context_status(const std::string&,const std::string& = {})const{throw RunUnavailable("Context controls are unavailable");}
    virtual ContextManualStatus context_request(const std::string&,const std::string&,const std::string& = {})const{throw RunUnavailable("Context request inspection is unavailable");}
    virtual ContextManualStatus request_context(const std::string&,const std::string&,const std::string&,std::int64_t,const std::string& = {}){throw RunUnavailable("Context controls are unavailable");}
    virtual ContextManualStatus request_context_profile(const std::string&,const std::string&,const std::string&,std::int64_t,const std::string&,ProviderProfileAdmission){throw RunUnavailable("Context profile admission is unavailable");}
    virtual Run plan_input(const std::string&,const std::string&,std::string,const std::string&,std::int64_t,std::int64_t){throw RunUnavailable("Dynamic plan input is unavailable");}
    virtual Run resume_plan(const std::string&,const std::string&,std::int64_t,std::int64_t){throw RunUnavailable("Dynamic plan resume is unavailable");}
    virtual Run submit_profile(std::string,std::string,std::string,std::string,ProviderProfileAdmission){throw RunUnavailable("Provider profile admission is unavailable");}
    virtual Run submit_model(std::string id,std::string session_id,std::string prompt,std::string model_id) {
        if(!model_id.empty()) throw std::invalid_argument("Model selection is unavailable");
        return submit(std::move(id),std::move(session_id),std::move(prompt));
    }
    virtual Run submit_queued(std::string,std::string,std::string,std::string,std::string,
        std::optional<WorkspaceAdmission> = {},std::optional<ProviderProfileAdmission> = {},std::vector<PromptFileAttachment> = {}){throw RunUnavailable("Durable queued input execution is unavailable");}
    virtual Run submit_message(std::string,std::string,std::string,std::string,std::string){throw RunUnavailable("Incoming message admission is unavailable");}
    virtual Run continue_a2a_task(std::string,std::string,std::string,std::string,std::string,std::string,std::string,std::string = {}){throw RunUnavailable("A2A task continuation is unavailable");}
    virtual void cancel(const std::string& id)=0;
    virtual bool healthy() const=0;
    // Unknown execution owners cannot authorize runtime quiescence.
    virtual bool idle()const{return false;}
    virtual bool available() const {return true;}
    // An early capacity check can avoid creating an empty session. The
    // executing owner must still reserve its slot atomically at submission.
    virtual bool admission_full() const {return false;}
};
}
