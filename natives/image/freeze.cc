#include <algorithm>
#include <vips/vips8>

#include "../common/gif.h"
#include "../common/riff.h"
#include "common.h"

using namespace std;
using namespace vips;

FunctionArgs esmb::Image::FreezeArgs = {
  {"loop",  {typeid(bool), false}},
  {"frame", {typeid(int), false} }
};

char *vipsTrim(const char *data, size_t length, size_t &dataSize, int frame, string suffix, string outType,
               bool *shouldKill) {
  VImage in = VImage::new_from_buffer(data, length, "", GetInputOptions(suffix, true, false));

  int pageHeight = vips_image_get_page_height(in.get_image());
  int nPages = vips_image_get_n_pages(in.get_image());
  int framePos = clamp(frame, 1, (int)nPages);
  VImage out = in.crop(0, 0, in.width(), pageHeight * framePos);
  out.set(VIPS_META_PAGE_HEIGHT, pageHeight);
  out.set("loop", 1);

  SetupTimeoutCallback(out, shouldKill);

  char *buf;
  out.write_to_buffer(("." + outType).c_str(), reinterpret_cast<void **>(&buf), &dataSize);

  return buf;
}

CmdOutput esmb::Image::Freeze(const string &type, string &outType, const char *bufferdata, size_t bufferLength,
                              esmb::ArgumentMap arguments, bool *shouldKill) {
  bool loop = GetArgumentWithFallback<bool>(arguments, "loop", false);
  int frame = GetArgumentWithFallback<int>(arguments, "frame", -1);

  CmdOutput output;
  size_t dataSize = bufferLength;

  if (type == "gif") {
    if (loop) {
      char *fileData = static_cast<char *>(malloc(bufferLength + 19));
      memcpy(fileData, bufferdata, bufferLength);

      GIF::Block block;
      size_t pos = GIF::firstBlock(fileData, bufferLength);
      if (pos && GIF::readBlock(fileData, bufferLength, pos, block) && !GIF::isNetscape(fileData, block)) {
        memmove(fileData + block.pos + GIF::NETSCAPE_LEN, fileData + block.pos, bufferLength - block.end);
        memcpy(fileData + block.pos, "\x21\xFF\x0BNETSCAPE2.0\x03\x01", 16);
        memset(fileData + block.pos + 16, 0, 3);

        dataSize = bufferLength + 19;
      }

      output.buf = fileData;
    } else if (frame >= 0 && !loop) {
      char *buf = vipsTrim(bufferdata, bufferLength, dataSize, frame, type, outType, shouldKill);
      output.buf = buf;
    } else {
      char *fileData = static_cast<char *>(malloc(bufferLength));
      memcpy(fileData, bufferdata, bufferLength);

      GIF::Block block;
      for (size_t pos = GIF::firstBlock(fileData, bufferLength);
           pos && GIF::readBlock(fileData, bufferLength, pos, block); pos = block.end) {
        if (!GIF::isNetscape(fileData, block)) continue;

        memmove(fileData + block.pos, fileData + block.pos + GIF::NETSCAPE_LEN, bufferLength - block.end);
        dataSize = bufferLength - 19;
        break;
      }

      output.buf = fileData;
    }
    output.length = dataSize;
  } else if (type == "webp") {
    if (frame >= 0 && !loop) {
      char *buf = vipsTrim(bufferdata, bufferLength, dataSize, frame, type, outType, shouldKill);
      output.buf = buf;
      output.length = dataSize;
    } else {
      char *fileData = static_cast<char *>(malloc(bufferLength));
      memcpy(fileData, bufferdata, bufferLength);

      size_t position = 12;

      int dataStart = 0;
      uint32_t chunkSize = 0;
      while ((dataStart = RIFF::findChunk(fileData, bufferLength, "ANIM", position, &chunkSize)) != -1) {
        if (chunkSize < 6) continue;
        fileData[dataStart + 4] = loop ? 0 : 1;
        fileData[dataStart + 5] = 0;
      }

      output.buf = fileData;
      output.length = bufferLength;
    }
  } else {
    char *data = static_cast<char *>(malloc(bufferLength));
    memcpy(data, bufferdata, bufferLength);
    output.buf = data;
    output.length = bufferLength;
  }

  return output;
}
