#include "inventory-upload.h"
#include <cassert>
#include <iostream>

int main() {
    using namespace AuctionInventory;
    winrt::init_apartment();
    {
    const auto file=std::filesystem::path(L"../data/inventory.txt");
    assert(Validate(Read(file))==85);
    for(const auto& bad: {L"",L"<html>not inventory</html>",L"2020:bad:record"}) {
        bool rejected=false;try{Validate(bad);}catch(const std::exception&){rejected=true;}assert(rejected);
    }
    bool rejectedUtf8=false;try{Wide(std::string("\xff"));}catch(const std::exception&){rejectedUtf8=true;}assert(rejectedUtf8);
    std::string config="{\"title\":\"Auction Desk\",\"pastebinUrl\":\"https://pastebin.com/old\"}";
    DWORD size=0;CryptBinaryToStringW(reinterpret_cast<const BYTE*>(config.data()),static_cast<DWORD>(config.size()),CRYPT_STRING_BASE64,nullptr,&size);
    std::wstring base64(size,L'\0');CryptBinaryToStringW(reinterpret_cast<const BYTE*>(config.data()),static_cast<DWORD>(config.size()),CRYPT_STRING_BASE64,base64.data(),&size);base64.resize(size);
    int blobs=0,patches=0;std::vector<std::wstring> contents;
    Transport mock=[&](const auto& path,const auto& method,const auto& body)->JsonObject {
        if(path==L"/git/ref/heads/main"){assert(method==L"GET");JsonObject out;out.SetNamedValue(L"object",Object({{L"sha",L"head"}}));return out;}
        if(path==L"/git/commits/head"){JsonObject out;out.SetNamedValue(L"tree",Object({{L"sha",L"original-tree"}}));return out;}
        if(path==L"/contents/config.json?ref=head")return Object({{L"content",base64}});
        if(path==L"/git/blobs"){assert(method==L"POST");assert(body.GetNamedString(L"encoding")==L"utf-8");contents.push_back(std::wstring(body.GetNamedString(L"content")));return Object({{L"sha",L"blob-"+std::to_wstring(++blobs)}});}
        if(path==L"/git/trees"){assert(blobs==3 && patches==0);assert(body.GetNamedString(L"base_tree")==L"original-tree");assert(body.GetNamedArray(L"tree").Size()==3);return Object({{L"sha",L"new-tree"}});}
        if(path==L"/git/commits"){assert(body.GetNamedString(L"tree")==L"new-tree");assert(body.GetNamedArray(L"parents").GetStringAt(0)==L"head");assert(std::wstring(body.GetNamedString(L"message")).find(L"[inventory-import] ")==0);return Object({{L"sha",L"new-commit"}});}
        assert(path==L"/git/refs/heads/main" && method==L"PATCH");assert(blobs==3 && !body.GetNamedBoolean(L"force"));assert(body.GetNamedString(L"sha")==L"new-commit");++patches;return JsonObject();
    };
    auto receipt=Publish(file,L"test-placeholder",mock);
    assert(receipt.commit==L"new-commit" && !receipt.request.empty());
    assert(patches==1 && contents.size()==3 && Validate(contents[0])==85);
    auto updatedConfig=JsonObject::Parse(contents[1]);assert(updatedConfig.GetNamedString(L"pastebinUrl").empty());assert(updatedConfig.GetNamedString(L"title")==L"Auction Desk");assert(updatedConfig.GetNamedString(L"dataSource")==L"upload");
    assert(JsonObject::Parse(contents[2]).GetNamedNumber(L"vehicles")==85);
    for(const auto& content:contents)assert(content.find(L"test-placeholder")==content.npos);
    bool rejected=false;int calls=0;
    try{Publish(file,L"test-placeholder",[&](const auto&,const auto&,const auto&)->JsonObject{++calls;throw std::runtime_error("unauthorized");});}catch(const std::exception&){rejected=true;}
    assert(rejected && calls==1 && patches==1);
    // Match this upload's run, ignore older/concurrent runs, and accept null conclusions while queued.
    for(const auto& state: {L"queued",L"in_progress",L"completed"}) {
        const auto result=CheckRebuild(receipt,L"test-placeholder",[&](const auto& path,const auto& method,const auto&)->JsonObject {
            assert(method==L"GET" && path.find(L"head_sha=new-commit")!=path.npos);
            auto run=Object({{L"head_sha",receipt.commit},{L"display_title",L"[inventory-import] "+receipt.request},{L"status",state},{L"html_url",L"https://github.com/example/run"}});
            run.SetNamedValue(L"conclusion",std::wstring(state)==L"completed"?JsonValue::CreateStringValue(L"success"):JsonValue::CreateNullValue());
            JsonArray runs;runs.Append(Object({{L"head_sha",L"different-commit"},{L"display_title",L"older upload"}}));runs.Append(run);
            JsonObject out;out.SetNamedValue(L"workflow_runs",runs);return out;
        });
        assert(result.status==state);
        assert(result.conclusion==(std::wstring(state)==L"completed"?L"success":L""));
    }
    assert(patches==1);
    }
    winrt::uninit_apartment();std::cout<<"C++ validation, atomic upload, token exclusion and failure checks passed.\n";
}
