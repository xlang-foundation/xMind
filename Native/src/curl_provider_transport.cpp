#include "agentflow/http_stream_transport.hpp"
#include "agentflow/mcp_http_transport.hpp"
#include "provider_retry_after.hpp"
#include "nlohmann/json.hpp"
#include <curl/curl.h>
#include <algorithm>
#include <charconv>
#include <cstring>
#include <exception>
#include <memory>

namespace agentflow {
namespace {
using Clock = std::chrono::steady_clock;
using Json = nlohmann::json;

void check(CURLcode status) {
    if (status != CURLE_OK) throw TransportError(curl_easy_strerror(status));
}

std::string url_part(CURLU* url, CURLUPart part) {
    char* raw = nullptr;
    if (curl_url_get(url, part, &raw, 0) != CURLUE_OK)
        throw std::invalid_argument("Invalid provider endpoint");
    const std::unique_ptr<char, decltype(&curl_free)> value(raw, curl_free);
    return value.get();
}

void check_endpoint(const std::string& endpoint) {
    if (endpoint.empty() || endpoint.size() > 8192 ||
        endpoint.find_first_of("@#\\") != std::string::npos ||
        std::ranges::any_of(endpoint, [](unsigned char byte) { return byte <= 32 || byte == 127; }))
        throw std::invalid_argument("Invalid provider endpoint");
    const std::unique_ptr<CURLU, decltype(&curl_url_cleanup)> url(curl_url(), curl_url_cleanup);
    if (!url || curl_url_set(url.get(), CURLUPART_URL, endpoint.c_str(), CURLU_DISALLOW_USER) != CURLUE_OK)
        throw std::invalid_argument("Invalid provider endpoint");
    const auto scheme = url_part(url.get(), CURLUPART_SCHEME);
    const auto host = url_part(url.get(), CURLUPART_HOST);
    if (scheme != "https" && !(scheme == "http" &&
        (host == "127.0.0.1" || host == "localhost" || host == "[::1]")))
        throw std::invalid_argument("Remote endpoints require HTTPS");
}

void wipe(char* bytes, std::size_t size) {
    auto* memory = static_cast<volatile char*>(bytes);
    for (std::size_t index = 0; index < size; ++index) memory[index] = 0;
}

class Headers {
    curl_slist* list_ = nullptr;
public:
    ~Headers() {
        for (auto* entry = list_; entry; entry = entry->next)
            wipe(entry->data, std::strlen(entry->data));
        curl_slist_free_all(list_);
    }
    void add(const char* field) {
        auto* next = curl_slist_append(list_, field);
        if (!next) throw std::bad_alloc();
        list_ = next;
    }
    auto get() const { return list_; }
};

std::string credential_prefix(CredentialHeader field) {
    switch (field) {
    case CredentialHeader::bearer: return "Authorization: Bearer ";
    case CredentialHeader::x_api_key: return "x-api-key: ";
    case CredentialHeader::x_goog_api_key: return "x-goog-api-key: ";
    }
    throw std::invalid_argument("Unsupported provider credential header");
}

void add_credential(Headers& headers, CredentialHeader field, const SecretBytes* credential) {
    if (!credential) {
        if (field != CredentialHeader::bearer) throw std::invalid_argument("API-key header requires a credential");
        return;
    }
    const auto bytes = credential->view();
    if (bytes.empty() || bytes.size() > 32768 ||
        std::ranges::any_of(bytes, [](auto byte) { return byte < 33 || byte > 126; }))
        throw std::invalid_argument("Invalid provider credential");
    auto line = credential_prefix(field);
    struct Erase { std::string& value; ~Erase() { wipe(value.data(), value.size()); } } erase{line};
    line.append(reinterpret_cast<const char*>(bytes.data()), bytes.size());
    headers.add(line.c_str());
}

std::string_view trim(std::string_view value) {
    const auto first = value.find_first_not_of(" \t\r\n");
    if (first == std::string_view::npos) return {};
    return value.substr(first, value.find_last_not_of(" \t\r\n") - first + 1);
}

std::string lower(std::string_view value) {
    std::string result(value);
    for (auto& byte : result) if (byte >= 'A' && byte <= 'Z') byte += 'a' - 'A';
    return result;
}

bool safe_request_id(std::string_view value, const SecretBytes* credential) {
    const auto hex = [](char byte) {
        return (byte >= '0' && byte <= '9') || (byte >= 'a' && byte <= 'f') || (byte >= 'A' && byte <= 'F');
    };
    const auto core = value.starts_with("req_") ? value.substr(4) : value;
    bool valid = core.size() == 32 && std::ranges::all_of(core, hex);
    if (value.size() == 36 && core == value) {
        valid = true;
        for (std::size_t index = 0; index < value.size(); ++index) {
            if ((index == 8 || index == 13 || index == 18 || index == 23)
                ? value[index] != '-' : !hex(value[index])) { valid = false; break; }
        }
    }
    if (!valid || !credential) return valid;
    const auto bytes = credential->view();
    const std::string_view secret(reinterpret_cast<const char*>(bytes.data()), bytes.size());
    return secret.find(value) == std::string_view::npos && secret.find(core) == std::string_view::npos;
}

std::optional<ProviderInputLimitDetails> parse_input_limit(std::string_view message) {
    constexpr std::string_view prefix = "The rendered chat input has ";
    constexpr std::string_view separator = " tokens; this model profile allows at most ";
    constexpr std::string_view suffix = " input tokens";
    if (!message.starts_with(prefix) || !message.ends_with(suffix)) return {};
    message.remove_prefix(prefix.size());
    message.remove_suffix(suffix.size());
    const auto split = message.find(separator);
    if (split == std::string_view::npos) return {};
    const auto count = [](std::string_view decimal, std::uint32_t& value) {
        if (decimal.empty() || (decimal.size() > 1 && decimal.front() == '0')) return false;
        const auto* end = decimal.data() + decimal.size();
        const auto result = std::from_chars(decimal.data(), end, value);
        return result.ec == std::errc{} && result.ptr == end;
    };
    ProviderInputLimitDetails limits;
    if (!count(message.substr(0, split), limits.input_tokens) ||
        !count(message.substr(split + separator.size()), limits.max_input_tokens) || !limits.valid()) return {};
    return limits;
}

enum class Transfer { stream, get_json, post_json, mcp };
using HeadCallback = std::function<void(const McpHttpResponseHead&)>;

void add_mcp_headers(Headers& headers, const McpHttpPost& input) {
    auto fields = mcp_http_request_headers(input.body, input.era, input.legacy_protocol);
    if (input.input_schema) {
        const auto method = mcp_object_member(input.body, "method");
        const auto params = mcp_object_member(input.body, "params");
        if (!method || Json::parse(*method) != "tools/call" || !params)
            throw McpProtocolError("MCP header schema requires a tool call");
        const auto args = mcp_object_member(*params, "arguments").value_or("{}");
        const auto projected = McpHttpToolHeaders(*input.input_schema).project(args);
        fields.insert(fields.end(), projected.begin(), projected.end());
    }
    if (input.legacy_session) {
        const auto& id = *input.legacy_session;
        if (input.era != McpWireEra::legacy || id.empty() || id.size()>4096 ||
            std::ranges::any_of(id, [](unsigned char c){ return c<33 || c>126; }))
            throw McpProtocolError("Invalid MCP HTTP session binding");
        fields.push_back({"Mcp-Session-Id",id});
    }
    std::size_t size=128;
    for (const auto& field : fields) {
        size+=field.name.size()+field.value.size()+4;
        if (size>65536) throw McpProtocolError("MCP HTTP headers exceed native limits");
        headers.add((field.name+": "+field.value).c_str());
    }
}

struct Response {
    const HttpStreamRequest& request;
    const SecretBytes* credential;
    Transfer kind;
    const std::function<void(std::string_view)>& consume;
    std::size_t limit, received = 0;
    int status = 0;
    bool headers_complete = false, duplicate_id = false, diagnostic_overflow = false;
    bool saw_retry = false;
    std::optional<std::int64_t> retry_at_ms;
    std::string media, request_id, diagnostic;
    std::exception_ptr failure;
    Clock::time_point activity = Clock::now();

