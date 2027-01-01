#include "agentflow/windows_tray.hpp"
#include "agentflow/machine_server.hpp"
#if defined(_WIN32)
#include "agentflow/windows_service.hpp"
#include "windows_tray_link.hpp"
#define NOMINMAX
#include <windows.h>
#include <shellapi.h>
#include <objbase.h>
#include <algorithm>
#include "xmind_icon.h"
#include <atomic>
#include <charconv>
#include <future>
#include <stdexcept>
#include <string_view>
#include <thread>

namespace agentflow {
namespace {
constexpr UINT callback_message=WM_APP+73,icon_id=1;
constexpr UINT open_ui=101,quit_server=104,status_message=WM_APP+74;
constexpr wchar_t window_class[]=L"xMind.LocalWeb.Tray";
struct Apartment{
    HRESULT status=CoInitializeEx(nullptr,COINIT_APARTMENTTHREADED|COINIT_DISABLE_OLE1DDE);
    ~Apartment(){if(SUCCEEDED(status))CoUninitialize();}
};
std::wstring wide(const std::string& text){
    if(text.empty())return {};
    const int size=MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,text.data(),static_cast<int>(text.size()),nullptr,0);
    if(size<=0)throw std::invalid_argument("Tray text must be UTF-8");
    std::wstring result(size,L'\0');MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,text.data(),static_cast<int>(text.size()),result.data(),size);return result;
}
std::wstring local_url(const std::string& url){
    constexpr std::string_view prefix="http://127.0.0.1:",suffix="/ui/";
    if(!url.starts_with(prefix)||!url.ends_with(suffix))throw std::invalid_argument("Tray requires the local web UI address");
    const auto number=std::string_view(url).substr(prefix.size(),url.size()-prefix.size()-suffix.size());unsigned port=0;
    const auto parsed=std::from_chars(number.data(),number.data()+number.size(),port);
    if(parsed.ec!=std::errc{}||parsed.ptr!=number.data()+number.size()||port<1||port>65535)throw std::invalid_argument("Invalid tray web port");
    return wide(url);
}
HICON make_icon(){
    // The notification area and Explorer share the executable's icon group.
    return static_cast<HICON>(LoadImageW(GetModuleHandleW(nullptr),MAKEINTRESOURCEW(IDI_XMIND),
        IMAGE_ICON,GetSystemMetrics(SM_CXSMICON),GetSystemMetrics(SM_CYSMICON),LR_DEFAULTCOLOR));
}
}
bool interactive_tray_session() noexcept{
    DWORD session=0;
    return ProcessIdToSessionId(GetCurrentProcessId(),&session)&&session!=0;
}
struct WindowsTray::Impl {
    struct IconSlot{
        HANDLE handle=nullptr;
        bool claim(){
            if(!interactive_tray_session())return false;
            handle=CreateEventW(nullptr,TRUE,FALSE,L"Local\\xMind.Server.Tray");
            if(!handle)return false;
            // Older portable servers have the same hidden notification window
            // but predate the session lock. Leave their icon and process alone.
            if(GetLastError()!=ERROR_ALREADY_EXISTS&&!FindWindowW(window_class,L"xMind tray"))return true;
            CloseHandle(handle);handle=nullptr;return false;
        }
        ~IconSlot(){if(handle)CloseHandle(handle);}
    } slot;
    bool companion=false;
    bool web_available=false;
    TrayLink link;
    std::wstring url,title;
    std::function<void()> quit;
    std::atomic<HWND> window=nullptr;
    std::atomic<bool> installed=false;
    std::thread thread;
    HICON icon=nullptr;
    UINT taskbar_created=0;
    Impl(std::string address,std::function<void()> stop):web_available(true),url(local_url(address)),quit(std::move(stop)){
        title=L"xMind Server - Running";
        start();
    }
    Impl():companion(true),title(L"xMind Server - Connecting"){start();}
    void start(){
        if(!slot.claim())return;
        std::promise<void> ready;auto future=ready.get_future();
        thread=std::thread([this,ready=std::move(ready)]()mutable{
            Apartment apartment;
            WNDCLASSW type{};type.lpfnWndProc=procedure;type.hInstance=GetModuleHandleW(nullptr);type.lpszClassName=window_class;
            if(!RegisterClassW(&type)&&GetLastError()!=ERROR_CLASS_ALREADY_EXISTS){ready.set_value();return;}
            taskbar_created=RegisterWindowMessageW(L"TaskbarCreated");icon=make_icon();
            const auto handle=CreateWindowExW(WS_EX_TOOLWINDOW,window_class,L"xMind tray",WS_POPUP,0,0,0,0,nullptr,nullptr,type.hInstance,this);
            window.store(handle);if(handle)add_icon();ready.set_value();
            if(handle){MSG message;while(GetMessageW(&message,nullptr,0,0)>0){TranslateMessage(&message);DispatchMessageW(&message);}}
            if(icon)DestroyIcon(icon);icon=nullptr;
        });future.get();
    }
    ~Impl(){if(const auto handle=window.load())PostMessageW(handle,WM_CLOSE,0,0);if(thread.joinable())thread.join();}
    NOTIFYICONDATAW notification()const{
        NOTIFYICONDATAW data{};data.cbSize=sizeof(data);data.hWnd=window.load();data.uID=icon_id;
        data.uFlags=NIF_ICON|NIF_MESSAGE|NIF_TIP|NIF_SHOWTIP;data.uCallbackMessage=callback_message;data.hIcon=icon;
        std::copy(title.begin(),title.end(),data.szTip);return data;
    }
    void add_icon(){
        if(!icon)return;auto data=notification();const bool added=Shell_NotifyIconW(NIM_ADD,&data)||Shell_NotifyIconW(NIM_MODIFY,&data);
        installed.store(added);if(added){data.uVersion=NOTIFYICON_VERSION_4;Shell_NotifyIconW(NIM_SETVERSION,&data);}
    }
    void launch(const std::wstring& target){
        if(reinterpret_cast<INT_PTR>(ShellExecuteW(window.load(),L"open",target.c_str(),nullptr,nullptr,SW_SHOWNORMAL))<=32)
            MessageBoxW(window.load(),L"Windows could not open this location. Check your default browser or file association.",L"xMind",MB_OK|MB_ICONINFORMATION);
    }
    void open(){
        if(companion)link.request();
        else launch(url);
    }
    void menu(){
        const auto popup=CreatePopupMenu();if(!popup)return;
        AppendMenuW(popup,MF_STRING|MF_DISABLED,0,title.c_str());AppendMenuW(popup,MF_SEPARATOR,0,nullptr);
        AppendMenuW(popup,MF_STRING|(web_available?0:MF_DISABLED),open_ui,L"Open Web UI");SetMenuDefaultItem(popup,open_ui,FALSE);
        AppendMenuW(popup,MF_SEPARATOR,0,nullptr);
        AppendMenuW(popup,MF_STRING,quit_server,companion?L"Exit tray":L"Stop server...");
        POINT point{};GetCursorPos(&point);SetForegroundWindow(window.load());
        const auto action=TrackPopupMenuEx(popup,TPM_RETURNCMD|TPM_NONOTIFY|TPM_RIGHTBUTTON,point.x,point.y,window.load(),nullptr);
        DestroyMenu(popup);PostMessageW(window.load(),WM_NULL,0,0);
        if(action==open_ui&&web_available)open();
        else if(action==quit_server&&companion)PostMessageW(window.load(),WM_CLOSE,0,0);
        else if(action==quit_server&&MessageBoxW(window.load(),L"Stop xMind Server?\n\nThis stops active tasks in all workspaces. Saved conversations remain on disk.",L"Stop xMind Server",MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2)==IDYES&&quit)quit();
    }
    static LRESULT CALLBACK procedure(HWND handle,UINT message,WPARAM wparam,LPARAM lparam){
        auto* self=reinterpret_cast<Impl*>(GetWindowLongPtrW(handle,GWLP_USERDATA));
        if(message==WM_NCCREATE){self=static_cast<Impl*>(reinterpret_cast<CREATESTRUCTW*>(lparam)->lpCreateParams);SetWindowLongPtrW(handle,GWLP_USERDATA,reinterpret_cast<LONG_PTR>(self));}
        if(!self)return DefWindowProcW(handle,message,wparam,lparam);
        if(message==status_message&&self->companion){
            self->title=TrayLink::title(static_cast<ServicePhase>(wparam),lparam>=0);
            self->web_available=lparam>0;
            self->add_icon();return 0;
        }
        if(message==self->taskbar_created&&self->taskbar_created){self->add_icon();return 0;}
        if(message==callback_message){
            try{
                const auto event=LOWORD(lparam);
                if(event==NIN_SELECT&&self->web_available)self->open();
                else if(event==WM_CONTEXTMENU||event==NIN_SELECT||event==NIN_KEYSELECT)self->menu();
            }catch(...){/* No UI failure may stop the backend. */}
            return 0;
        }
        if(message==WM_CLOSE){DestroyWindow(handle);return 0;}
        if(message==WM_DESTROY){auto data=self->notification();Shell_NotifyIconW(NIM_DELETE,&data);self->installed.store(false);self->window.store(nullptr);PostQuitMessage(0);return 0;}
        return DefWindowProcW(handle,message,wparam,lparam);
    }
};
WindowsTray::WindowsTray(std::string url,std::function<void()> quit):impl_(std::make_unique<Impl>(std::move(url),std::move(quit))){}
WindowsTray::WindowsTray():impl_(std::make_unique<Impl>()){}
WindowsTray::~WindowsTray()=default;
bool WindowsTray::visible()const noexcept{return impl_->installed.load();}
std::uintptr_t WindowsTray::native_window()const noexcept{return reinterpret_cast<std::uintptr_t>(impl_->window.load());}
int run_tray_client(){
    if(!interactive_tray_session())throw std::runtime_error("The tray requires an interactive Windows session");
    Apartment apartment;
    WindowsTray tray;
    int last=-2;
    auto phase=ServicePhase::absent;
    while(const auto window=reinterpret_cast<HWND>(tray.native_window())){
        ServiceObservation service;
        const auto status=tray.impl_->link.poll([&]{return observe_desktop_status(service);});
        if(tray.native_window()!=reinterpret_cast<std::uintptr_t>(window))break;
        if((status.port!=last||service.phase!=phase)&&
           PostMessageW(window,status_message,static_cast<WPARAM>(service.phase),status.port)){
            last=status.port;
            phase=service.phase;
        }
        if(status.open)tray.impl_->launch(L"http://127.0.0.1:"+std::to_wstring(status.port)+L"/ui/");
        for(int i=0;i<20&&tray.native_window()&&!tray.impl_->link.pending();++i)Sleep(100);
    }
    return 0;
}
}
#endif
