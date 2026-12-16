#pragma once
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <Windows.h>
#include <wincrypt.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Foundation.Collections.h>
#include <winrt/Windows.Storage.Streams.h>
#include <winrt/Windows.Data.Json.h>
#include <winrt/Windows.Web.Http.h>
#include <winrt/Windows.Web.Http.Filters.h>
#include <winrt/Windows.Web.Http.Headers.h>
#include <filesystem>
#include <fstream>
#include <sstream>
#include <regex>
#include <functional>
#include <future>
#include <vector>
#pragma comment(lib,"windowsapp.lib")
#pragma comment(lib,"crypt32.lib")
#pragma comment(lib,"ole32.lib")

namespace AuctionInventory {
using namespace winrt::Windows::Data::Json;
using Transport = std::function<JsonObject(const std::wstring&,const std::wstring&,const JsonObject&)>;
struct Receipt {std::wstring request,commit;};
struct RebuildStatus {std::wstring status=L"waiting",conclusion,url;};
inline std::wstring Wide(const std::string& bytes) {
    if(bytes.empty())return {};
    int size=MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,bytes.data(),static_cast<int>(bytes.size()),nullptr,0);
    if(!size)throw std::runtime_error("The inventory must be valid UTF-8.");
    std::wstring out(size,L'\0');MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,bytes.data(),static_cast<int>(bytes.size()),out.data(),size);return out;
}
inline std::wstring Trim(std::wstring s) {
    auto start=s.find_first_not_of(L" \t\r\n");return start==s.npos?L"":s.substr(start,s.find_last_not_of(L" \t\r\n")-start+1);
}
inline size_t Validate(const std::wstring& text) {
    std::wistringstream lines(text);std::wstring line;size_t count=0;
    const std::wregex year(L"[0-9]{4}"),vin(L"[A-HJ-NPR-Z0-9]{17}",std::regex::icase),price(L"-?[0-9]+");
    while(std::getline(lines,line)) {
        if(Trim(line).empty() || line.find(L"---NOT ON RUN LIST---")!=line.npos)continue;
        std::vector<std::wstring> fields;size_t start=0,end;
        do{end=line.find(L':',start);fields.push_back(Trim(line.substr(start,end==line.npos?end:end-start)));start=end+1;}while(end!=line.npos);
        if(fields.size()<23 || !std::regex_match(fields[0],year) || !std::regex_match(fields[4],vin))throw std::runtime_error("Invalid car record.");
        if(fields[21]!=L"SKIPPED DUE TO ERROR") {
            if(fields.size()<51)throw std::runtime_error("Incomplete car record.");
            for(size_t i=21;i<45;++i)if(!std::regex_match(fields[i],price))throw std::runtime_error("Invalid valuation in car record.");
        }
        ++count;
    }
    if(!count)throw std::runtime_error("The inventory is empty.");return count;
}
inline JsonObject Request(const std::wstring& token,const std::wstring& path,const std::wstring& method,const JsonObject& payload) {
    using namespace winrt::Windows::Web::Http;
    Filters::HttpBaseProtocolFilter filter;filter.AllowAutoRedirect(false);
    HttpClient client(filter);
    HttpRequestMessage request(HttpMethod(method),winrt::Windows::Foundation::Uri(L"https://api.github.com/repos/rylanjohnson0607/website_car"+path));
    request.Headers().TryAppendWithoutValidation(L"Authorization",L"Bearer "+token);
    request.Headers().TryAppendWithoutValidation(L"Accept",L"application/vnd.github+json");
    request.Headers().TryAppendWithoutValidation(L"User-Agent",L"AuctionDeskUploader/1.0");
    if(method!=L"GET")request.Content(HttpStringContent(payload.Stringify(),winrt::Windows::Storage::Streams::UnicodeEncoding::Utf8,L"application/json"));
    auto operation=client.SendRequestAsync(request);
    if(operation.wait_for(std::chrono::seconds(60))==winrt::Windows::Foundation::AsyncStatus::Started){operation.Cancel();throw std::runtime_error("GitHub request timed out. Check Actions before retrying.");}
    auto response=operation.get();auto status=static_cast<int>(response.StatusCode());
    if(status<200 || status>=300) {
        if(status==401 || status==403)throw std::runtime_error("GitHub rejected the token. Contents: write access to website_car is required.");
        if(status==409 || status==422)throw std::runtime_error("The repository changed or the update was rejected. Check Actions before retrying.");
        throw std::runtime_error("GitHub request failed (HTTP "+std::to_string(status)+").");
    }
    auto body=response.Content().ReadAsStringAsync().get();return body.empty()?JsonObject():JsonObject::Parse(body);
}
inline JsonObject Object(std::initializer_list<std::pair<std::wstring,std::wstring>> values) {
    JsonObject out;for(const auto& pair:values)out.SetNamedValue(pair.first,JsonValue::CreateStringValue(pair.second));return out;
}
inline std::wstring Read(const std::filesystem::path& file) {
    if(std::filesystem::file_size(file)>5000000)throw std::runtime_error("The inventory must be under 5 MB.");
    std::ifstream input(file,std::ios::binary);if(!input)throw std::runtime_error("Could not read inventory file.");
    std::string bytes(5000001,'\0');input.read(bytes.data(),bytes.size());bytes.resize(static_cast<size_t>(input.gcount()));
    if(bytes.size()>5000000)throw std::runtime_error("The inventory must be under 5 MB.");
    auto text=Wide(bytes);if(!text.empty() && text.front()==0xFEFF)text.erase(0,1);return text;
}
inline Receipt Publish(const std::filesystem::path& file,const std::wstring& token,Transport transport={}) {
    auto text=Read(file);auto count=Validate(text);
    if(token.empty() || token.find_first_of(L"\r\n")!=token.npos)throw std::runtime_error("A valid GitHub token is required.");
    if(!transport)transport=[&](const auto& path,const auto& method,const auto& payload){return Request(token,path,method,payload);};
    auto call=[&](const std::wstring& path,const std::wstring& method=L"GET",const JsonObject& payload=JsonObject()){return transport(path,method,payload);};
    auto head=call(L"/git/ref/heads/main").GetNamedObject(L"object").GetNamedString(L"sha");
    auto commit=call(L"/git/commits/"+std::wstring(head));
    auto configFile=call(L"/contents/config.json?ref="+std::wstring(head));
    auto base64=configFile.GetNamedString(L"content");DWORD decodedSize=0;
    if(!CryptStringToBinaryW(base64.c_str(),base64.size(),CRYPT_STRING_BASE64,nullptr,&decodedSize,nullptr,nullptr))throw std::runtime_error("Could not decode repository configuration.");
    std::string decoded(decodedSize,'\0');
    if(!CryptStringToBinaryW(base64.c_str(),base64.size(),CRYPT_STRING_BASE64,reinterpret_cast<BYTE*>(decoded.data()),&decodedSize,nullptr,nullptr))throw std::runtime_error("Could not decode repository configuration.");
    auto config=JsonObject::Parse(Wide(decoded));config.SetNamedValue(L"pastebinUrl",JsonValue::CreateStringValue(L""));config.SetNamedValue(L"dataSource",JsonValue::CreateStringValue(L"upload"));
    SYSTEMTIME time;GetSystemTime(&time);wchar_t stamp[40];swprintf_s(stamp,L"%04u-%02u-%02uT%02u:%02u:%02uZ",time.wYear,time.wMonth,time.wDay,time.wHour,time.wMinute,time.wSecond);
    auto updated=Object({{L"updatedAt",stamp},{L"source",L"upload"}});updated.SetNamedValue(L"vehicles",JsonValue::CreateNumberValue(static_cast<double>(count)));
    JsonArray entries;
    for(const auto& pair:std::vector<std::pair<std::wstring,std::wstring>>{{L"data/inventory.txt",text},{L"config.json",std::wstring(config.Stringify())},{L"data/updated.json",std::wstring(updated.Stringify())}}) {
        auto blob=call(L"/git/blobs",L"POST",Object({{L"content",pair.second},{L"encoding",L"utf-8"}}));
        entries.Append(Object({{L"path",pair.first},{L"mode",L"100644"},{L"type",L"blob"},{L"sha",std::wstring(blob.GetNamedString(L"sha"))}}));
    }
    auto treePayload=Object({{L"base_tree",std::wstring(commit.GetNamedObject(L"tree").GetNamedString(L"sha"))}});treePayload.SetNamedValue(L"tree",entries);
    auto tree=call(L"/git/trees",L"POST",treePayload);
    GUID guid;winrt::check_hresult(CoCreateGuid(&guid));wchar_t id[40];StringFromGUID2(guid,id,40);std::wstring request(id+1,36);
    auto nextPayload=Object({{L"message",L"[inventory-import] "+request},{L"tree",std::wstring(tree.GetNamedString(L"sha"))}});
    JsonArray parents;parents.Append(JsonValue::CreateStringValue(head));nextPayload.SetNamedValue(L"parents",parents);
    auto next=call(L"/git/commits",L"POST",nextPayload);
    auto update=Object({{L"sha",std::wstring(next.GetNamedString(L"sha"))}});update.SetNamedValue(L"force",JsonValue::CreateBooleanValue(false));call(L"/git/refs/heads/main",L"PATCH",update);
    return {request,std::wstring(next.GetNamedString(L"sha"))};
}
inline RebuildStatus CheckRebuild(const Receipt& receipt,const std::wstring& token,Transport transport={}) {
    if(!transport)transport=[&](const auto& path,const auto& method,const auto& payload){return Request(token,path,method,payload);};
    auto result=transport(L"/actions/workflows/pages.yml/runs?event=push&head_sha="+receipt.commit+L"&per_page=20&t="+std::to_wstring(GetTickCount64()),L"GET",JsonObject());
    for(const auto& value:result.GetNamedArray(L"workflow_runs")) {
        auto run=value.GetObject();
        if(run.GetNamedString(L"head_sha",L"")!=receipt.commit || std::wstring(run.GetNamedString(L"display_title",L"")).find(receipt.request)==std::wstring::npos)continue;
        auto conclusion=run.GetNamedValue(L"conclusion",JsonValue::CreateNullValue());
        return {std::wstring(run.GetNamedString(L"status")),conclusion.ValueType()==JsonValueType::String?std::wstring(conclusion.GetString()):L"",std::wstring(run.GetNamedString(L"html_url",L""))};
    }
    return {};
}
}
// Blocking call: 0 = uploaded and rebuild queued, 1 = failure. Run on a worker thread in GUI applications.
inline int UploadAuctionInventory(const std::wstring& file,const std::wstring& token,std::wstring* error=nullptr) {
    return std::async(std::launch::async,[&] {
        try{winrt::init_apartment();AuctionInventory::Publish(file,token);winrt::uninit_apartment();return 0;}
        catch(const std::exception& e){if(error)*error=AuctionInventory::Wide(e.what());}
        catch(const winrt::hresult_error& e){if(error)*error=std::wstring(e.message());}
        winrt::uninit_apartment();return 1;
    }).get();
}
