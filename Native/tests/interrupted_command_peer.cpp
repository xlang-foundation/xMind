// Exclusive Windows recovery fixture. Never part of a product package.
#define NOMINMAX
#include <windows.h>
#include <string>

int WINAPI wWinMain(HINSTANCE,HINSTANCE,PWSTR arguments,int){
    if(GetConsoleWindow()||std::wstring(arguments)!=L"--record-and-wait")return 2;
    // Count each invocation without following or modifying an existing file.
    for(int n=1;n<=32;++n){
        const auto name=L"invocation-"+std::to_wstring(n)+L".txt";
        const auto file=CreateFileW(name.c_str(),GENERIC_WRITE,0,nullptr,CREATE_NEW,FILE_ATTRIBUTE_NORMAL,nullptr);
        if(file==INVALID_HANDLE_VALUE){
            if(GetLastError()==ERROR_FILE_EXISTS)continue;
            return 3;
        }
        const auto data=std::to_string(GetCurrentProcessId())+"\n";
        DWORD written=0;
        const bool ok=WriteFile(file,data.data(),static_cast<DWORD>(data.size()),&written,nullptr)&&
            written==data.size()&&FlushFileBuffers(file);
        CloseHandle(file);
        if(!ok)return 4;
        Sleep(60000);
        return 0;
    }
    return 5;
}
