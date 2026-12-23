import ConvertCommand from "../convert.js";

class ConvertJPEGCommand extends ConvertCommand {
  params = {
    outType: "jpeg",
  };

  static description = "Converts an image to JPEG";
  static noImage = "You need to provide an image to convert to JPEG!";
}

export default ConvertJPEGCommand;
