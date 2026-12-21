#include "posix_workspace_files.hpp"
#include "approved_workspace_edit.hpp"
#include "agentflow/context_records.hpp"
#include "agentflow/path_ignore.hpp"
#include <chrono>
#include "nlohmann/json.hpp"
#include <algorithm>
#include <array>
#include <cerrno>
#include <dirent.h>
#include <fcntl.h>
#include <filesystem>
#include <sys/file.h>
#include <stdio.h>
#if defined(__linux__)
#include <sys/syscall.h>
#include <linux/fs.h>
#endif
#include <sys/stat.h>
#include <unistd.h>
#include <utility>

namespace agentflow {
#ifdef XMIND_REMOVAL_CRASH_CONTRACT
// Linked only in the POSIX command contract, never in the runtime.
extern thread_local std::function<void()> after_first_file_effect;
#endif
std::string PosixEditVersions::edit_digest(std::string_view old_text,std::string_view new_text) {
    return context_digest(std::to_string(old_text.size())+":"+std::string(old_text)+std::string(new_text));
}
namespace {
constexpr std::size_t file_limit = 1024 * 1024;
constexpr std::size_t preview_limit = 256 * 1024;

void check_cancel(std::stop_token cancel) {
    if (cancel.stop_requested()) throw ToolCancelled("Workspace observation or edit cancelled");
}

struct MissingWorkspaceEntry : ToolFileError { using ToolFileError::ToolFileError; };

class FileHandle {
    int descriptor_;
public:
    explicit FileHandle(int descriptor) : descriptor_(descriptor) {
        if (descriptor_ < 0) throw ToolFileError("Cannot open the workspace path");
    }
    FileHandle(const FileHandle&) = delete;
    FileHandle& operator=(const FileHandle&) = delete;
    FileHandle(FileHandle&& other) noexcept : descriptor_(std::exchange(other.descriptor_, -1)) {}
    FileHandle& operator=(FileHandle&& other) noexcept {
        std::swap(descriptor_, other.descriptor_);
        return *this;
    }
    ~FileHandle() { if (descriptor_ >= 0) ::close(descriptor_); }
    int get() const { return descriptor_; }
};

bool visible_component(const std::string& component) {
    if (component.empty() || component.front() == '.' || component.find('\\') != std::string::npos ||
        component.find('\0') != std::string::npos) return false;
    auto name = component;
    for (auto& byte : name) if (byte >= 'A' && byte <= 'Z') byte += 'a' - 'A';
    return name != "node_modules" && name != "venv" && name != "site-packages" && name != "__pycache__";
}

void validate_path(const std::filesystem::path& path) {
    if (path.empty() || path.native().size() > 4096 || path.is_absolute() ||
        std::ranges::any_of(path, [](const auto& part) { return !visible_component(part.native()); }))
        throw ToolAccessDenied("Workspace paths must be visible, relative paths");
}

struct stat attributes(const FileHandle& file) {
    struct stat status{};
    if (::fstat(file.get(), &status) != 0) throw ToolFileError("Cannot inspect the workspace path");
    return status;
}

std::string file_identity(const struct stat& status) {
    return "posix-local-file-v1:" + std::to_string(status.st_dev) + ":" + std::to_string(status.st_ino);
}

bool valid_text(const std::string& text) {
    if (text.find('\0') != std::string::npos) return false;
    try {
        (void)nlohmann::json(text).dump();
        return true;
    } catch (const nlohmann::json::type_error&) {
        return false;
    }
}

bool same_file_version(const struct stat& before, const struct stat& after) {
#if defined(__APPLE__)
    const auto prior_write = before.st_mtimespec, current_write = after.st_mtimespec;
    const auto prior_change = before.st_ctimespec, current_change = after.st_ctimespec;
#else
    const auto prior_write = before.st_mtim, current_write = after.st_mtim;
    const auto prior_change = before.st_ctim, current_change = after.st_ctim;
#endif
    return before.st_size == after.st_size && before.st_nlink == after.st_nlink &&
           prior_write.tv_sec == current_write.tv_sec && prior_write.tv_nsec == current_write.tv_nsec &&
           prior_change.tv_sec == current_change.tv_sec && prior_change.tv_nsec == current_change.tv_nsec;
}

std::string read_text(const FileHandle& file, std::size_t limit, std::stop_token cancel) {
    const auto status = attributes(file);
    if (!S_ISREG(status.st_mode) || status.st_nlink != 1)
        throw ToolAccessDenied("Workspace reads require a regular file with one link");
    if (status.st_size < 0 || static_cast<std::uint64_t>(status.st_size) > limit)
        throw ToolFileError("Workspace text exceeds its byte limit");
    std::string text;
    std::array<char, 8192> buffer{};
    for (;;) {
        check_cancel(cancel);
        const auto size = ::pread(file.get(), buffer.data(), buffer.size(), static_cast<off_t>(text.size()));
        if (size < 0 && errno == EINTR) continue;
        if (size < 0) throw ToolFileError("Cannot read the workspace file");
        if (size == 0) break;
        if (static_cast<std::size_t>(size) > limit - text.size())
            throw ToolFileError("Workspace text exceeds its byte limit");
        text.append(buffer.data(), static_cast<std::size_t>(size));
    }
    if (!same_file_version(status, attributes(file)) || text.size() != static_cast<std::size_t>(status.st_size))
        throw ToolContentConflict("Workspace file changed during observation");
    if (!valid_text(text)) throw ToolFileError("Workspace file must be UTF-8 text without NUL");
    return text;
}
}

struct PosixWorkspaceFiles::Impl {
    const std::string root;
    const FileHandle directory;
    const std::string id;
    const dev_t device;

    explicit Impl(const std::string& path)
        : root(std::filesystem::canonical(path).string()),
          directory(::open(root.c_str(), O_RDONLY | O_DIRECTORY | O_CLOEXEC | O_NOFOLLOW)),
          id(file_identity(attributes(directory))), device(attributes(directory).st_dev) {}

