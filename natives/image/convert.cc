#include <vips/vips8>

#include "common.h"

using namespace std;
using namespace vips;

FunctionArgs esmb::Image::ConvertArgs = {
  {"outType", {typeid(string), true}}
};

CmdOutput esmb::Image::Convert(const string &type, string &outType, const char *bufferdata, size_t bufferLength,
                               [[maybe_unused]] esmb::ArgumentMap arguments, bool *shouldKill) {
  outType = GetArgumentWithFallback<string>(arguments, "outType", outType);

  if (type == outType) {
    char *data = static_cast<char *>(malloc(bufferLength));
    memcpy(data, bufferdata, bufferLength);

    return {data, bufferLength};
  } else {
    VOption *options = VImage::option()->set("access", "sequential");

    // animated AVIF and APNG are currently unsupported
    bool inAnimated = type == "webp" || type == "gif";
    bool outAnimated = outType == "webp" || outType == "gif";

    VImage in = VImage::new_from_buffer(bufferdata, bufferLength, "",
                                        inAnimated && outAnimated ? options->set("n", -1) : options);

    SetupTimeoutCallback(in, shouldKill);

    char *buf;
    size_t dataSize = 0;
    in.write_to_buffer(("." + outType).c_str(), reinterpret_cast<void **>(&buf), &dataSize);

    return {buf, dataSize};
  }
}
