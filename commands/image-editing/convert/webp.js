import ConvertCommand from "../convert.js";

class ConvertWEBPCommand extends ConvertCommand {
  params = {
    outType: "webp",
  };

  static description = "Converts an image to WEBP";
  static noImage = "You need to provide an image to convert to WEBP!";
}

export default ConvertWEBPCommand;
