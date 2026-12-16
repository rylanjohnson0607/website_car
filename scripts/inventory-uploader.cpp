#include "inventory-upload.h"
#include <iostream>

int wmain(int argc, wchar_t** argv) {
    if(argc==3 && std::wstring(argv[1])==L"--validate") {
        try{auto count=AuctionInventory::Validate(AuctionInventory::Read(argv[2]));std::wcout<<L"Validated "<<count<<L" cars. No upload performed.\n";return 0;}
        catch(const std::exception& e){std::cerr<<e.what()<<"\n";return 1;}
    }
    if (argc < 2 || argc > 3) {
        std::wcerr << L"Usage: inventory-uploader.exe cars.txt [token]\n"
            L"Or set AUCTION_GITHUB_TOKEN and pass only the file.\n";
        return 1;
    }
    const wchar_t* configured = _wgetenv(L"AUCTION_GITHUB_TOKEN");
    const std::wstring token = argc == 3 ? argv[2] : configured ? configured : L"";
    if (token.empty()) { std::wcerr << L"GitHub token is required.\n"; return 1; }
    std::wstring error;
    int result=UploadAuctionInventory(argv[1],token,&error);
    if(result)std::wcerr<<error<<L"\n";
    else std::wcout<<L"Shared list uploaded. Pastebin disabled; full photo rebuild queued.\nhttps://github.com/rylanjohnson0607/website_car/actions\n";
    return result;
}