    const HeadCallback* on_head=nullptr;
    McpHttpResponseHead head;

    ~Response() {
        wipe(request_id.data(), request_id.size());
        wipe(diagnostic.data(), diagnostic.size());
    }
    bool success() const { return status >= 200 && status < 300; }
    void header(std::string_view line) {
        if (headers_complete) return; // Trailers do not amend the verified response.
        activity = Clock::now();
        if (line.starts_with("HTTP/")) {
            const auto first = line.find(' ');
            if (first == std::string_view::npos || first + 4 > line.size())
                throw TransportError("Invalid HTTP status");
            const auto* begin = line.data() + first + 1;
            const auto code = std::from_chars(begin, begin + 3, status);
            if (code.ec != std::errc{} || code.ptr != begin + 3) throw TransportError("Invalid HTTP status");
            head={};
            media.clear();
            wipe(request_id.data(), request_id.size());
            request_id.clear();
            duplicate_id = false;
            saw_retry = false;
            retry_at_ms.reset();
            return;
        }
        if (trim(line).empty()) {
            if (status < 200) return;
            headers_complete = true;
            if (on_head) {
                head.status=status;
                head.media_type=media;
                (*on_head)(head);
                if (status==200 && media!="application/json" && media!="text/event-stream")
                    throw TransportError("Unexpected MCP response content type");
                return;
            }
            if (request.observe_provider_request && !duplicate_id && safe_request_id(request_id, credential))
                request.observe_provider_request(status, request_id);
            else if (status >= 400 && status <= 599 && request.observe_uncorrelated_error)
                request.observe_uncorrelated_error(status);
            if (success()) {
                if (request.observe_response) request.observe_response(status, media, {});
                if (media != (kind == Transfer::stream ? "text/event-stream" : "application/json"))
                    throw TransportError("Unexpected provider response content type");
            }
            return;
        }
        const auto separator = line.find(':');
        if (separator == std::string_view::npos || separator > 32) return;
        const auto name = lower(line.substr(0, separator));
        const auto field = trim(line.substr(separator + 1));
        if (name == "content-type") {
            if (!media.empty() || field.size() > 255) throw TransportError("Invalid provider response content type");
            media = lower(trim(field.substr(0, field.find(';'))));
        }
        if (on_head) {
            if (name=="mcp-session-id" || name=="www-authenticate") {
                auto& target=name=="mcp-session-id" ? head.legacy_session : head.authenticate;
                if (target || field.empty() || field.size()>4096 ||
                    std::ranges::any_of(field, [](unsigned char c){return c<32 || c>126;}))
                    throw TransportError("Invalid MCP response header");
                target=field;
            }
            return;
        }
        if (name == "retry-after" && (status == 429 || status == 503)) {
            retry_at_ms = saw_retry ? std::nullopt : provider_retry_at_ms(field);
            saw_retry = true;
        }
        if (name == "x-request-id") {
            if (!request_id.empty() || field.size() > 64 || field.empty()) duplicate_id = true;
            else request_id.assign(field);
        }
    }
    void body(std::string_view bytes) {
        activity = Clock::now();
        if (on_head) {
            if (!headers_complete || status==202 || bytes.size()>limit-received)
                throw TransportError("Invalid MCP response body");
            received+=bytes.size();
            consume(bytes);
            return;
        }
        if (success()) {
            // A single curl_multi_perform can deliver multiple body chunks
            // before control returns to the outer deadline check.
            if (request.first_output_expired && request.first_output_expired())
                throw TransportTimeout("Provider first output timed out",
                    {TransportTimeoutSource::deadline,TransportTimeoutPhase::response_body});
            if (bytes.size() > limit - received) throw TransportError("Provider response exceeds configured limit");
            received += bytes.size();
            if (!bytes.empty() && request.observe_body_activity) request.observe_body_activity();
            consume(bytes);
        } else if (status >= 400 && media == "application/json" && !diagnostic_overflow) {
            if (bytes.size() > 32768 - diagnostic.size()) {
                diagnostic_overflow = true;
                return;
            }
            if (diagnostic.capacity() < 32768) diagnostic.reserve(32768);
            diagnostic.append(bytes);
        }
    }
    ProviderHttpError http_failure() const {
        ProviderHttpError error(status);
        error.retry_at_ms = retry_at_ms;
        if (diagnostic_overflow || diagnostic.empty()) return error;
        const auto envelope = Json::parse(diagnostic, nullptr, false);
        if (!envelope.is_object() || !envelope.contains("error") || !envelope.at("error").is_object()) return error;
        const auto& detail = envelope.at("error");
        const auto allowed = [&](const char* name, std::initializer_list<std::string_view> options) -> std::string {
            const auto found = detail.find(name);
            if (found == detail.end() || !found->is_string()) return {};
            const auto& text = found->get_ref<const std::string&>();
            return std::ranges::find(options, text) != options.end() ? text : std::string{};
        };
        error.type = allowed("type", {"invalid_request_error", "authentication_error", "permission_error",
                                      "rate_limit_error", "server_error", "insufficient_quota"});
        error.code = allowed("code", {"context_length_exceeded", "unsupported_capability", "model_not_found",
            "invalid_api_key", "unsupported_parameter", "unsupported_value", "rate_limit_exceeded",
            "invalid_value", "missing_required_parameter", "insufficient_quota", "model_unavailable"});
        if (status == 503 && error.code.empty()) error.code = allowed("code", {"service_unavailable"});
        if (status == 429 && error.code.empty()) error.code = allowed("code", {"concurrency_limit_exceeded"});
        error.param = allowed("param", {"model", "messages", "tools", "tool_choice", "n", "stream",
            "stream_options", "stream_options.include_usage", "max_completion_tokens", "max_tokens",
            "temperature", "top_p", "reasoning_effort", "response_format", "input", "instructions", "max_output_tokens"});
        const auto message = detail.find("message");
        if (status == 400 && error.code == "context_length_exceeded" && message != detail.end() && message->is_string())
            error.input_limit = parse_input_limit(message->get_ref<const std::string&>());
        return error;
    }
};

template <void (Response::*operation)(std::string_view)>
std::size_t receive(char* data, std::size_t size, std::size_t count, void* context) noexcept {
    auto& response = *static_cast<Response*>(context);
    try {
        (response.*operation)({data, size * count});
        return size * count;
    } catch (...) {
        response.failure = std::current_exception();
        return 0;
    }
}

void transfer(const HttpStreamRequest& request, const SecretBytes* credential,
              const std::function<void(std::string_view)>& consume, std::stop_token cancel,
              Transfer kind, std::size_t limit, const McpHttpPost* mcp=nullptr, const HeadCallback* head=nullptr) {
    if (!consume || request.body.size() > 8 * 1024 * 1024 || !limit ||
        !request.valid_timeouts() ||
        request.remote_binding || !request.last_event_id.empty() || !request.a2a_version.empty() ||
        (request.protocol != ProviderHttpProtocol::generic && request.protocol != ProviderHttpProtocol::anthropic))
        throw std::invalid_argument("Invalid provider transport configuration");
    if (cancel.stop_requested()) throw TransportCancelled("Provider request cancelled");
    static const auto initialized = curl_global_init(CURL_GLOBAL_DEFAULT);
    check(initialized);
    check_endpoint(request.url);
    Headers headers;
    if (mcp) add_mcp_headers(headers,*mcp);
    headers.add(mcp ? "Accept: application/json, text/event-stream" : kind == Transfer::stream ? "Accept: text/event-stream" : "Accept: application/json");
    if (kind != Transfer::get_json) headers.add("Content-Type: application/json");
    if (request.protocol == ProviderHttpProtocol::anthropic) headers.add("anthropic-version: 2023-06-01");
    add_credential(headers, request.credential_header, credential);

    Response response{request, credential, kind, consume, limit};
    response.on_head=head;
    const std::unique_ptr<CURL, decltype(&curl_easy_cleanup)> easy(curl_easy_init(), curl_easy_cleanup);
    const std::unique_ptr<CURLM, decltype(&curl_multi_cleanup)> multi(curl_multi_init(), curl_multi_cleanup);
    if (!easy || !multi) throw TransportError("Cannot create provider HTTP handles");
    const auto set = [&](CURLoption option, auto value) { check(curl_easy_setopt(easy.get(), option, value)); };
    set(CURLOPT_URL, request.url.c_str());
#if LIBCURL_VERSION_NUM >= 0x075500
    set(CURLOPT_PROTOCOLS_STR, "http,https");
#else
    set(CURLOPT_PROTOCOLS, static_cast<long>(CURLPROTO_HTTP | CURLPROTO_HTTPS));
#endif
    set(CURLOPT_FOLLOWLOCATION, 0L);
    set(CURLOPT_PROXY, "");
    set(CURLOPT_NOSIGNAL, 1L);
    set(CURLOPT_SSL_VERIFYPEER, 1L);
    set(CURLOPT_SSL_VERIFYHOST, 2L);
    set(CURLOPT_TIMEOUT_MS, static_cast<long>(request.deadline.count()));
    set(CURLOPT_HTTPHEADER, headers.get());
    set(CURLOPT_HEADERFUNCTION, &receive<&Response::header>);
    set(CURLOPT_HEADERDATA, &response);
    set(CURLOPT_WRITEFUNCTION, &receive<&Response::body>);
    set(CURLOPT_WRITEDATA, &response);
    if (kind != Transfer::get_json) {
        set(CURLOPT_POST, 1L);
        set(CURLOPT_POSTFIELDS, request.body.data());
        set(CURLOPT_POSTFIELDSIZE_LARGE, static_cast<curl_off_t>(request.body.size()));
    }
    if (curl_multi_add_handle(multi.get(), easy.get()) != CURLM_OK)
        throw TransportError("Cannot start native provider transfer");
    struct Attachment {
        CURLM* multi; CURL* easy;
        ~Attachment() { curl_multi_remove_handle(multi, easy); }
    } attachment{multi.get(), easy.get()};
    if (request.on_sending) request.on_sending();
    const auto deadline = Clock::now() + request.deadline;
    int running = 0;
    do {
        if (cancel.stop_requested()) throw TransportCancelled("Provider request cancelled");
        if (request.first_output_expired && request.first_output_expired()) {
            if (cancel.stop_requested()) throw TransportCancelled("Provider request cancelled");
            if (!mcp && response.headers_complete && !response.success()) throw response.http_failure();
            throw TransportTimeout("Provider first output timed out", {TransportTimeoutSource::deadline,
                response.headers_complete ? TransportTimeoutPhase::response_body : TransportTimeoutPhase::response_headers});
        }
        if (curl_multi_perform(multi.get(), &running) != CURLM_OK) throw TransportError("Native provider transfer failed");
        // Stop may arrive during a body callback, including its first-output
        // check. Preserve the explicit cancellation when both become ready.
        if (cancel.stop_requested()) throw TransportCancelled("Provider request cancelled");
        if (response.failure) std::rethrow_exception(response.failure);
        if (!running) break;
        const auto phase = response.headers_complete ? TransportTimeoutPhase::response_body : TransportTimeoutPhase::response_headers;
        const auto now = Clock::now();
        const bool waiting = request.awaiting_model_output(response.received) &&
            (!response.headers_complete || response.success());
        if (now >= deadline || (!waiting && now - response.activity >= request.idle_timeout)) {
            if (!mcp && response.headers_complete && !response.success()) throw response.http_failure();
            throw TransportTimeout("Provider request timed out", {
                now >= deadline ? TransportTimeoutSource::deadline : TransportTimeoutSource::native_operation, phase});
        }
        if (curl_multi_poll(multi.get(), nullptr, 0, 25, nullptr) != CURLM_OK)
            throw TransportError("Native provider polling failed");
    } while (running);

    if (cancel.stop_requested()) throw TransportCancelled("Provider request cancelled");
    if (!mcp && response.headers_complete && !response.success()) throw response.http_failure();
    int remaining = 0;
    const auto* result = curl_multi_info_read(multi.get(), &remaining);
    if (!result || result->msg != CURLMSG_DONE) throw TransportError("Missing provider transfer result");
    if (result->data.result == CURLE_OPERATION_TIMEDOUT)
        throw TransportTimeout("Provider request timed out", {TransportTimeoutSource::deadline,
            response.headers_complete ? TransportTimeoutPhase::response_body : TransportTimeoutPhase::response_headers});
    check(result->data.result);
    if (!response.headers_complete) throw TransportError("Missing provider response headers");
}
}

void validate_mcp_http_endpoint(std::string_view endpoint) {
    check_endpoint(std::string(endpoint));
}

void post_mcp_http(const McpHttpPost& input, const SecretBytes* bearer,
                   const HeadCallback& on_head, const std::function<void(std::string_view)>& consume,
                   const std::function<void()>& on_sending, std::stop_token cancel) {
    if (input.body.empty() || !on_head || !on_sending)
        throw std::invalid_argument("MCP HTTP requires body and ownership callbacks");
    HttpStreamRequest request{input.url,input.body,input.deadline,input.idle_timeout};
    request.on_sending=on_sending;
    transfer(request,bearer,consume,cancel,Transfer::mcp,8*1024*1024,&input,&on_head);
}

void post_event_stream(const HttpStreamRequest& request, const SecretBytes* credential,
                       const std::function<void(std::string_view)>& consume, std::stop_token cancel) {
    transfer(request, credential, consume, cancel, Transfer::stream, 64 * 1024 * 1024);
}

std::string get_bounded_json(const HttpStreamRequest& request, const SecretBytes* credential,
                             std::size_t limit, std::stop_token cancel) {
    if (!request.body.empty() || limit > 8 * 1024 * 1024)
        throw std::invalid_argument("Invalid bounded JSON discovery");
    std::string response;
    transfer(request, credential, [&](auto bytes) { response.append(bytes); }, cancel, Transfer::get_json, limit);
    return response;
}

std::string get_json(const HttpStreamRequest& request, const SecretBytes* credential, std::stop_token cancel) {
    return get_bounded_json(request, credential, 1024 * 1024, cancel);
}

std::string post_json(const HttpStreamRequest& request, const SecretBytes* credential,
                      std::size_t limit, std::stop_token cancel) {
    if (request.body.empty() || limit > 8 * 1024 * 1024)
        throw std::invalid_argument("Invalid bounded JSON provider POST");
    std::string response;
    transfer(request, credential, [&](auto bytes) { response.append(bytes); }, cancel, Transfer::post_json, limit);
    return response;
}
}
