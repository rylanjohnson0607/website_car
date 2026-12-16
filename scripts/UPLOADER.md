# Shared inventory uploader (Windows)

The standalone `inventory-uploader.exe` talks directly to GitHub over HTTPS. The inventory must be the same UTF-8 colon-separated text export used by Auction Desk, under 5 MB.

In your C++ program, include `inventory-upload.h` and call:

```cpp
int result = UploadAuctionInventory(L"C:\\exports\\cars.txt", githubToken);
// 0 = uploaded successfully and rebuild queued; nonzero = failure.
```

The token is a std::wstring and needs **Contents: write** access to `rylanjohnson0607/website_car`. The function sends it directly to GitHub without saving it. No token belongs in your source code or the public repository. This is a blocking function; use a worker thread in a GUI application. An optional third argument, `std::wstring* error`, receives a failure message.

You can also run `inventory-uploader.exe cars.txt TOKEN`, or set `AUCTION_GITHUB_TOKEN` and run `inventory-uploader.exe cars.txt`. The token argument is supported for callers that already supply one; the environment or C++ function avoids putting it in the process command line.

Each call validates the file, creates one atomic commit containing the inventory and configuration, disables Pastebin, and triggers the server's full photo rebuild. It replaces the shared list for everyone. A simultaneous repository update is rejected without overwriting it. Success means the upload was accepted; publishing can take several minutes. Follow https://github.com/rylanjohnson0607/website_car/actions for completion. A failed build keeps the previous site live.

Run `inventory-uploader.exe --validate cars.txt` to validate a file without uploading or using a token.

For applications that display progress, initialize a WinRT MTA on a worker thread and call `AuctionInventory::Publish(filePath, token)` to receive a receipt, then `AuctionInventory::CheckRebuild(receipt, token)` every eight seconds. The status is `waiting` until the matching run appears, then GitHub's `queued`, `in_progress`, or `completed`; a completed run's conclusion indicates success or failure. Matching uses both the commit SHA and request identifier, so another upload cannot be mistaken for yours. Status polling requires Actions read access to the repository.

Build with an x64 Visual Studio Developer Command Prompt: `cl /nologo /std:c++20 /EHsc /MT inventory-uploader.cpp`. Requires Windows 10 or later, a recent Windows SDK with C++/WinRT, and HTTPS access to GitHub. The header links the required Windows libraries automatically. To rebuild the ZIP, run `build-uploader.ps1` from a Developer PowerShell. Source files are included in the ZIP.
