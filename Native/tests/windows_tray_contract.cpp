#include "agentflow/windows_tray.hpp"
#include "xmind_icon.h"
#define NOMINMAX
#include <windows.h>
#include <shellapi.h>
#include <filesystem>
#include <iostream>
#include <stdexcept>
#include <vector>

void require(bool value,const char* message){if(!value)throw std::runtime_error(message);}
bool has_smooth_corners(HBITMAP color,int size){
    BITMAPINFO info{};
    info.bmiHeader.biSize=sizeof(BITMAPINFOHEADER);
    info.bmiHeader.biWidth=size;
    info.bmiHeader.biHeight=-size;
    info.bmiHeader.biPlanes=1;
    info.bmiHeader.biBitCount=32;
    info.bmiHeader.biCompression=BI_RGB;
    std::vector<RGBQUAD> pixels(size*size);
    const auto dc=CreateCompatibleDC(nullptr);
    if(!dc)return false;
    const auto rows=GetDIBits(dc,color,0,size,pixels.data(),&info,DIB_RGB_COLORS);
    DeleteDC(dc);
    if(rows!=size)return false;
    // A binary transparency mask produces stair steps. Check coverage on
    // the actual small Windows icon, independently in all four corners.
    for(int corner=0;corner<4;++corner){
        bool partial=false;
        for(int y=0;y<size/4;++y)for(int x=0;x<size/4;++x){
            const auto alpha=pixels[(corner&2?size-1-y:y)*size+(corner&1?size-1-x:x)].rgbReserved;
            if(alpha>16&&alpha<240)partial=true;
        }
        if(!partial)return false;
    }
    return true;
}
void check_application_icon(){
    wchar_t path[MAX_PATH]{};
    const auto length=GetModuleFileNameW(nullptr,path,MAX_PATH);
    require(length && length<MAX_PATH,"Cannot locate the tray contract executable");
    const auto app=std::filesystem::path(path).parent_path()/L"xmind.exe";
    const auto module=LoadLibraryExW(app.c_str(),nullptr,LOAD_LIBRARY_AS_DATAFILE|LOAD_LIBRARY_AS_IMAGE_RESOURCE);
    require(module!=nullptr,"Cannot inspect the xMind executable");
    for(int size:{16,20,24,32,40,48,64,96,128,256}){
        const auto icon=static_cast<HICON>(LoadImageW(module,MAKEINTRESOURCEW(IDI_XMIND),IMAGE_ICON,size,size,0));
        require(icon!=nullptr,"Missing application icon");
        ICONINFO info{};
        BITMAP bitmap{};
        const bool ok=GetIconInfo(icon,&info)&&GetObjectW(info.hbmColor,sizeof(bitmap),&bitmap)
            &&bitmap.bmWidth==size&&bitmap.bmHeight==size&&bitmap.bmBitsPixel==32;
        const bool smooth=ok&&(size>32||has_smooth_corners(info.hbmColor,size));
        if(info.hbmColor)DeleteObject(info.hbmColor);
        if(info.hbmMask)DeleteObject(info.hbmMask);
        DestroyIcon(icon);
        require(ok,"Unexpected application icon dimensions or depth");
        require(smooth,"Small application icon lacks antialiased corners");
    }
    FreeLibrary(module);
}
int main(){
    try{
        check_application_icon();
        for(const auto* bad:{"https://example.com/ui/","http://127.0.0.1:0/ui/","http://127.0.0.1:65536/ui/","http://127.0.0.1:80/ui/?token=private","http://127.0.0.1:80/extra/ui/"}){
            bool rejected=false;try{agentflow::WindowsTray tray(bad,[]{});}catch(const std::invalid_argument&){rejected=true;}require(rejected,"Tray must accept only its canonical local UI URL");
        }
        HWND window=nullptr;NOTIFYICONIDENTIFIER identity{};identity.cbSize=sizeof(identity);identity.uID=1;
        if(const auto prior=FindWindowW(L"xMind.LocalWeb.Tray",L"xMind tray")){
            agentflow::WindowsTray duplicate;
            require(!duplicate.visible()&&!duplicate.native_window(),"Duplicated an existing portable tray icon");
            require(IsWindow(prior),"Existing tray window disappeared during the duplicate check");
            std::cout<<"Existing desktop owner retained its icon, duplicate suppressed. Standalone lifecycle not exercised.\n";
            return 0;
        }
        {
            agentflow::WindowsTray tray("http://127.0.0.1:55653/ui/",[]{});
            window=reinterpret_cast<HWND>(tray.native_window());
            if(!tray.visible()){std::cout<<"Desktop notification area unavailable; tray registration not qualified\n";return 77;}
            require(IsWindow(window),"Tray needs its own live message window");require(!IsWindowVisible(window),"Tray must not create a visible application window");
            agentflow::WindowsTray duplicate;
            require(!duplicate.native_window()&&!duplicate.visible(),"A service companion duplicated the server icon");
            identity.hWnd=window;RECT bounds{};require(SUCCEEDED(Shell_NotifyIconGetRect(&identity,&bounds)),"Windows must recognize the actual registered tray icon");
            SendMessageW(window,RegisterWindowMessageW(L"TaskbarCreated"),0,0);
            require(tray.visible()&&SUCCEEDED(Shell_NotifyIconGetRect(&identity,&bounds)),"Explorer recreation must preserve notification registration");
        }
        require(!IsWindow(window),"Tray shutdown must destroy its owned message window");
        RECT bounds{};require(FAILED(Shell_NotifyIconGetRect(&identity,&bounds)),"Tray shutdown must remove its notification icon");
        std::cout<<"Actual Windows tray registration, Explorer recovery and cleanup passed; no browser or backend was started\n";return 0;
    }catch(const std::exception& error){std::cerr<<error.what()<<'\n';return 1;}
}
