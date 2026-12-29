#include "agentflow/http_stream_transport.hpp"
#include "provider_retry_after.hpp"
#include "provider_wait.hpp"
#include "agentflow/mcp_http_transport.hpp"
#include "nlohmann/json.hpp"
#define NOMINMAX
#include <windows.h>
#include <winhttp.h>
#include <algorithm>
#include <array>
#include <charconv>
#include <condition_variable>
#include <cstdint>
#include <cwctype>
#include <initializer_list>
#include <limits>
#include <mutex>
#include <vector>

namespace agentflow {
namespace {
using Clock=std::chrono::steady_clock;
std::optional<ProviderInputLimitDetails> input_limit_details(std::string_view message){
    constexpr std::string_view prefix="The rendered chat input has ";
    constexpr std::string_view separator=" tokens; this model profile allows at most ";
    constexpr std::string_view suffix=" input tokens";
    constexpr auto fixed_size=prefix.size()+separator.size()+suffix.size();
    if(message.size()<fixed_size+2||message.size()>fixed_size+20||
       !message.starts_with(prefix)||!message.ends_with(suffix))return {};
    message.remove_prefix(prefix.size());
    message.remove_suffix(suffix.size());
    const auto split=message.find(separator);
    if(split==std::string_view::npos)return {};
    const auto count=[](std::string_view decimal,std::uint32_t& value){
        if(decimal.empty()||(decimal.size()>1&&decimal.front()=='0'))return false;
        const auto* end=decimal.data()+decimal.size();
        const auto result=std::from_chars(decimal.data(),end,value);
        return result.ec==std::errc{}&&result.ptr==end;
    };
    ProviderInputLimitDetails details{};
    if(!count(message.substr(0,split),details.input_tokens)||
       !count(message.substr(split+separator.size()),details.max_input_tokens)||!details.valid())return {};
    return details;
}
struct Handle {
    HINTERNET value;
    explicit Handle(HINTERNET input):value(input) {if(!value) throw TransportError("Cannot create native HTTP handle");}
    ~Handle() {if(value) WinHttpCloseHandle(value);}
    Handle(const Handle&)=delete;
    HINTERNET release() {auto result=value;value=nullptr;return result;}
};
struct WipedHeaders {
    std::wstring value;
    ~WipedHeaders() {if(!value.empty()) SecureZeroMemory(value.data(),value.size()*sizeof(wchar_t));}
};
TransportTimeoutPhase wait_phase(DWORD callback_status){
    switch(callback_status){
    case WINHTTP_CALLBACK_STATUS_SENDREQUEST_COMPLETE:return TransportTimeoutPhase::request_send;
    case WINHTTP_CALLBACK_STATUS_HEADERS_AVAILABLE:return TransportTimeoutPhase::response_headers;
    case WINHTTP_CALLBACK_STATUS_DATA_AVAILABLE:
    case WINHTTP_CALLBACK_STATUS_READ_COMPLETE:return TransportTimeoutPhase::response_body;
    default:return TransportTimeoutPhase::unspecified;
    }
}
struct State {
    std::mutex mutex;
    std::condition_variable_any changed;
    DWORD status=0,error=0,size=0;
    bool closed=false,request_sent=false;
    void prepare() {std::lock_guard lock(mutex);status=0;size=0;}
    DWORD wait(DWORD expected,Clock::time_point deadline,std::stop_token cancel,
               const std::function<bool()>& first_output_expired={},
               Clock::time_point idle_deadline=Clock::time_point::max()) {
        std::unique_lock lock(mutex);
        const auto ready=wait_for_provider_event(changed,lock,cancel,std::min(deadline,idle_deadline),first_output_expired,
            [&]{return status==expected || error!=0;});
        if(cancel.stop_requested()) throw TransportCancelled("Provider request cancelled");
        // WinHTTP can send the request while SENDREQUEST_COMPLETE is still pending.
        const auto phase=expected==WINHTTP_CALLBACK_STATUS_SENDREQUEST_COMPLETE&&request_sent
            ? TransportTimeoutPhase::response_headers : wait_phase(expected);
        if(!ready && idle_deadline<deadline && Clock::now()>=idle_deadline)
            throw TransportTimeout("Provider response idle timeout",{TransportTimeoutSource::native_operation,phase});
        if(!ready) throw TransportTimeout("Provider request deadline exceeded",{TransportTimeoutSource::deadline,phase});
        if(error==ERROR_WINHTTP_TIMEOUT) throw TransportTimeout("Provider request timed out",{TransportTimeoutSource::native_operation,phase});
        if(error) throw TransportError("Native provider request failed (code "+std::to_string(error)+")");
        return size;
    }
};
void CALLBACK callback(HINTERNET,DWORD_PTR context,DWORD status,LPVOID info,DWORD length) noexcept {
    if(!context) return;
    auto& state=*reinterpret_cast<State*>(context);
    {
        std::lock_guard lock(state.mutex);
        if(status==WINHTTP_CALLBACK_STATUS_HANDLE_CLOSING) state.closed=true;
        else if(status==WINHTTP_CALLBACK_STATUS_REQUEST_SENT) state.request_sent=true;
        else if(status==WINHTTP_CALLBACK_STATUS_REQUEST_ERROR && length>=sizeof(WINHTTP_ASYNC_RESULT))
            state.error=static_cast<WINHTTP_ASYNC_RESULT*>(info)->dwError;
        else if(status==WINHTTP_CALLBACK_STATUS_SENDREQUEST_COMPLETE || status==WINHTTP_CALLBACK_STATUS_HEADERS_AVAILABLE ||
            status==WINHTTP_CALLBACK_STATUS_DATA_AVAILABLE || status==WINHTTP_CALLBACK_STATUS_READ_COMPLETE) {
            state.status=status;
            if(status==WINHTTP_CALLBACK_STATUS_DATA_AVAILABLE && length>=sizeof(DWORD)) state.size=*static_cast<DWORD*>(info);
            if(status==WINHTTP_CALLBACK_STATUS_READ_COMPLETE) state.size=length;
        }
        // Notify while holding the mutex so teardown cannot destroy State while
        // this final callback still uses its condition variable.
        state.changed.notify_all();
    }
}
struct RequestHandle {
    HINTERNET value;
    State& state;
    ~RequestHandle() {
        // The caller owns all API calls. At this point an async operation may be
        // pending, but no thread is inside another WinHTTP call on this handle.
        WinHttpCloseHandle(value);
        std::unique_lock lock(state.mutex);
        state.changed.wait(lock,[&]{return state.closed;});
        // HANDLE_CLOSING is the final callback; state/buffers can now be released.
    }
};
void checked(BOOL ok,TransportTimeoutPhase phase=TransportTimeoutPhase::unspecified) {
    if(ok)return;
    const auto error=GetLastError();
    if(error==ERROR_WINHTTP_TIMEOUT&&phase!=TransportTimeoutPhase::unspecified)
        throw TransportTimeout("Provider request timed out",{TransportTimeoutSource::native_operation,phase});
    throw TransportError("Native HTTP operation failed (code "+std::to_string(error)+")");
}
std::wstring wide(const std::string& text) {
    if(text.empty()) return {};
    const auto count=MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,text.data(),static_cast<int>(text.size()),nullptr,0);
    if(!count) throw std::invalid_argument("Invalid UTF-8 endpoint");
    std::wstring result(count,L'\0');
    if(!MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,text.data(),static_cast<int>(text.size()),result.data(),count)) throw std::invalid_argument("Invalid UTF-8 endpoint");
    return result;
}
std::wstring lower(std::wstring value) {for(auto& c:value) c=static_cast<wchar_t>(std::towlower(c));return value;}
enum class TransferKind {event_post,json_get,json_post,mcp_post,form_post};
struct Endpoint {std::wstring host,path;INTERNET_PORT port;bool secure;};
Endpoint endpoint(const std::string& input) {
    if(input.empty() || input.size()>8192)throw std::invalid_argument("Invalid endpoint URL");
    for(unsigned char c:input)if(c<=32 || c==127 || c=='#')throw std::invalid_argument("Invalid endpoint URL");
    const auto url=wide(input);URL_COMPONENTS parts{};parts.dwStructSize=sizeof(parts);
    parts.dwSchemeLength=parts.dwHostNameLength=parts.dwUrlPathLength=parts.dwExtraInfoLength=parts.dwUserNameLength=parts.dwPasswordLength=static_cast<DWORD>(-1);
    if(!WinHttpCrackUrl(url.c_str(),static_cast<DWORD>(url.size()),0,&parts))throw std::invalid_argument("Invalid endpoint URL");
    if(parts.dwUserNameLength || parts.dwPasswordLength || input.find('@')!=std::string::npos)throw std::invalid_argument("Endpoint cannot contain credentials");
    Endpoint result;result.host.assign(parts.lpszHostName,parts.dwHostNameLength);result.port=parts.nPort;result.secure=parts.nScheme==INTERNET_SCHEME_HTTPS;
    const auto normalized=lower(result.host);
    if(result.host.empty() || (!result.secure && (parts.nScheme!=INTERNET_SCHEME_HTTP || (normalized!=L"localhost" && normalized!=L"127.0.0.1" && normalized!=L"::1"))))throw std::invalid_argument("Remote endpoints require HTTPS");
    result.path.assign(parts.lpszUrlPath,parts.dwUrlPathLength);if(result.path.empty())result.path=L"/";
    if(parts.dwExtraInfoLength)result.path.append(parts.lpszExtraInfo,parts.dwExtraInfoLength);return result;
}
std::optional<std::string> response_field(HINTERNET request,const wchar_t* name,bool combine=false,bool allow_identical=false) {
    std::array<wchar_t,8192> buffer{};DWORD index=0;std::optional<std::string> result;
    for(std::size_t count=0;;++count) {
        DWORD size=static_cast<DWORD>(sizeof(buffer));
        if(!WinHttpQueryHeaders(request,WINHTTP_QUERY_CUSTOM,name,buffer.data(),&size,&index)) {
            if(GetLastError()==ERROR_WINHTTP_HEADER_NOT_FOUND)return result;
            throw TransportError("Missing or oversized MCP HTTP response metadata");
        }
        if(count>=16 || size%sizeof(wchar_t) || size>=sizeof(buffer))throw TransportError("Ambiguous or oversized MCP HTTP response metadata");
        std::string value;
        for(const auto c:std::wstring_view(buffer.data(),size/sizeof(wchar_t))) {
            if(c!=L'\t' && (c<32 || c>126))throw TransportError("Invalid MCP HTTP response metadata");
            value.push_back(static_cast<char>(c));
        }
        if(!result)result=std::move(value);
        else if(combine){result->append(", ");result->append(value);}
        else if(!allow_identical||*result!=value)throw TransportError("Ambiguous HTTP response metadata");
        if(result->size()>8192)throw TransportError("Oversized MCP HTTP response metadata");
    }
}
std::optional<std::string> provider_request_id(HINTERNET request,const SecretBytes* bearer){
    struct Buffer {std::array<wchar_t,64> value{};~Buffer(){SecureZeroMemory(value.data(),sizeof(value));}} first,extra;
    DWORD index=0,size=sizeof(first.value);
    if(!WinHttpQueryHeaders(request,WINHTTP_QUERY_CUSTOM,L"x-request-id",first.value.data(),&size,&index)||size%sizeof(wchar_t)||size>=sizeof(first.value))return std::nullopt;
    const auto value=std::wstring_view(first.value.data(),size/sizeof(wchar_t));
    const auto hex=[](wchar_t c){return (c>=L'0'&&c<=L'9')||(c>=L'a'&&c<=L'f')||(c>=L'A'&&c<=L'F');};
    const bool prefixed=value.starts_with(L"req_");const auto core=prefixed?value.substr(4):value;
    bool valid=core.size()==32&&std::all_of(core.begin(),core.end(),hex);
    if(!prefixed&&value.size()==36){valid=true;for(std::size_t i=0;i<value.size();++i)if((i==8||i==13||i==18||i==23)?value[i]!=L'-':!hex(value[i])){valid=false;break;}}
    if(!valid)return std::nullopt;
    // Ambiguous, oversized and unrecognized diagnostics are omitted, never
    // allowed to change the authoritative response or provider output.
    size=sizeof(extra.value);
    if(WinHttpQueryHeaders(request,WINHTTP_QUERY_CUSTOM,L"x-request-id",extra.value.data(),&size,&index)||GetLastError()!=ERROR_WINHTTP_HEADER_NOT_FOUND)return std::nullopt;
    if(bearer){
        const auto secret=bearer->view();const auto contains=[&](std::wstring_view text){return std::search(secret.begin(),secret.end(),text.begin(),text.end(),[](std::uint8_t a,wchar_t b){return a==b;})!=secret.end();};
        if(contains(value)||(prefixed&&contains(core)))return std::nullopt;
    }
    std::string result;result.reserve(value.size());for(auto c:value)result.push_back(static_cast<char>(c));return result;
}
}
static void transfer(const HttpStreamRequest& input,const SecretBytes* bearer,
    const std::function<void(std::string_view)>& consume,std::stop_token cancel,
    TransferKind kind,std::size_t response_limit,const McpHttpPost* mcp=nullptr,
    const std::function<void(const McpHttpResponseHead&)>& on_head={},
    const std::function<void()>& on_sending={},const SecretBytes* form=nullptr) {
    if(!consume || input.url.empty() || input.url.size()>8192 || input.body.size()>8*1024*1024 ||
        !input.valid_timeouts())
        throw std::invalid_argument("Invalid provider transport configuration");
    const auto formMode=kind==TransferKind::form_post;
    if(formMode && (!form || form->view().empty() || form->view().size()>65536 || !input.body.empty() || bearer || mcp || input.credential_header!=CredentialHeader::bearer || input.protocol!=ProviderHttpProtocol::generic))throw std::invalid_argument("Invalid native form transport configuration");
    if(!formMode && form)throw std::invalid_argument("Unexpected native form body");
    const auto body=formMode?std::string_view(reinterpret_cast<const char*>(form->view().data()),form->view().size()):std::string_view(input.body);
    std::wstring_view credentialPrefix;
    switch(input.credential_header){
        case CredentialHeader::bearer:credentialPrefix=L"Authorization: Bearer ";break;
        case CredentialHeader::x_api_key:credentialPrefix=L"x-api-key: ";break;
        case CredentialHeader::x_goog_api_key:credentialPrefix=L"x-goog-api-key: ";break;
        default:throw std::invalid_argument("Unsupported provider credential header");
    }
    if(!bearer&&input.credential_header!=CredentialHeader::bearer)throw std::invalid_argument("Provider API-key header requires a credential");
    if(input.protocol!=ProviderHttpProtocol::generic&&input.protocol!=ProviderHttpProtocol::anthropic&&input.protocol!=ProviderHttpProtocol::a2a_jsonrpc)
        throw std::invalid_argument("Unsupported provider HTTP protocol");
    if(input.protocol==ProviderHttpProtocol::a2a_jsonrpc&&input.a2a_version!=""&&input.a2a_version!="0.3"&&input.a2a_version!="1.0")
        throw std::invalid_argument("Unsupported A2A HTTP protocol version");
    if(input.protocol!=ProviderHttpProtocol::a2a_jsonrpc&&!input.a2a_version.empty())
        throw std::invalid_argument("A2A protocol version requires an A2A request");
    if(!input.last_event_id.empty()&&(input.protocol!=ProviderHttpProtocol::a2a_jsonrpc||input.last_event_id.size()>1024||
        std::any_of(input.last_event_id.begin(),input.last_event_id.end(),[](unsigned char c){return c<0x20||c==0x7f;})))
        throw std::invalid_argument("Invalid A2A event resume cursor");
    if(cancel.stop_requested()) throw TransportCancelled("Provider request cancelled");
    if(input.remote_binding){
        const auto& binding=*input.remote_binding;const auto identifier=[](const std::string& value){return !value.empty()&&value.size()<=256&&std::all_of(value.begin(),value.end(),[](unsigned char c){return (c>='a'&&c<='z')||(c>='A'&&c<='Z')||(c>='0'&&c<='9')||c=='_'||c=='-'||c=='.'||c==':';});};
        if((kind!=TransferKind::json_get&&kind!=TransferKind::json_post)||mcp||!bearer||input.credential_header!=CredentialHeader::bearer||input.protocol!=ProviderHttpProtocol::generic||!input.a2a_version.empty()||!input.last_event_id.empty()||binding.protocol_version!=1||binding.grant_revision<=0||!identifier(binding.server_id)||!identifier(binding.scope_id)||!identifier(binding.grant_id))throw std::invalid_argument("Invalid remote JSON transport binding");
    }
    const auto deadline=Clock::now()+input.deadline;
    const auto parsed=endpoint(input.url);
    Handle session(WinHttpOpen(L"xMind/0.1",WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,WINHTTP_NO_PROXY_NAME,WINHTTP_NO_PROXY_BYPASS,WINHTTP_FLAG_ASYNC));
    // Let streaming and JSON model uploads use their bounded request budget.
    // The absolute deadline still covers setup, upload and response together.
    const bool model_post=(kind==TransferKind::event_post||kind==TransferKind::json_post)
        && !input.remote_binding && input.protocol!=ProviderHttpProtocol::a2a_jsonrpc;
    const int send_timeout=model_post?static_cast<int>(input.deadline.count()):10000;
    // Both SSE and JSON providers may withhold headers during inference.
    // Bound header wait by the absolute call deadline. The body loop
    // still enforces the shorter idle window on every query/read pair.
    const auto header_timeout=model_post&&!mcp&&(input.model_response||
        (kind==TransferKind::json_post&&input.observe_provider_request))
        ?input.deadline:input.idle_timeout;
    checked(WinHttpSetTimeouts(session.value,10000,10000,send_timeout,static_cast<int>(header_timeout.count())));
    Handle connection(WinHttpConnect(session.value,parsed.host.c_str(),parsed.port,0));
    WipedHeaders headers;
    const auto json=kind!=TransferKind::event_post;
    headers.value=kind==TransferKind::json_get?L"":formMode?L"Content-Type: application/x-www-form-urlencoded\r\n":L"Content-Type: application/json\r\n";
    headers.value+=mcp?L"Accept: application/json, text/event-stream\r\n":json?L"Accept: application/json\r\n":L"Accept: text/event-stream\r\n";
    if(input.protocol==ProviderHttpProtocol::anthropic)headers.value+=L"anthropic-version: 2023-06-01\r\n";
    if(input.protocol==ProviderHttpProtocol::a2a_jsonrpc&&!input.a2a_version.empty())headers.value+=L"A2A-Version: "+wide(input.a2a_version)+L"\r\n";
    if(!input.last_event_id.empty())headers.value+=L"Last-Event-ID: "+wide(input.last_event_id)+L"\r\n";
    if(input.remote_binding){const auto& binding=*input.remote_binding;headers.value+=L"X-XMind-Protocol-Version: 1\r\nX-XMind-Server-ID: "+wide(binding.server_id)+L"\r\nX-XMind-Scope-ID: "+wide(binding.scope_id)+L"\r\nX-XMind-Grant-ID: "+wide(binding.grant_id)+L"\r\nX-XMind-Grant-Revision: "+std::to_wstring(binding.grant_revision)+L"\r\n";}
    if(mcp) {
        auto projected=mcp_http_request_headers(input.body,mcp->era,mcp->legacy_protocol);
        if(mcp->input_schema) {
            const auto body=nlohmann::json::parse(mcp_compact_object(input.body));
            if(body["method"]!="tools/call")throw McpProtocolError("MCP header schema requires a tool call");
            const auto params=mcp_object_member(input.body,"params");
            if(!params)throw McpProtocolError("MCP tool call has no parameters");
            const auto arguments=mcp_object_member(*params,"arguments").value_or("{}");
            const auto values=McpHttpToolHeaders(*mcp->input_schema).project(arguments);
            projected.insert(projected.end(),values.begin(),values.end());
        }
        for(const auto& header:projected)headers.value+=wide(header.name)+L": "+wide(header.value)+L"\r\n";
        if(mcp->legacy_session) {
            if(mcp->era!=McpWireEra::legacy || mcp->legacy_session->empty() || mcp->legacy_session->size()>4096)throw McpProtocolError("Invalid MCP HTTP session binding");
            for(unsigned char c:*mcp->legacy_session)if(c<33 || c>126)throw McpProtocolError("Invalid MCP HTTP session binding");
            headers.value+=L"Mcp-Session-Id: "+wide(*mcp->legacy_session)+L"\r\n";
        }
        if(headers.value.size()>64*1024)throw McpProtocolError("MCP HTTP headers exceed native limits");
    }
    if(bearer) {
        const auto bytes=bearer->view();
        if(bytes.empty() || bytes.size()>32768) throw std::invalid_argument("Invalid provider credential");
        // Reserve before copying secret bytes so growth cannot leave unwiped
        // credential fragments in abandoned string allocations.
        headers.value.reserve(headers.value.size()+bytes.size()+32);
        headers.value+=credentialPrefix;
        for(auto byte:bytes) {
            if(byte<33 || byte>126) throw std::invalid_argument("Invalid provider credential");
            headers.value.push_back(static_cast<wchar_t>(byte));
        }
        headers.value+=L"\r\n";
    }
    if(mcp && headers.value.size()>64*1024)throw McpProtocolError("MCP HTTP headers exceed native limits");
    std::array<char,8192> buffer{};struct WipeBuffer {std::array<char,8192>& bytes;~WipeBuffer(){SecureZeroMemory(bytes.data(),bytes.size());}} wipeBuffer{buffer};State state;
    Handle raw(WinHttpOpenRequest(connection.value,kind==TransferKind::json_get?L"GET":L"POST",parsed.path.c_str(),nullptr,WINHTTP_NO_REFERER,WINHTTP_DEFAULT_ACCEPT_TYPES,parsed.secure?WINHTTP_FLAG_SECURE:0));
    DWORD policy=WINHTTP_OPTION_REDIRECT_POLICY_NEVER;checked(WinHttpSetOption(raw.value,WINHTTP_OPTION_REDIRECT_POLICY,&policy,sizeof(policy)));
    // Never ask the OS to send ambient user credentials to a model endpoint.
    DWORD logon=WINHTTP_AUTOLOGON_SECURITY_LEVEL_HIGH;checked(WinHttpSetOption(raw.value,WINHTTP_OPTION_AUTOLOGON_POLICY,&logon,sizeof(logon)));
    DWORD_PTR context=reinterpret_cast<DWORD_PTR>(&state);
    checked(WinHttpSetOption(raw.value,WINHTTP_OPTION_CONTEXT_VALUE,&context,sizeof(context)));
    if(WinHttpSetStatusCallback(raw.value,callback,WINHTTP_CALLBACK_FLAG_ALL_COMPLETIONS|WINHTTP_CALLBACK_FLAG_HANDLES|WINHTTP_CALLBACK_FLAG_SEND_REQUEST,0)==WINHTTP_INVALID_STATUS_CALLBACK)
        throw TransportError("Cannot register native HTTP callback");
    RequestHandle request{raw.release(),state};
    state.prepare();
    if(mcp) {
        if(cancel.stop_requested())throw TransportCancelled("MCP request cancelled before sending");
        if(Clock::now()>=deadline)throw TransportTimeout("MCP request deadline exceeded before sending");
        on_sending();
    }
    if(input.on_sending) {
        if(cancel.stop_requested())throw TransportCancelled("HTTP request cancelled before sending");
        if(Clock::now()>=deadline)throw TransportTimeout("HTTP request deadline exceeded before sending");
        input.on_sending();
    }
    checked(WinHttpSendRequest(request.value,headers.value.c_str(),static_cast<DWORD>(headers.value.size()),
        body.empty()?WINHTTP_NO_REQUEST_DATA:const_cast<char*>(body.data()),static_cast<DWORD>(body.size()),static_cast<DWORD>(body.size()),context),TransportTimeoutPhase::request_send);
    state.wait(WINHTTP_CALLBACK_STATUS_SENDREQUEST_COMPLETE,deadline,cancel,input.first_output_expired);
    state.prepare();checked(WinHttpReceiveResponse(request.value,nullptr),TransportTimeoutPhase::response_headers);
    state.wait(WINHTTP_CALLBACK_STATUS_HEADERS_AVAILABLE,deadline,cancel,input.first_output_expired);
    DWORD status=0,size=sizeof(status);
    checked(WinHttpQueryHeaders(request.value,WINHTTP_QUERY_STATUS_CODE|WINHTTP_QUERY_FLAG_NUMBER,WINHTTP_HEADER_NAME_BY_INDEX,&status,&size,WINHTTP_NO_HEADER_INDEX));
    if(!mcp&&!formMode&&input.observe_provider_request){
        if(const auto id=provider_request_id(request.value,bearer))
            input.observe_provider_request(static_cast<int>(status),*id);
        else if(status>=400&&status<=599&&input.observe_uncorrelated_error)
            input.observe_uncorrelated_error(static_cast<int>(status));
    }
    if(!mcp && (status<200 || status>=300)) {
        ProviderHttpError failure(static_cast<int>(status));
        // OAuth errors may echo authorization codes/verifiers. Do not parse or
        // retain their bodies as provider diagnostics.
        if(formMode)throw failure;
        if(status==429 || status==503) {
            std::array<wchar_t,33> field{}, extra{};
            DWORD index=0, bytes=sizeof(field), more=sizeof(extra);
            if(WinHttpQueryHeaders(request.value,WINHTTP_QUERY_CUSTOM,L"Retry-After",field.data(),&bytes,&index) &&
               bytes<sizeof(field) && bytes%sizeof(wchar_t)==0 &&
               !WinHttpQueryHeaders(request.value,WINHTTP_QUERY_CUSTOM,L"Retry-After",extra.data(),&more,&index) &&
               GetLastError()==ERROR_WINHTTP_HEADER_NOT_FOUND) {
                const std::wstring_view text(field.data(),bytes/sizeof(wchar_t));
                if(std::all_of(text.begin(),text.end(),[](wchar_t c){return c<=127;})) {
                    std::array<char,33> ascii{};
                    std::transform(text.begin(),text.end(),ascii.begin(),[](wchar_t c){return static_cast<char>(c);});
                    failure.retry_at_ms=provider_retry_at_ms({ascii.data(),text.size()});
                }
            }
        }
        // Error bodies can contain credentials or user content. Retain only
        // exact protocol identifiers and validated counts; never retain messages or raw JSON.
        if(status>=400) try {
            std::array<wchar_t,256> mime{};DWORD mimeSize=static_cast<DWORD>(sizeof(mime));
            const bool hasMime=WinHttpQueryHeaders(request.value,WINHTTP_QUERY_CONTENT_TYPE,WINHTTP_HEADER_NAME_BY_INDEX,mime.data(),&mimeSize,WINHTTP_NO_HEADER_INDEX)!=FALSE;
            auto diagnosticMedia=hasMime?lower(std::wstring(mime.data())):std::wstring{};
            diagnosticMedia=diagnosticMedia.substr(0,diagnosticMedia.find(L';'));
            while(!diagnosticMedia.empty() && (diagnosticMedia.back()==L' ' || diagnosticMedia.back()==L'\t')) diagnosticMedia.pop_back();
            const bool a2a_problem=input.protocol==ProviderHttpProtocol::a2a_jsonrpc&&diagnosticMedia==L"application/problem+json";
            if(diagnosticMedia==L"application/json"||a2a_problem) {
                struct Body {std::string value;~Body(){if(!value.empty()) SecureZeroMemory(value.data(),value.size());}} body;
                body.value.reserve(32768);
                const auto diagnosticDeadline=std::min(deadline,Clock::now()+std::chrono::seconds(2));
                for(;;) {
                    state.prepare();checked(WinHttpQueryDataAvailable(request.value,nullptr));
                    const auto available=state.wait(WINHTTP_CALLBACK_STATUS_DATA_AVAILABLE,diagnosticDeadline,cancel);
                    if(!available) break;
                    if(available>32768-body.value.size()) throw TransportError("Oversized provider diagnostic");
                    state.prepare();checked(WinHttpReadData(request.value,buffer.data(),static_cast<DWORD>(std::min<std::size_t>(available,buffer.size())),nullptr));
                    const auto read=state.wait(WINHTTP_CALLBACK_STATUS_READ_COMPLETE,diagnosticDeadline,cancel);
                    if(!read) break;
                    if(read>buffer.size() || read>32768-body.value.size()) throw TransportError("Oversized provider diagnostic");
                    body.value.append(buffer.data(),read);SecureZeroMemory(buffer.data(),read);
                }
                auto parsed=nlohmann::json::parse(body.value,nullptr,false);
                if(a2a_problem&&parsed.is_object()&&parsed.value("type",std::string{})=="https://a2a-protocol.org/errors/version-not-supported"){
                    failure.a2a_version_not_supported=true;
                    if(parsed.contains("supportedVersions")&&parsed["supportedVersions"].is_array())for(const auto& version:parsed["supportedVersions"])if(version.is_string()&&version=="0.3")failure.a2a_supports_legacy_03=true;
                }
                if(parsed.is_object() && parsed.contains("error") && parsed["error"].is_object()) {
                    const auto& error=parsed["error"];
                    if(input.protocol==ProviderHttpProtocol::a2a_jsonrpc&&error.contains("code")&&error["code"].is_number_integer())try{
                        if(error["code"].is_number_unsigned()){const auto code=error["code"].get<std::uint64_t>();if(code<=static_cast<std::uint64_t>(std::numeric_limits<int>::max()))failure.json_rpc_code=static_cast<int>(code);}
                        else {const auto code=error["code"].get<std::int64_t>();if(code>=std::numeric_limits<int>::min()&&code<=std::numeric_limits<int>::max())failure.json_rpc_code=static_cast<int>(code);}
                    }catch(const std::exception&){}
                    if(input.protocol==ProviderHttpProtocol::a2a_jsonrpc&&failure.json_rpc_code==-32009)failure.a2a_version_not_supported=true;
                    auto allowed=[&](const char* key,std::initializer_list<std::string_view> values){
                        if(!error.contains(key)||!error[key].is_string()) return std::string{};
                        const auto& value=error[key].get_ref<const std::string&>();
                        for(auto candidate:values) if(value==candidate) return std::string(candidate);
                        return std::string{};
                    };
                    failure.type=allowed("type",{"invalid_request_error","authentication_error","permission_error","rate_limit_error","server_error","insufficient_quota"});
                    failure.code=allowed("code",{"unsupported_parameter","unsupported_value","invalid_value","missing_required_parameter","model_not_found","invalid_api_key","insufficient_quota","context_length_exceeded","rate_limit_exceeded"});
                    if(status==400&&input.protocol==ProviderHttpProtocol::generic&&failure.code=="context_length_exceeded")
                        if(const auto message=error.find("message");message!=error.end()&&message->is_string())
                            failure.input_limit=input_limit_details(message->get_ref<const std::string&>());
                    if(status==429&&failure.code.empty())failure.code=allowed("code",{"concurrency_limit_exceeded"});
                    if(status==503&&failure.code.empty())failure.code=allowed("code",{"model_unavailable","service_unavailable"});
                    if(status==501&&failure.code.empty())failure.code=allowed("code",{"unsupported_capability"});
                    if(failure.code.empty())failure.code=allowed("status",{"NOT_FOUND","PERMISSION_DENIED","INVALID_ARGUMENT","UNAUTHENTICATED","RESOURCE_EXHAUSTED","FAILED_PRECONDITION","UNAVAILABLE","DEADLINE_EXCEEDED"});
                    failure.param=allowed("param",{"model","messages","tools","tool_choice","n","stream","stream_options","stream_options.include_usage","max_completion_tokens","max_tokens","temperature","top_p","reasoning_effort","response_format","input","instructions","max_output_tokens"});
                }
            }
        } catch(const TransportCancelled&) {throw;} catch(const std::exception&) {
            // Diagnostic failure must not hide the authoritative HTTP status.
        }
        if(cancel.stop_requested()) throw TransportCancelled("Provider request cancelled");
        throw failure;
    }
    std::array<wchar_t,256> content{};size=static_cast<DWORD>(content.size()*sizeof(wchar_t));
    if(!WinHttpQueryHeaders(request.value,WINHTTP_QUERY_CONTENT_TYPE,WINHTTP_HEADER_NAME_BY_INDEX,content.data(),&size,WINHTTP_NO_HEADER_INDEX)) {
        if(!mcp || GetLastError()!=ERROR_WINHTTP_HEADER_NOT_FOUND)throw TransportError("Missing or oversized HTTP content type");
    }
    auto media=lower(std::wstring(content.data()));media=media.substr(0,media.find(L';'));
    while(!media.empty() && (media.back()==L' ' || media.back()==L'\t')) media.pop_back();
    if(input.observe_response){
        std::string content_type,version;
        for(auto c:media){if(c<32||c>126)throw TransportError("Invalid HTTP response content type");content_type+=static_cast<char>(c);}
        if(input.protocol==ProviderHttpProtocol::a2a_jsonrpc){const auto value=response_field(request.value,L"A2A-Version",false,true);if(value)version=*value;}
        input.observe_response(static_cast<int>(status),content_type,version);
    }
    if(mcp) {
        McpHttpResponseHead head;head.status=static_cast<int>(status);
        for(auto c:media){if(c<32 || c>126)throw TransportError("Invalid MCP response content type");head.media_type+=static_cast<char>(c);}
        head.legacy_session=response_field(request.value,L"Mcp-Session-Id");head.authenticate=response_field(request.value,L"WWW-Authenticate",true);
        on_head(head);
        if(status==200 && media!=L"application/json" && media!=L"text/event-stream")throw TransportError("Unexpected MCP response content type");
    } else if(media!=(json?L"application/json":L"text/event-stream")) throw TransportError("Unexpected provider response content type");
    const std::size_t limit=response_limit;
    std::size_t received=0;
    for(;;) {
        if(cancel.stop_requested()) throw TransportCancelled("Provider request cancelled");
        state.prepare();checked(WinHttpQueryDataAvailable(request.value,nullptr),TransportTimeoutPhase::response_body);
        // WinHTTP may leave QueryDataAvailable pending after a partial body.
        // A provider may send headers before inference. Start the shorter
        // inactivity clock only after the first response bytes arrive.
        const auto idle_deadline=input.awaiting_model_output(received)?deadline:Clock::now()+input.idle_timeout;
        const auto available=state.wait(WINHTTP_CALLBACK_STATUS_DATA_AVAILABLE,deadline,cancel,input.first_output_expired,idle_deadline);if(!available) break;
        if(mcp && status==202)throw TransportError("MCP notification acknowledgement must have an empty body");
        state.prepare();checked(WinHttpReadData(request.value,buffer.data(),static_cast<DWORD>(std::min<std::size_t>(available,buffer.size())),nullptr),TransportTimeoutPhase::response_body);
        const auto read=state.wait(WINHTTP_CALLBACK_STATUS_READ_COMPLETE,deadline,cancel,input.first_output_expired,idle_deadline);if(!read) break;
        if(read>buffer.size() || read>limit-received) throw TransportError("Provider response exceeds configured limit");
        received+=read;
        if(!mcp&&input.observe_body_activity)input.observe_body_activity();
        consume(std::string_view(buffer.data(),read));
    }
}
void post_event_stream(const HttpStreamRequest& input,const SecretBytes* bearer,
    const std::function<void(std::string_view)>& consume,std::stop_token cancel) {
    transfer(input,bearer,consume,cancel,TransferKind::event_post,64*1024*1024);
}
std::string get_json(const HttpStreamRequest& input,const SecretBytes* bearer,std::stop_token cancel) {
    return get_bounded_json(input,bearer,1024*1024,cancel);
}
std::string get_bounded_json(const HttpStreamRequest& input,const SecretBytes* bearer,std::size_t max_response_bytes,std::stop_token cancel) {
    if(!input.body.empty()) throw std::invalid_argument("JSON discovery cannot send a request body");
    if(!max_response_bytes||max_response_bytes>8*1024*1024)throw std::invalid_argument("Invalid bounded JSON discovery limit");
    std::string result;
    transfer(input,bearer,[&](std::string_view chunk){result.append(chunk);},cancel,TransferKind::json_get,max_response_bytes);
    return result;
}
std::string post_json(const HttpStreamRequest& input,const SecretBytes* bearer,
    std::size_t max_response_bytes,std::stop_token cancel) {
    if(input.body.empty() || max_response_bytes==0 || max_response_bytes>8*1024*1024)
        throw std::invalid_argument("Invalid bounded JSON provider POST");
    std::string result;
    transfer(input,bearer,[&](std::string_view chunk){result.append(chunk);},cancel,TransferKind::json_post,max_response_bytes);
    return result;
}
SecretBytes post_form_json(const HttpStreamRequest& input,const SecretBytes& form,
    std::size_t max_response_bytes,std::stop_token cancel) {
    if(!max_response_bytes || max_response_bytes>1024*1024)throw std::invalid_argument("Invalid native form response limit");
    struct Response {std::vector<std::uint8_t> bytes;~Response(){if(!bytes.empty())SecureZeroMemory(bytes.data(),bytes.size());}} result;
    // No growth after secret bytes arrive: abandoned allocations cannot retain
    // earlier token-response fragments owned by this accumulator.
    result.bytes.reserve(max_response_bytes);
    transfer(input,nullptr,[&](std::string_view chunk){result.bytes.insert(result.bytes.end(),chunk.begin(),chunk.end());},cancel,TransferKind::form_post,max_response_bytes,nullptr,{},{},&form);
    return SecretBytes(result.bytes);
}
void validate_mcp_http_endpoint(std::string_view value) {(void)endpoint(std::string(value));}
void post_mcp_http(const McpHttpPost& input,const SecretBytes* bearer,
    const std::function<void(const McpHttpResponseHead&)>& on_head,
    const std::function<void(std::string_view)>& consume,
    const std::function<void()>& on_sending,std::stop_token cancel) {
    if(input.body.empty() || !on_head || !on_sending)throw std::invalid_argument("MCP HTTP requires body and ownership callbacks");
    const HttpStreamRequest request{input.url,input.body,input.deadline,input.idle_timeout};
    transfer(request,bearer,consume,cancel,TransferKind::mcp_post,8*1024*1024,&input,on_head,on_sending);
}
}
