import ConvertCommand from "../convert.js";

class ConvertGIFCommand extends ConvertCommand {
  params = {
    outType: "gif",
  };

  static description = "Converts an image to GIF";
  static noImage = "You need to provide an image to convert to GIF!";
}

export default ConvertGIFCommand;
