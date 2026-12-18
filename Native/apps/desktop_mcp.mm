#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#import <Security/Security.h>
#include "agentflow/mcp_wire.hpp"
#include "../src/desktop_control.hpp"
#include <fcntl.h>
#include <poll.h>
#include <sys/stat.h>
#include <unistd.h>
#include <iostream>
#include <type_traits>

namespace agentflow::desktop {
namespace {
// Accessibility trust can outlive the interactive login. Never infer an
// unlocked display from an active application or a focused AX element.
bool interactive_session(){
    NSDictionary* info=CFBridgingRelease(CGSessionCopyCurrentDictionary());
    if(!info)return false;
    id user=info[(__bridge NSString*)kCGSessionUserIDKey];
    id locked=info[@"CGSSessionScreenIsLocked"];
    return [user isEqual:@(geteuid())] &&
        [info[(__bridge NSString*)kCGSessionOnConsoleKey] isEqual:@YES] &&
        [info[(__bridge NSString*)kCGSessionLoginDoneKey] isEqual:@YES] &&
        (!locked || [locked isEqual:@NO]);
}
id attribute(id item,CFStringRef name){
    CFTypeRef value=nullptr;
    if(!item||CFGetTypeID((__bridge CFTypeRef)item)!=AXUIElementGetTypeID())return nil;
    auto ref=(__bridge AXUIElementRef)item;
    if(AXUIElementSetMessagingTimeout(ref,0.3)!=kAXErrorSuccess||
       AXUIElementCopyAttributeValue(ref,name,&value)!=kAXErrorSuccess)return nil;
    return CFBridgingRelease(value);
}
bool same(id a,id b){return a&&b&&CFEqual((__bridge CFTypeRef)a,(__bridge CFTypeRef)b);}
template<class T>
bool unchanged(id previous,id current,AXValueType type){
    T a{},b{};
    for(id value in @[previous?:NSNull.null,current?:NSNull.null])
        if(CFGetTypeID((__bridge CFTypeRef)value)!=AXValueGetTypeID())return false;
    if(!AXValueGetValue((__bridge AXValueRef)previous,type,&a)||
       !AXValueGetValue((__bridge AXValueRef)current,type,&b))return false;
    if constexpr(std::is_same_v<T,CGPoint>)return CGPointEqualToPoint(a,b);
    else return CGSizeEqualToSize(a,b);
}
bool textedit(NSRunningApplication* app){
    return [app.bundleIdentifier isEqualToString:@"com.apple.TextEdit"]&&
        [app.executableURL.path isEqualToString:@"/System/Applications/TextEdit.app/Contents/MacOS/TextEdit"];
}
bool identity(const struct stat& st){
    return S_ISREG(st.st_mode)&&st.st_nlink==1&&st.st_uid==geteuid();
}
struct Document {
    NSString* path;
    int file=-1;
    explicit Document(NSString* name){
        path=[NSFileManager.defaultManager.currentDirectoryPath stringByAppendingPathComponent:name];
        struct stat st{};
        if(lstat(path.fileSystemRepresentation,&st)==0&&identity(st)){
            file=open(path.fileSystemRepresentation,O_RDONLY|O_NOFOLLOW|O_CLOEXEC|O_NONBLOCK);
            struct stat opened{};
            if(file>=0&&(fstat(file,&opened)!=0||opened.st_dev!=st.st_dev||opened.st_ino!=st.st_ino)){
                close(file);
                file=-1;
            }
        }
    }
    ~Document(){if(file>=0)close(file);}
    Document(const Document&)=delete;
    bool valid(bool require_empty=false) const {
        struct stat disk{},held{};
        return file>=0&&fstat(file,&held)==0&&lstat(path.fileSystemRepresentation,&disk)==0&&
            identity(disk)&&disk.st_dev==held.st_dev&&disk.st_ino==held.st_ino&&(!require_empty||disk.st_size==0);
    }
};
struct Editor final: Target {
    const Document& doc;
    NSRunningApplication* app;
    id root,window,area,position,size;
    Editor(const Document& d,NSRunningApplication* running):doc(d),app(running){
        root=CFBridgingRelease(AXUIElementCreateApplication(app.processIdentifier));
        window=attribute(root,kAXFocusedWindowAttribute);
        area=attribute(root,kAXFocusedUIElementAttribute);
        position=attribute(window,kAXPositionAttribute);
        size=attribute(window,kAXSizeAttribute);
    }
    bool current() const override {
        if(!interactive_session()||!AXIsProcessTrusted()||!doc.valid()||app.terminated||!app.active||!textedit(app))return false;
        id location=attribute(window,kAXDocumentAttribute);
        if(![location isKindOfClass:NSString.class])return false;
        NSURL* url=[NSURL URLWithString:location];
        if(!url.isFileURL||url.host.length||![url.path isEqualToString:doc.path])return false;
        return same(attribute(window,kAXSubroleAttribute),@"AXStandardWindow")&&
            unchanged<CGPoint>(position,attribute(window,kAXPositionAttribute),kAXValueTypeCGPoint)&&
            unchanged<CGSize>(size,attribute(window,kAXSizeAttribute),kAXValueTypeCGSize)&&
            same(attribute(area,kAXRoleAttribute),@"AXTextArea")&&
            !same(attribute(area,kAXSubroleAttribute),@"AXSecureTextField")&&
            same(attribute(area,kAXWindowAttribute),window)&&
            same(attribute(root,kAXFocusedWindowAttribute),window)&&
            same(attribute(root,kAXFocusedUIElementAttribute),area)&&
            same(attribute(root,kAXFrontmostAttribute),@YES);
    }
    bool empty() const override {
        return interactive_session()&&doc.valid(true)&&same(attribute(area,kAXNumberOfCharactersAttribute),@0);
    }
    Insertion insert(std::string_view text,Clock::time_point deadline) override {
        NSString* value=[[NSString alloc] initWithBytes:text.data() length:text.size() encoding:NSUTF8StringEncoding];
        if(!value||!current()||!empty()||!same(attribute(window,kAXEditedAttribute),@NO))return Insertion::stopped;
        id selection=attribute(area,kAXSelectedTextRangeAttribute);
        CFRange range{};
        if(!selection||CFGetTypeID((__bridge CFTypeRef)selection)!=AXValueGetTypeID()||
           !AXValueGetValue((__bridge AXValueRef)selection,kAXValueTypeCFRange,&range)||
           range.location!=0||range.length!=0||!current()||!empty()||
           !same(attribute(root,kAXFocusedUIElementAttribute),area)||
           !same(attribute(root,kAXFrontmostAttribute),@YES))return Insertion::stopped;
        // This single-flight peer treats any pending request, cancellation or
        // disconnected owner as a stop before crossing the input boundary.
        pollfd control{STDIN_FILENO,POLLIN,0};
        if(!interactive_session()||!AXIsProcessTrusted()||poll(&control,1,0)!=0||Clock::now()>=deadline)return Insertion::stopped;
        // Address the exact AX object. Never send system-wide keys or replace the full document.
        return AXUIElementSetAttributeValue((__bridge AXUIElementRef)area,kAXSelectedTextAttribute,
            (__bridge CFStringRef)value)==kAXErrorSuccess?Insertion::attempted:Insertion::uncertain;
    }
    bool matches(std::string_view text) const override {
        NSString* expected=[[NSString alloc] initWithBytes:text.data() length:text.size() encoding:NSUTF8StringEncoding];
        if(!same(attribute(area,kAXNumberOfCharactersAttribute),@(expected.length)))return false;
        if(!current())return false;
        id value=attribute(area,kAXValueAttribute);
        return [value isKindOfClass:NSString.class]&&[value isEqualToString:expected]&&current();
    }
};
struct MacAdapter final: Adapter {
    std::unique_ptr<Document> doc;
    explicit MacAdapter(const std::string& file){
        if(!file.empty())doc=std::make_unique<Document>([NSString stringWithUTF8String:file.c_str()]);
    }
    bool session_active() const override {return interactive_session();}
    bool permitted() const override {return AXIsProcessTrusted();}
    std::unique_ptr<Target> focused() const override {
        if(!doc||!doc->valid()||!session_active()||!permitted())return {};
        auto app=NSWorkspace.sharedWorkspace.frontmostApplication;
        if(!textedit(app))return {};
        return std::make_unique<Editor>(*doc,app);
    }
    std::string nonce() const override {
        unsigned char bytes[16];
        if(SecRandomCopyBytes(kSecRandomDefault,sizeof(bytes),bytes)!=errSecSuccess)throw std::runtime_error("nonce");
        std::string token;
        constexpr char hex[]="0123456789abcdef";
        for(auto b:bytes){token+=hex[b>>4];token+=hex[b&15];}
        return token;
    }
};

void serve(Session& session){
    enum {initial,negotiated,ready} state=initial;
    McpLineStream stream([&](const McpWireMessage& message){
        @autoreleasepool {
            const auto& method=message.method;
            if(message.kind==McpMessageKind::notification){
                if(method=="notifications/initialized"&&state==negotiated)state=ready;
                if(method=="notifications/cancelled")session.release();
                return;
            }
            if(message.kind!=McpMessageKind::request)throw McpProtocolError("Unexpected response");
            Json params=Json::parse(message.payload_json);
            Json reply={{"jsonrpc","2.0"},{"id",Json::parse(message.id_json)}};
            if(method=="initialize"&&state==initial&&params.contains("protocolVersion")){
                reply["result"]={{"protocolVersion","2025-11-25"},{"capabilities",{{"tools",Json::object()}}},
                                 {"serverInfo",{{"name","xmind-desktop"},{"version","0.1.0"}}}};
                state=negotiated;
            }else if(method=="ping")reply["result"]=Json::object();
            else if(method=="tools/list"&&state==ready)
                reply["result"]={{"tools",Json::array({session.tool()})}};
            else if(method=="tools/call"&&state==ready&&params.contains("name")&&
                    params["name"]=="desktop_use"&&params.contains("arguments")){
                auto result=session.invoke(params["arguments"]);
                reply["result"]={{"isError",result.contains("error")},
                    {"content",Json::array({Json{{"type","text"},{"text",result.dump()}}})}};
            }else reply["error"]={{"code",-32601},{"message","Method unavailable"}};
            std::cout<<reply.dump()<<std::endl;
            if(!std::cout)throw McpProtocolError("Disconnected");
        }
    });
    char ch;
    // Avoid stdio read-ahead so the final cancellation check sees queued data.
    for(;;){
        auto n=read(STDIN_FILENO,&ch,1);
        if(n==0)break;
        if(n<0)throw McpProtocolError("Disconnected");
        stream.feed(std::string_view(&ch,1));
    }
    stream.finish();
}
} // namespace
} // namespace agentflow::desktop

int main(int argc,char** argv){
    using namespace agentflow::desktop;
    @autoreleasepool {
        try{
            std::string name;
            const bool agent=argc>=2&&std::string_view(argv[1])=="--agent-readonly";
            if(agent){
                if(argc==3&&document_name(argv[2]))name=argv[2];
                else if(argc!=2)return 2;
            }else if(argc==3||argc==4){
                if(std::string_view(argv[1])!="--textedit"||!document_name(argv[2]))return 2;
                name=argv[2];
                if(argc==4&&std::string_view(argv[3])!="--allow-insert")return 2;
            }else if(argc!=1)return 2;
            MacAdapter native(name);
            if(native.doc&&!native.doc->valid())return 2;
            Session session(native,name,argc==4,agent);
            serve(session);
            return 0;
        }catch(...){return 1;}
    }
}