    FileHandle open(const std::filesystem::path& path, int flags) const {
        const FileHandle named(::open(root.c_str(), O_RDONLY | O_DIRECTORY | O_CLOEXEC | O_NOFOLLOW));
        if (file_identity(attributes(named)) != id)
            throw ToolContentConflict("The workspace root moved or changed");
        FileHandle current(::openat(directory.get(), ".", O_RDONLY | O_DIRECTORY | O_CLOEXEC));
        if (path == "." && (flags & O_DIRECTORY)) return current;
        validate_path(path);
        for (auto part = path.begin(); part != path.end(); ++part) {
            const int mode = std::next(part) == path.end() ? flags : O_RDONLY | O_DIRECTORY;
            const int next = ::openat(current.get(), part->c_str(), mode | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK);
            if (next < 0 && (errno == ENOENT || errno == ENOTDIR || errno == ELOOP))
                throw MissingWorkspaceEntry("Cannot open the workspace path");
            current = FileHandle(next);
            if (attributes(current).st_dev != device) throw ToolAccessDenied("Mounted paths are outside workspace authority");
        }
        return current;
    }

    // Hidden folders remain inaccessible to ordinary workspace tools.
    std::optional<FileHandle> skill_path(const std::string& path, bool folder, std::stop_token cancel) const {
        constexpr std::string_view prefix = ".agents/skills";
        if (path.size() > 4096 || (path != prefix && !path.starts_with(".agents/skills/")))
            throw ToolAccessDenied("Invalid workspace skill path");
        auto current = open(".", O_RDONLY | O_DIRECTORY);
        const std::filesystem::path relative(path);
        for (auto part = relative.begin(); part != relative.end(); ++part) {
            check_cancel(cancel);
            if (part != relative.begin() && !visible_component(part->native()))
                throw ToolAccessDenied("Invalid skill path component");
            const bool directory = folder || std::next(part) != relative.end();
            struct stat observed{};
            if (::fstatat(current.get(), part->c_str(), &observed, AT_SYMLINK_NOFOLLOW) != 0) {
                if (errno == ENOENT && folder && path == prefix) return std::nullopt;
                throw ToolFileError("Cannot inspect the skill path");
            }
            if (observed.st_dev != device || (directory ? !S_ISDIR(observed.st_mode) :
                !S_ISREG(observed.st_mode) || observed.st_nlink != 1))
                throw ToolAccessDenied("Unsafe skill source");
            current = FileHandle(::openat(current.get(), part->c_str(), O_RDONLY | O_CLOEXEC |
                O_NOFOLLOW | O_NONBLOCK | (directory ? O_DIRECTORY : 0)));
            if (file_identity(attributes(current)) != file_identity(observed))
                throw ToolContentConflict("Skill path changed during discovery");
        }
        return current;
    }

