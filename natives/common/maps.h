#include <vector>

#include "../image/commands.h"
#include "argmap.h"

namespace esmb {
  typedef std::map<std::string, CmdOutput (*)(const std::string &type, std::string &outType, const char *bufferData,
                                              size_t bufferLength, esmb::ArgumentMap arguments, bool *shouldKill)>
    FunctionMapSig;

  typedef std::map<std::string, CmdOutput (*)(const std::string &type, std::string &outType,
                                              esmb::ArgumentMap arguments, bool *shouldKill)>
    NoInputFunctionMapSig;

  typedef std::map<std::string, FunctionArgs *> FunctionArgsMapSig;

  namespace Image {
    const FunctionMapSig FunctionMap = {
      {"blur",       &Blur      },
      {"bounce",     &Bounce    },
      {"caption",    &Caption   },
      {"captionTwo", &CaptionTwo},
      {"circle",     &Circle    },
      {"colors",     &Colors    },
      {"convert",    &Convert   },
      {"crop",       &Crop      },
      {"deepfry",    &Deepfry   },
      {"distort",    &Distort   },
      {"fade",       &Fade      },
      {"flag",       &Flag      },
      {"flip",       &Flip      },
      {"freeze",     &Freeze    },
      {"gamexplain", &Gamexplain},
      {"globe",      &Globe     },
      {"invert",     &Invert    },
      {"jpeg",       &Jpeg      },
      {"jumble",     &Jumble    },
#ifdef LQR_ENABLED
      {"magik",      &Magik     },
#endif
      {"meme",       &Meme      },
      {"mirror",     &Mirror    },
      {"motivate",   &Motivate  },
#ifdef ZXING_ENABLED
      {"qrread",     &QrRead    },
#endif
      {"reddit",     &Reddit    },
      {"resize",     &Resize    },
      {"reverse",    &Reverse   },
      {"scott",      &Scott     },
      {"slide",      &Slide     },
      {"snapchat",   &Snapchat  },
      {"speed",      &Speed     },
      {"spin",       &Spin      },
      {"spotify",    &Spotify   },
      {"squish",     &Squish    },
      {"swirl",      &Swirl     },
      {"tile",       &Tile      },
      {"uncanny",    &Uncanny   },
      {"uncaption",  &Uncaption },
      {"wall",       &Wall      },
      {"watermark",  &Watermark },
      {"whisper",    &Whisper   }
    };

    const NoInputFunctionMapSig NoInputFunctionMap = {
      {"homebrew", &Homebrew},
#if ZXING_ENABLED
      {"qrcreate", &QrCreate},
#endif
      {"sonic",    &Sonic   }
    };

    const std::vector<std::string> AnimFunctions = {
      "freeze",
      "reverse",
      "speed",
    };

    const FunctionArgsMapSig FunctionArgsMap = {
      {"blur",       &BlurArgs      },
      {"caption",    &CaptionArgs   },
      {"captionTwo", &CaptionTwoArgs},
      {"colors",     &ColorsArgs    },
      {"convert",    &ConvertArgs   },
      {"distort",    &DistortArgs   },
      {"fade",       &FadeArgs      },
      {"flag",       &FlagArgs      },
      {"flip",       &FlipArgs      },
      {"freeze",     &FreezeArgs    },
      {"gamexplain", &GamexplainArgs},
      {"globe",      &GlobeArgs     },
      {"homebrew",   &HomebrewArgs  },
      {"jpeg",       &JpegArgs      },
      {"jumble",     &JumbleArgs    },
      {"meme",       &MemeArgs      },
      {"mirror",     &MirrorArgs    },
      {"motivate",   &MotivateArgs  },
#if ZXING_ENABLED
      {"qrcreate",   &QrCreateArgs  },
#endif
      {"reddit",     &RedditArgs    },
      {"resize",     &ResizeArgs    },
      {"reverse",    &ReverseArgs   },
      {"scott",      &ScottArgs     },
      {"slide",      &SlideArgs     },
      {"snapchat",   &SnapchatArgs  },
      {"sonic",      &SonicArgs     },
      {"speed",      &SpeedArgs     },
      {"spin",       &SpinArgs      },
      {"spotify",    &SpotifyArgs   },
      {"uncanny",    &UncannyArgs   },
      {"uncaption",  &UncaptionArgs },
      {"watermark",  &WatermarkArgs },
      {"whisper",    &WhisperArgs   }
    };
  } // namespace Image
} // namespace esmb
