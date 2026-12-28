#include "pch.h"
#include "FileSystemModule.h"
#include "FileSystemUtils.h"
#include "MoosiacRN.h"

#include <winrt/Windows.Storage.h>
#include <winrt/Windows.Foundation.h>
#include <wincodec.h>
#include <objidl.h>
#include <ocidl.h>
#include <climits>
#include <utility>

#pragma comment(lib, "windowscodecs.lib")

#include <algorithm>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <vector>

namespace winrt::MoosiacRN::implementation {

namespace {
std::vector<char> DecodeBase64(const std::string &input) {
  constexpr char alphabet[] =
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  std::vector<char> output;
  unsigned int accumulator = 0;
  int bits = -8;
  for (const unsigned char c : input) {
    if (c == '=') break;
    const char *digit = std::find(std::begin(alphabet), std::end(alphabet) - 1, c);
    if (digit == std::end(alphabet) - 1) continue;
    accumulator = (accumulator << 6) | static_cast<unsigned int>(digit - alphabet);
    bits += 6;
    if (bits >= 0) {
      output.push_back(static_cast<char>((accumulator >> bits) & 0xff));
      bits -= 8;
    }
  }
  return output;
}
} // namespace

void FileSystemModule::getDocumentDirectoryPath(
    React::ReactPromise<std::string> result) noexcept {
  result.Resolve(winrt::to_string(
      winrt::Windows::Storage::ApplicationData::Current().LocalFolder().Path()));
}

void FileSystemModule::getMainBundlePath(
    React::ReactPromise<std::string> result) noexcept {
  // The executable's folder, where the project's Content files are deployed
  // — not the package root (see MoosiacRN.h).
  result.Resolve(winrt::to_string(::MoosiacApp::AppDirectory()));
}

void FileSystemModule::readFile(
    std::string path, std::string encoding,
    React::ReactPromise<std::string> result) noexcept {
  std::ifstream input(std::filesystem::u8path(path), std::ios::binary);
  if (!input) {
    result.Reject(React::ReactError{"ENOENT", "Could not read file."});
    return;
  }
  std::vector<char> bytes((std::istreambuf_iterator<char>(input)),
                          std::istreambuf_iterator<char>());
  if (encoding == "base64") {
    const auto encoded = BuildingBlocksRN::Windows::EncodeBase64(bytes);
    if (encoded.empty() && !bytes.empty()) {
      result.Reject(React::ReactError{"EIO", "Could not encode file."});
      return;
    }
    result.Resolve(encoded);
    return;
  }
  result.Resolve(std::string(bytes.begin(), bytes.end()));
}

void FileSystemModule::writeFile(
    std::string path, std::string content, std::string encoding,
    React::ReactPromise<bool> result) noexcept {
  const auto filePath = std::filesystem::u8path(path);
  std::error_code error;
  std::filesystem::create_directories(filePath.parent_path(), error);
  std::ofstream output(filePath, std::ios::binary | std::ios::trunc);
  if (!output) {
    result.Reject(React::ReactError{"EACCES", "Could not write file."});
    return;
  }
  if (encoding == "base64") {
    const auto decoded = DecodeBase64(content);
    output.write(decoded.data(), static_cast<std::streamsize>(decoded.size()));
  } else {
    output.write(content.data(), static_cast<std::streamsize>(content.size()));
  }
  if (!output) {
    result.Reject(React::ReactError{"EIO", "Could not write file."});
    return;
  }
  result.Resolve(true);
}

namespace {
winrt::com_ptr<IStream> EncodeAvatarJpeg(IWICImagingFactory &factory,
                                        IWICBitmapSource &source, float quality) {
  winrt::com_ptr<IStream> stream;
  winrt::check_hresult(CreateStreamOnHGlobal(nullptr, TRUE, stream.put()));
  winrt::com_ptr<IWICBitmapEncoder> encoder;
  winrt::check_hresult(factory.CreateEncoder(GUID_ContainerFormatJpeg, nullptr, encoder.put()));
  winrt::check_hresult(encoder->Initialize(stream.get(), WICBitmapEncoderNoCache));
  winrt::com_ptr<IWICBitmapFrameEncode> frame;
  winrt::com_ptr<IPropertyBag2> options;
  winrt::check_hresult(encoder->CreateNewFrame(frame.put(), options.put()));
  wchar_t qualityName[] = L"ImageQuality";
  PROPBAG2 property{};
  property.pstrName = qualityName;
  VARIANT value{};
  value.vt = VT_R4;
  value.fltVal = quality;
  winrt::check_hresult(options->Write(1, &property, &value));
  winrt::check_hresult(frame->Initialize(options.get()));
  winrt::check_hresult(frame->WriteSource(&source, nullptr));
  winrt::check_hresult(frame->Commit());
  winrt::check_hresult(encoder->Commit());
  return stream;
}

// The background worker owns the WIC interfaces and the temporary file.
struct AvatarApartment {
  AvatarApartment() { winrt::check_hresult(CoInitializeEx(nullptr, COINIT_MULTITHREADED)); }
  ~AvatarApartment() { CoUninitialize(); }
};

std::vector<char> AvatarBytes(const std::string &path, int size, int byteLimit,
                              const std::vector<double> &qualities) {
  winrt::com_ptr<IWICImagingFactory> factory;
  winrt::check_hresult(CoCreateInstance(CLSID_WICImagingFactory, nullptr,
                                       CLSCTX_INPROC_SERVER, IID_PPV_ARGS(factory.put())));
  winrt::com_ptr<IWICBitmapDecoder> decoder;
  const auto input = std::filesystem::u8path(path);
  winrt::check_hresult(factory->CreateDecoderFromFilename(input.c_str(), nullptr, GENERIC_READ,
                                        WICDecodeMetadataCacheOnDemand, decoder.put()));
  winrt::com_ptr<IWICBitmapFrameDecode> source;
  winrt::check_hresult(decoder->GetFrame(0, source.put()));
  UINT width{}, height{};
  winrt::check_hresult(source->GetSize(&width, &height));
  if (!width || !height || width > INT_MAX || height > INT_MAX) {
    throw winrt::hresult_invalid_argument();
  }
  const auto side = static_cast<INT>(std::min(width, height));
  WICRect square{(static_cast<INT>(width) - side) / 2, (static_cast<INT>(height) - side) / 2,
                 side, side};
  winrt::com_ptr<IWICBitmapClipper> crop;
  winrt::check_hresult(factory->CreateBitmapClipper(crop.put()));
  winrt::check_hresult(crop->Initialize(source.get(), &square));
  winrt::com_ptr<IWICBitmapScaler> scaler;
  winrt::check_hresult(factory->CreateBitmapScaler(scaler.put()));
  winrt::check_hresult(scaler->Initialize(crop.get(), size, size, WICBitmapInterpolationModeFant));
  winrt::com_ptr<IWICFormatConverter> rgb;
  winrt::check_hresult(factory->CreateFormatConverter(rgb.put()));
  winrt::check_hresult(rgb->Initialize(scaler.get(), GUID_WICPixelFormat24bppBGR,
      WICBitmapDitherTypeNone, nullptr, 0.0, WICBitmapPaletteTypeCustom));

  for (const auto quality : qualities) {
    if (!(quality >= 0.0 && quality <= 1.0)) continue;
    const auto jpeg = EncodeAvatarJpeg(*factory.get(), *rgb.get(), static_cast<float>(quality));
    STATSTG stat{};
    winrt::check_hresult(jpeg->Stat(&stat, STATFLAG_NONAME));
    if (stat.cbSize.QuadPart > static_cast<ULONGLONG>(byteLimit)) continue;
    const auto length = static_cast<ULONG>(stat.cbSize.QuadPart);
    std::vector<char> bytes(length);
    winrt::check_hresult(jpeg->Seek({}, STREAM_SEEK_SET, nullptr));
    ULONG read{};
    winrt::check_hresult(jpeg->Read(bytes.data(), length, &read));
    if (read != length) throw winrt::hresult_error(E_FAIL);
    return bytes;
  }
  return {};
}

winrt::fire_and_forget PrepareAvatarAsync(
    std::string path, int size, int byteLimit, std::vector<double> qualities,
    React::ReactPromise<std::string> result) {
  co_await winrt::resume_background();
  try {
    if (size <= 0 || size > 1024 || byteLimit <= 0 || byteLimit > 1024 * 1024 ||
        qualities.empty() || qualities.size() > 10) {
      throw winrt::hresult_invalid_argument();
    }
    const AvatarApartment apartment;
    const auto bytes = AvatarBytes(path, size, byteLimit, qualities);
    if (bytes.empty()) {
      result.Reject(React::ReactError{"EAVATAR", "Could not fit the image within the avatar size limit."});
      co_return;
    }
    const auto folder = winrt::Windows::Storage::ApplicationData::Current().TemporaryFolder();
    const auto file = folder.CreateFileAsync(L"avatar.jpg",
        winrt::Windows::Storage::CreationCollisionOption::GenerateUniqueName).get();
    const auto path = file.Path();
    std::ofstream output(std::filesystem::path(path.c_str()), std::ios::binary | std::ios::trunc);
    output.write(bytes.data(), static_cast<std::streamsize>(bytes.size()));
    output.close();
    if (!output) {
      file.DeleteAsync().get();
      throw winrt::hresult_error(E_FAIL);
    }
    result.Resolve(winrt::to_string(path));
  } catch (...) {
    result.Reject(React::ReactError{"EAVATAR", "Could not prepare this image."});
  }
}
} // namespace

void FileSystemModule::prepareAvatar(
    std::string path, int size, int byteLimit, std::vector<double> qualities,
    React::ReactPromise<std::string> result) noexcept {
  PrepareAvatarAsync(std::move(path), size, byteLimit, std::move(qualities), std::move(result));
}

} // namespace winrt::MoosiacRN::implementation