    WorkspaceSnapshot snapshot(const std::string& path, const FileHandle& file, std::stop_token cancel) const {
        const auto content = read_text(file, file_limit, cancel);
        const auto expected = file_identity(attributes(file));
        if (file_identity(attributes(open(path, O_RDONLY))) != expected)
            throw ToolContentConflict("Workspace file moved during observation");
        return {path, content, id, expected, context_digest(content)};
    }
};

PosixWorkspaceFiles::PosixWorkspaceFiles(const std::string& root) : impl_(std::make_unique<Impl>(root)) {}
PosixWorkspaceFiles::~PosixWorkspaceFiles() = default;
const std::string& PosixWorkspaceFiles::identity() const { return impl_->id; }
const std::string& PosixWorkspaceFiles::root_path() const { return impl_->root; }

// Observe only the current checkout, without invoking Git, interpreting config,
// following symlinks or using unverified gitdir pointers.
PosixGitCheckout PosixWorkspaceFiles::git_checkout(std::stop_token cancel) const {
    check_cancel(cancel);
    const auto root=impl_->open(".",O_RDONLY|O_DIRECTORY);
    struct stat meta{};
    if(::fstatat(root.get(),".git",&meta,AT_SYMLINK_NOFOLLOW)!=0){
        if(errno==ENOENT)return {"absent",{},{},{}};
        throw ToolFileError("Cannot inspect Git metadata");
    }
    constexpr int flags=O_RDONLY|O_CLOEXEC|O_NOFOLLOW|O_NONBLOCK;
    const auto read=[&](int base,const std::string& relative,std::size_t limit)->std::optional<std::string>{
        const std::filesystem::path path(relative);
        FileHandle current(::openat(base,".",flags|O_DIRECTORY));
        for(auto it=path.begin();it!=path.end();++it){
            check_cancel(cancel);
            const bool leaf=std::next(it)==path.end();
            struct stat entry{};
            if(::fstatat(current.get(),it->c_str(),&entry,AT_SYMLINK_NOFOLLOW)!=0){
                if(errno==ENOENT)return {};
                throw ToolFileError("Cannot inspect Git reference");
            }
            if(entry.st_dev!=impl_->device || (leaf?!S_ISREG(entry.st_mode):!S_ISDIR(entry.st_mode)))
                throw ToolAccessDenied("Unsafe Git reference");
            current=FileHandle(::openat(current.get(),it->c_str(),flags|(leaf?0:O_DIRECTORY)));
            if(file_identity(attributes(current))!=file_identity(entry))throw ToolContentConflict("Git reference changed");
        }
        auto text=read_text(current,limit,cancel);
        if(text.ends_with('\n'))text.pop_back();
        if(text.ends_with('\r'))text.pop_back();
        return text;
    };
    std::string identity=file_identity(meta);
    std::optional<FileHandle> admin;
    std::optional<FileHandle> common;
    if(S_ISREG(meta.st_mode)){
        // Only accept standard linked worktrees. Never open a path supplied
        // by commondir or the reverse pointer. Both must match our anchors.
        namespace fs=std::filesystem;
        const auto pointer=read(root.get(),".git",4096);
        if(!pointer||!pointer->starts_with("gitdir: ")||pointer->find_first_of("\r\n")!=std::string::npos)
            throw ToolFileError("Invalid Git pointer");
        identity+=":"+context_digest(*pointer);
        const auto resolve=[](fs::path base,const fs::path& target){
            if(target.is_absolute())base=target.root_path();
            bool descended=false;
            for(const auto& part:target.relative_path()){
                if(part==".")continue;
                if(part==".."){
                    if(descended)throw ToolAccessDenied("Ambiguous Git path");
                    base=base.parent_path();
                }else{
                    descended=true;
                    base/=part;
                }
            }
            return base;
        };
        const auto location=resolve(impl_->root,pointer->substr(8));
        const auto shared=location.parent_path().parent_path();
        if(location.parent_path().filename()!="worktrees"||location.filename().empty())
            return {"gitfile",{},{},identity};
        FileHandle current(::open("/",flags|O_DIRECTORY));
        for(const auto& part:shared.relative_path()){
            check_cancel(cancel);
            current=FileHandle(::openat(current.get(),part.c_str(),flags|O_DIRECTORY));
        }
        common.emplace(std::move(current));
        const FileHandle entries(::openat(common->get(),"worktrees",flags|O_DIRECTORY));
        admin.emplace(::openat(entries.get(),location.filename().c_str(),flags|O_DIRECTORY));
        for(const auto* handle:{&*common,&*admin}){
            const auto status=attributes(*handle);
            if(status.st_dev!=impl_->device||status.st_uid!=::geteuid())
                throw ToolAccessDenied("Untrusted worktree metadata");
            identity+=":"+file_identity(status);
        }
        const auto back=read(admin->get(),"gitdir",4096);
        const auto dir=read(admin->get(),"commondir",4096);
        if(!back||!dir||*dir!="../.."||resolve(location,*back)!=fs::path(impl_->root)/".git")
            throw ToolAccessDenied("Unverified Git worktree");
    }else{
        if(!S_ISDIR(meta.st_mode)||meta.st_dev!=impl_->device)
            throw ToolAccessDenied("Unsafe Git directory");
        common.emplace(::openat(root.get(),".git",flags|O_DIRECTORY));
        if(file_identity(attributes(*common))!=identity)
            throw ToolContentConflict("Git directory changed");
    }
    // A remote can be replaced without changing HEAD. Keep the local
    // configuration binding private: neither values nor their digests
    // belong in the provider request, approval payload or event stream.
    // Do not follow includes, run helpers or expand URL rewrites.
    const auto bind_config=[&](int base,const char* name){
        const auto config=read(base,name,1024*1024);
        identity+=":"+(config ? context_digest(*config) : std::string("absent"));
    };
    bind_config(common->get(),"config");
    bind_config(admin?admin->get():common->get(),"config.worktree");
    const auto oid=[](const std::string& value){
        return (value.size()==40||value.size()==64)&&value.find_first_not_of("0123456789abcdef")==std::string::npos;
    };
    const auto head=read(admin?admin->get():common->get(),"HEAD",1024);
    if(!head)throw ToolFileError("Missing Git HEAD");
    if(oid(*head))return {"detached",{},*head,identity};
    if(!head->starts_with("ref: refs/heads/"))throw ToolFileError("Unsupported Git HEAD");
    const auto ref=head->substr(5);
    if(ref.ends_with('/')||ref.find("//")!=std::string::npos||ref.find("..")!=std::string::npos||
       ref.find("@{")!=std::string::npos||ref.ends_with('.')||ref.find_first_of(" ~^:?*[\\")!=std::string::npos||
       std::ranges::any_of(ref,[](unsigned char c){return c<32||c==127;}))
        throw ToolAccessDenied("Invalid Git reference");
    for(const auto& part:std::filesystem::path(ref))
        if(part.native().starts_with('.')||part.native().ends_with(".lock"))
            throw ToolAccessDenied("Invalid Git component");
    auto value=read(common->get(),ref,1024);
    if(!value){
        if(const auto packed=read(common->get(),"packed-refs",4*1024*1024)){
            std::string_view rest=*packed;
            while(!rest.empty()){
                check_cancel(cancel);
                const auto end=rest.find('\n');
                const auto line=rest.substr(0,end);
                const auto split=line.find(' ');
                if(split!=line.npos&&line.substr(split+1)==ref){
                    value=std::string(line.substr(0,split));
                    break;
                }
                if(end==rest.npos)break;
                rest.remove_prefix(end+1);
            }
        }
    }
    if(value&&!oid(*value))throw ToolFileError("Unsupported Git revision");
    return {value?"branch":"unresolved",head->substr(16),value.value_or(""),identity};
}

std::optional<WorkspaceSnapshot> PosixWorkspaceFiles::root_instructions(std::stop_token cancel) const {
    return directory_instructions(".", cancel);
}

std::optional<WorkspaceSnapshot> PosixWorkspaceFiles::directory_instructions(
    const std::string& directory, std::stop_token cancel) const {
    check_cancel(cancel);
    const auto parent = impl_->open(directory, O_RDONLY | O_DIRECTORY);
    constexpr auto name = "AGENTS.md";
    struct stat entry{};
    if (::fstatat(parent.get(), name, &entry, AT_SYMLINK_NOFOLLOW) != 0) {
        if (errno == ENOENT) return std::nullopt;
        throw ToolFileError("Cannot inspect repository instructions");
    }
    if (!S_ISREG(entry.st_mode) || entry.st_nlink != 1 || entry.st_dev != impl_->device)
        throw ToolAccessDenied("Unsafe repository instruction file");
    const auto path = directory == "." ? std::string(name) : directory + "/" + name;
    const auto file = impl_->open(path, O_RDONLY);
    const auto content = read_text(file, 16384, cancel);
    const auto current = attributes(impl_->open(path, O_RDONLY));
    if (file_identity(entry) != file_identity(attributes(file)) ||
        file_identity(entry) != file_identity(current) || !same_file_version(entry, current))
        throw ToolContentConflict("Repository instructions changed during observation");
    return WorkspaceSnapshot{path, content, identity(), file_identity(entry), context_digest(content)};
}

WorkspaceListing PosixWorkspaceFiles::browse_files(const std::string& path, std::stop_token cancel) const {
    return enumerate(path, cancel, false);
}

std::optional<std::string> PosixWorkspaceFiles::instruction_directory_identity(
    const std::string& path, std::stop_token cancel) const {
    const auto directory = impl_->skill_path(path, true, cancel);
    if (!directory) return std::nullopt;
    return file_identity(attributes(*directory));
}

std::optional<WorkspaceSnapshot> PosixWorkspaceFiles::instruction_file(
    const std::string& path, std::stop_token cancel) const {
    const auto file = impl_->skill_path(path, false, cancel);
    const auto expected = attributes(*file);
    const auto content = read_text(*file, 16384, cancel);
    const auto verified = attributes(*impl_->skill_path(path, false, cancel));
    if (file_identity(expected) != file_identity(verified) || !same_file_version(expected, verified))
        throw ToolContentConflict("Skill source changed during observation");
    return WorkspaceSnapshot{path, content, identity(), file_identity(expected), context_digest(content)};
}

WorkspaceListing PosixWorkspaceFiles::list_files(const std::string& path, std::stop_token cancel) const {
    return enumerate(path, cancel, true);
}

WorkspaceListing PosixWorkspaceFiles::enumerate(const std::string& path, std::stop_token cancel, bool skills) const {
    auto selected = skills ? impl_->skill_path(path, true, cancel) :
        std::optional<FileHandle>(impl_->open(path, O_RDONLY | O_DIRECTORY));
    if (!selected) throw ToolContentConflict("Skill directory disappeared during discovery");
    const auto& handle = *selected;
    const auto before = attributes(handle);
    const int descriptor = ::fcntl(handle.get(), F_DUPFD_CLOEXEC, 3);
    if (descriptor < 0) throw ToolFileError("Cannot inspect the workspace directory");
    auto* stream = ::fdopendir(descriptor);
    if (!stream) { ::close(descriptor); throw ToolFileError("Cannot inspect the workspace directory"); }
    const std::unique_ptr<DIR, int(*)(DIR*)> directory(stream, ::closedir);
    WorkspaceListing result;
    for (;;) {
        check_cancel(cancel);
        errno = 0;
        const auto* entry = ::readdir(directory.get());
        if (!entry) {
            if (errno) throw ToolFileError("Cannot enumerate the workspace directory");
            break;
        }
        const std::string name = entry->d_name;
        if (!visible_component(name)) continue;
        struct stat status{};
        if (::fstatat(handle.get(), name.c_str(), &status, AT_SYMLINK_NOFOLLOW) != 0 ||
            status.st_dev != impl_->device ||
            (!S_ISDIR(status.st_mode) && !(S_ISREG(status.st_mode) && status.st_nlink == 1))) {
            if (skills) throw ToolAccessDenied("Unsafe or unavailable skill entry");
            continue;
        }
        if (result.entries.size() == 1000) { result.truncated = true; break; }
        result.entries.push_back({name, S_ISDIR(status.st_mode) ? "directory" : "file"});
    }
    if (skills && !same_file_version(before, attributes(handle)))
        throw ToolContentConflict("Skill directory changed during discovery");
    std::ranges::sort(result.entries, {}, &WorkspaceEntry::name);
    return result;
}

WorkspaceSearch PosixWorkspaceFiles::search_files(const std::string& query, const std::string& path,
    std::size_t limit, std::stop_token cancel, std::string_view filename) const {
    check_cancel(cancel);
    if (query.empty() || query.size() > 256 || !valid_text(query) ||
        query.find_first_of("\r\n") != query.npos || !limit || limit > 40)
        throw std::invalid_argument("Expected a single line query and a result limit of 1 to 40");
    if (path != ".") {
        validate_path(path);
        if (path.find("//") != path.npos || !valid_text(path)) throw ToolAccessDenied("Invalid directory");
    }
    WorkspaceSearch result;
    PathIgnore ignore;
    ignore.begin_repository(".");
    std::size_t steps = 0, entries = 0, directories = 0, bytes = 0, output = 0;
    const auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(5);
    const auto stop = [&](const char* cause) {
        result.truncated = true;
        result.limits.push_back(cause);
        return false;
    };
    // Read only fixed metadata names, never a model-supplied hidden path.
    // A link or unreadable ignore file must not silently widen coverage.
    const auto load = [&](const std::string& scope) {
        const auto dir = impl_->open(scope, O_RDONLY | O_DIRECTORY);
        const auto metadata = [&](int parent, const char* name, int priority) {
            const int fd = ::openat(parent, name, O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK);
            if (fd < 0 && errno == ENOENT) return;
            FileHandle file(fd);
            if (attributes(file).st_dev != impl_->device) throw ToolAccessDenied("Invalid ignore metadata");
            ignore.add(scope, priority, read_text(file, 32768, cancel));
        };
        struct stat git{};
        if (::fstatat(dir.get(), ".git", &git, AT_SYMLINK_NOFOLLOW) == 0) {
            if (S_ISDIR(git.st_mode)) {
                const int flags = O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC;
                FileHandle repo(::openat(dir.get(), ".git", flags));
                if (attributes(repo).st_dev != impl_->device) throw ToolAccessDenied("Invalid repository metadata");
                const int info = ::openat(repo.get(), "info", flags);
                if (info >= 0 || errno != ENOENT) {
                    FileHandle folder(info);
                    if (attributes(folder).st_dev != impl_->device) throw ToolAccessDenied("Invalid repository metadata");
                    metadata(folder.get(), "exclude", -1);
                }
            } else if (!S_ISREG(git.st_mode)) throw ToolAccessDenied("Invalid repository metadata");
        } else if (errno != ENOENT) throw ToolFileError("Cannot inspect repository metadata");
        metadata(dir.get(), ".gitignore", 0);
        metadata(dir.get(), ".ignore", 1);
        metadata(dir.get(), ".rgignore", 2);
    };
    const auto scan = [&](const std::string& name) {
        if (result.scanned_files >= 4096) return stop("files");
        std::string text;
        try {
            const auto file = impl_->open(name, O_RDONLY);
            const auto status = attributes(file);
            if (status.st_size < 0 || static_cast<std::uint64_t>(status.st_size) > file_limit)
                throw ToolFileError("File too large");
            if (bytes + status.st_size > 16 * file_limit) return stop("bytes");
            bytes += status.st_size;
            text = read_text(file, file_limit, cancel);
            if (file_identity(attributes(impl_->open(name, O_RDONLY))) != file_identity(status))
                throw ToolContentConflict("Search target moved");
        } catch (const ToolFileError&) {
            ++result.skipped_entries;
            return true;
        }
        ++result.scanned_files;
        std::int64_t line = 1;
        for (std::size_t start = 0; start < text.size(); ++line) {
            check_cancel(cancel);
            const auto end = text.find('\n', start);
            const auto row = std::string_view(text).substr(start, end - start);
            const auto hit = row.find(query);
            if (hit != row.npos) {
                if (result.matches.size() == limit) return stop("matches");
                auto first = hit > 64 ? hit - 64 : 0;
                auto last = std::min(row.size(), hit + query.size() + 96);
                const auto continuation = [&](std::size_t i) {
                    return i < row.size() && (static_cast<unsigned char>(row[i]) & 0xc0) == 0x80;
                };
                while (continuation(first)) ++first;
                while (continuation(last)) --last;
                auto preview = std::string(row.substr(first, last - first));
                output += nlohmann::json(name).dump().size() + nlohmann::json(preview).dump().size() + 80;
                if (output > 8192) return stop("output");
                result.matches.push_back({name, std::move(preview), line, first != 0 || last != row.size()});
            }
            if (end == text.npos) break;
            start = end + 1;
        }
        return true;
    };
    const auto walk = [&](auto&& self, const std::string& dir, unsigned depth) -> bool {
        if (depth > 48 || ++directories > 1024) return stop("directories");
        const auto checkpoint = ignore.checkpoint();
        load(dir);
        auto listing = browse_files(dir, cancel);
        std::ranges::sort(listing.entries, workspace_search_order);
        for (const auto& item : listing.entries) {
            check_cancel(cancel);
            if (std::chrono::steady_clock::now() >= deadline) return stop("time");
            if (++entries > 12000) return stop("entries");
            if (!valid_text(item.name)) { ++result.skipped_entries; continue; }
            const auto child = dir == "." ? item.name : dir + "/" + item.name;
            const bool directory = item.kind == "directory";
            // Exclude irrelevant files before matching rules. Every directory
            // and candidate still passes through the normal ignore checks.
            if (!directory && !filename.empty() && item.name != filename) continue;
            if (ignore.ignored(child, directory, steps, cancel)) { ++result.ignored_entries; continue; }
            if (directory ? !self(self, child, depth + 1) : !scan(child)) return false;
        }
        ignore.restore(checkpoint);
        return !listing.truncated || stop("listing");
    };
    try {
        // Preserve all ancestor rules when starting inside a subdirectory.
        if (path != ".") {
            std::string scope = ".";
            for (const auto& part : std::filesystem::path(path)) {
                load(scope);
                const auto parent = browse_files(scope, cancel);
                if (!std::ranges::any_of(parent.entries, [&](const auto& entry) {
                    return entry.kind == "directory" && entry.name == part.native();
                })) throw ToolAccessDenied("Use an exact visible directory name");
                scope = scope == "." ? part.string() : scope + "/" + part.string();
                if (ignore.ignored(scope, true, steps, cancel)) throw ToolAccessDenied("Ignored search path");
            }
        }
        walk(walk, path, 0);
    } catch (const IgnoreMetadataBudgetExceeded&) { stop("ignore_metadata"); }
      catch (const GlobMatchBudgetExceeded&) { stop("ignore_matching"); }
    result.ignore_files = ignore.source_files();
    return result;
}

WorkspaceFile PosixWorkspaceFiles::browse_file(const std::string& path, std::stop_token cancel) const {
    return {path, read_text(impl_->open(path, O_RDONLY), preview_limit, cancel)};
}

WorkspaceSnapshot PosixWorkspaceFiles::snapshot_file(const std::string& path, std::stop_token cancel) const {
    return impl_->snapshot(path, impl_->open(path, O_RDONLY), cancel);
}

WorkspaceEditPlan PosixWorkspaceFiles::plan_replacement(const std::string& path, const std::string& old_text,
    const std::string& new_text, std::size_t expected, std::stop_token cancel, const PosixEditVersions* versions) const {
    if (old_text.empty() || old_text.size() > file_limit || new_text.size() > file_limit ||
        !valid_text(old_text) || !valid_text(new_text) || expected < 1 || expected > 1024)
        throw std::invalid_argument("Invalid edit replacement or occurrence count");
    if (old_text == new_text) throw ToolContentConflict("Replacement makes no change");
    const auto parent_path = std::filesystem::path(path).parent_path();
    auto [parent, before] = [&] {
        try {
            auto directory = impl_->open(parent_path.empty() ? "." : parent_path, O_RDONLY | O_DIRECTORY);
            return std::pair{std::move(directory), snapshot_file(path, cancel)};
        } catch (const ToolFileError&) {
            if (!versions || !versions->observed(path)) throw;
        } catch (const ToolAccessDenied&) {
            if (!versions || !versions->observed(path)) throw;
        } catch (const ToolContentConflict&) {
            if (!versions || !versions->observed(path)) throw;
        }
        throw ToolEditObservationStale("Observed file is no longer available for editing");
    }();
    if (versions) versions->verify(before, [&](const std::filesystem::path& prior) {
        check_cancel(cancel);
        // Resolve directories through the workspace descriptor. Never open
        // the former file, which could now be a device, FIFO or symlink.
        const auto matches = [&](int dir) {
            struct stat entry{};
            if (::fstatat(dir, prior.filename().c_str(), &entry, AT_SYMLINK_NOFOLLOW) != 0) {
                if (errno == ENOENT) return false;
                throw ToolEditObservationStale("Cannot verify earlier workspace entry");
            }
            return S_ISREG(entry.st_mode) && file_identity(entry) == before.file_id;
        };
        if (prior.parent_path() == parent_path) return matches(parent.get());
        try {
            const auto directory = impl_->open(prior.has_parent_path() ? prior.parent_path() : ".",
                                               O_RDONLY | O_DIRECTORY);
            return matches(directory.get());
        } catch (const MissingWorkspaceEntry&) {
            return false;
        } catch (const ToolFileError&) {
            throw ToolEditObservationStale("Cannot verify earlier workspace directory");
        } catch (const ToolAccessDenied&) {
            throw ToolEditObservationStale("Earlier workspace directory became inaccessible");
        }
    });
    std::string after;
    std::size_t previous = 0, count = 0;
    for (auto match = before.content.find(old_text); match != std::string::npos;
        match = before.content.find(old_text, previous)) {
        check_cancel(cancel);
        if (++count > expected) throw ToolEditTooManyMatches("Replacement matches more occurrences than requested");
        if (match - previous + new_text.size() > file_limit - after.size())
            throw ToolFileError("Planned edit exceeds the text limit");
        after.append(before.content, previous, match - previous);
        after += new_text;
        previous = match + old_text.size();
    }
    if (count != expected) throw ToolEditLiteralMismatch("Replacement occurrence count differs");
    if (before.content.size() - previous > file_limit - after.size())
        throw ToolFileError("Planned edit exceeds the text limit");
    after.append(before.content, previous, std::string::npos);
    auto hash = context_digest(after);
    return {std::move(before), std::move(after), std::move(hash), count, file_identity(attributes(parent))};
}

WorkspaceSnapshot PosixWorkspaceFiles::execute_creation(PersistenceService& store, const std::string& operation,
    const std::string& run, const std::string& path, const std::string& content,
    std::int64_t expiry, std::stop_token cancel, InstructionPrecondition guidance,
    const std::string& expected_parent) const {
    using Json = nlohmann::json;
    check_cancel(cancel);
    validate_path(path);
    if (content.size() > file_limit || !valid_text(content)) throw ToolFileError("Invalid file content");
    const std::filesystem::path relative(path);
    const auto parent_path = relative.has_parent_path() ? relative.parent_path() : std::filesystem::path(".");
    const auto name = relative.filename().string();
    const auto parent = impl_->open(parent_path,O_DIRECTORY|O_RDONLY);
    const auto parent_id = file_identity(attributes(parent));
    if(!expected_parent.empty()&&parent_id!=expected_parent)throw ToolContentConflict("Creation parent changed");
    struct stat existing{};
    if (::fstatat(parent.get(),name.c_str(),&existing,AT_SYMLINK_NOFOLLOW)==0)
        throw ToolCreationTargetExists("File already exists");
    if (errno!=ENOENT) throw ToolFileError("Cannot inspect file");
    const auto digest = context_digest(content);
    OperationSpec spec{run,identity(),"create_file",Json{
        {"workspace_id",identity()},{"folder_id",identity()},{"workspace_revision",1},
        {"target_workspace_id",identity()},{"path",path},{"parent_id",parent_id},
        {"before_exists",false},{"before_content",""},{"after_content",content},{"after_sha256",digest}}.dump()};
    guidance.validate();
    if (guidance.verify) {
        auto payload=Json::parse(spec.arguments_json);
        payload["repository_guidance"]=Json::parse(guidance.metadata_json);
        spec.arguments_json=payload.dump();
    }
    PermissionWaiter(store).acquire(operation,spec,expiry,cancel);
    bool created=false;
    WorkspaceSnapshot actual;
    try {
        check_cancel(cancel);
        if (guidance.verify) guidance.verify(cancel);
        if (guidance.before_effect) guidance.before_effect(operation,cancel);
        const auto current=impl_->open(parent_path,O_DIRECTORY|O_RDONLY);
        if (file_identity(attributes(current))!=parent_id) throw ToolContentConflict("Parent changed");
        check_cancel(cancel);
        const int fd=::openat(current.get(),name.c_str(),O_CREAT|O_EXCL|O_NOFOLLOW|O_RDWR|O_CLOEXEC,0600);
        if (fd<0 && errno==EEXIST) throw ToolCreationTargetExists("File already exists");
        FileHandle file(fd);
        created=true;
#ifdef XMIND_REMOVAL_CRASH_CONTRACT
        if(after_first_file_effect)after_first_file_effect();
#endif
        // O_EXCL already published a new file. Finish this bounded write and
        // verify its receipt even if Stop arrives after creation.
        for (std::size_t pos=0;pos<content.size();) {
            const auto n=::write(fd,content.data()+pos,content.size()-pos);
            if (n<0 && errno==EINTR) continue;
            if (n<=0) throw ToolFileError("Write failed");
            pos+=static_cast<std::size_t>(n);
        }
        if (::fsync(fd)!=0) throw ToolFileError("Sync failed");
        actual=impl_->snapshot(path,file,{});
        if (actual.content!=content) throw ToolContentConflict("Created file changed");
    } catch (...) {
        try {
            store.finish_operation(operation,created?OperationState::uncertain:OperationState::failed,
                created?R"({"reason":"file_creation_uncertain"})":R"({"reason":"creation_precondition_failed"})").get();
        } catch (...) { throw EditOutcomeUnrecorded("Creation failure could not be recorded"); }
        if (created) throw ToolMutationUncertain("Check the created file before retrying");
        throw;
    }
    try {
        store.finish_operation(operation,OperationState::succeeded,Json{{"path",path},{"workspace_id",identity()},
            {"parent_id",parent_id},{"file_id",actual.file_id},{"after_sha256",digest},{"size",content.size()}}.dump()).get();
    } catch (...) { throw EditOutcomeUnrecorded("Creation outcome could not be recorded"); }
    return actual;
}

namespace {
bool move_exclusive(int dir,const std::string& from,const std::string& to){
#if defined(__APPLE__)
    return ::renameatx_np(dir,from.c_str(),dir,to.c_str(),RENAME_EXCL)==0;
#elif defined(__linux__) && defined(SYS_renameat2)
    return ::syscall(SYS_renameat2,dir,from.c_str(),dir,to.c_str(),RENAME_NOREPLACE)==0;
#else
    return false;
#endif
}
}

// Only the owner that discovered the crash can attempt this rollback.
// Never scan for staging files or replay the approved deletion.
void PosixWorkspaceFiles::recover_interrupted_removals(PersistenceService& store) const {
    using Json=nlohmann::json;
    for(const auto& id:store.take_interrupted_removals()){
        const auto op=store.operation(id).get();
        if(op.state!=OperationState::uncertain||op.spec.workspace!=identity()||op.spec.tool!="patch_file"||
           op.result_json!=R"({"reason":"server_restart"})"||op.decision_actor.empty())continue;
        const auto state=store.run(op.spec.run_id).get().state;
        if(state!=RunState::failed&&state!=RunState::cancelled)continue;
        try{
            const auto args=Json::parse(op.spec.arguments_json);
            const auto patch=args.at("patch_id").get<std::string>();
            if(patch.empty()||patch.size()>96||patch.find_first_not_of("0123456789abcdef")!=patch.npos||
               id!=patch+"-0"||args.at("posix_removal_version")!=1||args.at("patch_index")!=0||
               args.at("patch_file_count")!=1||args.at("action")!="delete"||args.at("workspace_id")!=identity()||
               args.at("target_workspace_id")!=identity()||args.at("folder_id")!=identity()||
               args.at("before_exists")!=true||args.at("after_exists")!=false)continue;
            const auto path=args.at("path").get<std::string>();
            validate_path(path);
            const auto bytes=args.at("before_content").get<std::string>();
            if(bytes.size()>file_limit||args.at("before_sha256")!=context_digest(bytes))continue;
            const auto target=std::filesystem::path(path);
            const auto folder=target.has_parent_path()?target.parent_path():std::filesystem::path(".");
            const auto parent=impl_->open(folder,O_DIRECTORY|O_RDONLY);
            if(file_identity(attributes(parent))!=args.at("parent_id").get<std::string>())continue;
            const auto name=target.filename().string(), staged=".xmind-restore-"+patch;
            const int dir=parent.get();
            struct stat entry{};
            const bool moved=::fstatat(dir,staged.c_str(),&entry,AT_SYMLINK_NOFOLLOW)==0;
            if(!moved&&errno!=ENOENT)continue;
            const auto& source=moved?staged:name;
            const auto matches=[&]{
                return ::fstatat(dir,source.c_str(),&entry,AT_SYMLINK_NOFOLLOW)==0&&
                    S_ISREG(entry.st_mode)&&entry.st_nlink==1&&file_identity(entry)==args.at("file_id").get<std::string>();
            };
            if(!matches())continue;
            FileHandle file(::openat(dir,source.c_str(),O_RDONLY|O_CLOEXEC|O_NOFOLLOW|O_NONBLOCK));
            if(::flock(file.get(),LOCK_EX|LOCK_NB)!=0||file_identity(attributes(file))!=args.at("file_id").get<std::string>()||
               read_text(file,file_limit,{})!=bytes||
               file_identity(attributes(impl_->open(folder,O_DIRECTORY|O_RDONLY)))!=args.at("parent_id").get<std::string>()||
               !matches())continue;
            if(moved&&!move_exclusive(dir,staged,name))continue;
            if(impl_->snapshot(path,file,{}).content!=bytes)continue;
        }catch(const Json::exception&){continue;}
         catch(const std::runtime_error&){continue;} // Leave ambiguous effects quarantined.
        store.record_removal_rollback(id,identity()).get();
    }
}

void PosixWorkspaceFiles::execute_removal(PersistenceService& store,const std::string& patch,
    const std::string& run,const WorkspaceRemovalPlan& plan,std::int64_t expiry,
    std::stop_token cancel,InstructionPrecondition guidance) const {
    using Json=nlohmann::json;
    const auto& before=plan.before;
    validate_path(before.path);
    if(patch.empty()||patch.size()>96||patch.find_first_not_of("0123456789abcdef")!=patch.npos||
       identity()!=before.workspace_id||plan.parent_id.empty()||before.file_id.empty()||
       before.content.size()>file_limit||before.content_sha256!=context_digest(before.content))
        throw ToolAccessDenied("Invalid removal proposal");
    const auto id=patch+"-0";
    const std::filesystem::path path(before.path);
    const auto folder=path.has_parent_path()?path.parent_path():std::filesystem::path(".");
    const auto name=path.filename().string();
    const auto parent=impl_->open(folder,O_DIRECTORY|O_RDONLY);
    const auto file=impl_->open(path,O_RDONLY);
    const auto verify=[&]{
        if(file_identity(attributes(parent))!=plan.parent_id||
           file_identity(attributes(impl_->open(folder,O_DIRECTORY|O_RDONLY)))!=plan.parent_id||
           file_identity(attributes(file))!=before.file_id||
           impl_->snapshot(before.path,file,cancel).content!=before.content)
            throw ToolContentConflict("Created file or parent changed");
    };
    verify();
    Json args={{"patch_id",patch},{"patch_index",0},{"patch_file_count",1},{"action","delete"},{"posix_removal_version",1},
        {"workspace_id",identity()},{"target_workspace_id",identity()},{"folder_id",identity()},{"workspace_revision",1},
        {"path",before.path},{"parent_id",plan.parent_id},{"file_id",before.file_id},{"before_exists",true},
        {"after_exists",false},{"before_content",before.content},{"before_sha256",before.content_sha256},{"after_content",""}};
    guidance.validate();
    if(guidance.verify)args["repository_guidance"]=Json::parse(guidance.metadata_json);
    const auto receipt=Json{{"operation_id",id},{"state","succeeded"},{"action","delete"},{"workspace_id",identity()},
        {"path",before.path},{"file_id",before.file_id},{"parent_id",plan.parent_id},{"after_exists",false},
        {"removed_sha256",before.content_sha256},{"removed_size",before.content.size()}}.dump();
    const auto staged=".xmind-restore-"+patch;
    const int dir=parent.get();
    PermissionWaiter(store).acquire(id,{run,identity(),"patch_file",args.dump()},expiry,cancel);
    auto finish=[&](OperationState state,const std::string& body){
        try{store.finish_operation(id,state,body).get();}
        catch(...){throw EditOutcomeUnrecorded("Cannot record removal outcome");}
    };
    bool moved=false;
    try{
        if(guidance.verify)guidance.verify(cancel);
        if(guidance.before_effect)guidance.before_effect(id,cancel);
        if(::flock(file.get(),LOCK_EX|LOCK_NB)!=0)throw ToolContentConflict("File busy");
        verify();
        check_cancel(cancel);
        // Never unlink the public name. Claim its entry without overwriting
        // a sibling, then verify what actually moved before removing it.
#ifdef XMIND_REMOVAL_CRASH_CONTRACT
        if(patch.starts_with("deadcafe"))::_exit(86);
#endif
        if(!move_exclusive(dir,name,staged))throw ToolContentConflict("Cannot isolate removal target");
        moved=true;
#ifdef XMIND_REMOVAL_CRASH_CONTRACT
        if(patch.starts_with("deadbeef"))::_exit(86);
#endif
        struct stat entry{};
        if(file_identity(attributes(impl_->open(folder,O_DIRECTORY|O_RDONLY)))!=plan.parent_id||
           read_text(file,file_limit,cancel)!=before.content||
           ::fstatat(dir,staged.c_str(),&entry,AT_SYMLINK_NOFOLLOW)!=0||
           !S_ISREG(entry.st_mode)||entry.st_nlink!=1||file_identity(entry)!=before.file_id)
            throw ToolContentConflict("Removal target changed");
        check_cancel(cancel);
        if(::unlinkat(dir,staged.c_str(),0)!=0)throw ToolFileError("Cannot remove verified file");
#ifdef XMIND_REMOVAL_CRASH_CONTRACT
        if(patch.starts_with("deadfade"))::_exit(86);
#endif
    }catch(...){
        if(moved&&!move_exclusive(dir,staged,name)){
            finish(OperationState::uncertain,R"({"reason":"file_effect_uncertain"})");
            throw ToolMutationUncertain("Cannot restore staged file without overwriting another entry");
        }
        finish(OperationState::failed,R"({"reason":"removal_precondition_failed"})");
        throw;
    }
    finish(OperationState::succeeded,receipt);
}

WorkspaceSnapshot PosixWorkspaceFiles::execute_edit(PersistenceService& store, const std::string& operation_id,
    const std::string& run_id, const WorkspaceEditPlan& plan, std::int64_t expires_unix_ms,
    std::stop_token cancel, InstructionPrecondition guidance) const {
    return execute_approved_workspace_edit(store, operation_id, run_id, identity(), identity(), identity(), 1,
        plan, expires_unix_ms, cancel, std::move(guidance),
        [this](const WorkspaceEditPlan& approved, std::stop_token token) { return apply_plan(approved, token); });
}

WorkspaceSnapshot PosixWorkspaceFiles::apply_plan(const WorkspaceEditPlan& plan, std::stop_token cancel) const {
    check_cancel(cancel);
    if (plan.before.workspace_id != identity()) throw ToolAccessDenied("Edit belongs to another workspace");
    if (plan.before.content.size() > file_limit || plan.after_content.size() > file_limit ||
        plan.before.content == plan.after_content || !valid_text(plan.after_content) ||
        context_digest(plan.before.content) != plan.before.content_sha256 ||
        context_digest(plan.after_content) != plan.after_sha256)
        throw ToolContentConflict("Edit plan contents or hashes differ");
    const auto parent_path = std::filesystem::path(plan.before.path).parent_path();
    const auto file = impl_->open(plan.before.path, O_RDWR);
    if (::flock(file.get(), LOCK_EX | LOCK_NB) != 0) throw ToolContentConflict("Edit target is busy");
    const auto revalidate = [&] {
        const auto parent = impl_->open(parent_path.empty() ? "." : parent_path, O_RDONLY | O_DIRECTORY);
        const auto target = attributes(impl_->open(plan.before.path, O_RDONLY));
        if (file_identity(attributes(parent)) != plan.parent_id || file_identity(target) != plan.before.file_id ||
            target.st_nlink != 1 || !S_ISREG(target.st_mode))
            throw ToolContentConflict("Edit target or parent identity changed");
    };
    revalidate();
    const auto current = impl_->snapshot(plan.before.path, file, cancel);
    if (current.file_id != plan.before.file_id || current.content != plan.before.content)
        throw ToolContentConflict("Edit target contents changed");
    bool attempted = false;
    try {
        std::size_t offset = 0;
        // Stop is safe up to the first effect. After a successful pwrite,
        // finish the bounded edit including any truncate. Otherwise an old
        // suffix can remain attached to the newly written prefix.
        while (offset < plan.after_content.size()) {
            revalidate();
            if (!offset) check_cancel(cancel);
            attempted = true;
            const auto size = ::pwrite(file.get(), plan.after_content.data() + offset,
                plan.after_content.size() - offset, static_cast<off_t>(offset));
            if (size < 0 && errno == EINTR) continue;
            if (size <= 0) throw ToolFileError("Cannot write the edit target");
#ifdef XMIND_REMOVAL_CRASH_CONTRACT
            if (!offset && after_first_file_effect) after_first_file_effect();
#endif
            offset += static_cast<std::size_t>(size);
        }
        revalidate();
        if (!offset) check_cancel(cancel); // Empty replacement starts here.
        attempted = true;
        if (::ftruncate(file.get(), static_cast<off_t>(plan.after_content.size())) != 0 || ::fsync(file.get()) != 0)
            throw ToolFileError("Cannot finalize the edit target");
        auto actual = impl_->snapshot(plan.before.path, file, {});
        if (actual.file_id != plan.before.file_id || actual.content_sha256 != plan.after_sha256 ||
            actual.content != plan.after_content) throw ToolFileError("Edit readback differs from the approved plan");
        return actual;
    } catch (...) {
        if (attempted) throw ToolMutationUncertain("Edit may have changed the file; reconciliation is required");
        throw;
    }
}
}
