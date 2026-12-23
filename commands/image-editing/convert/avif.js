import ConvertCommand from "../convert.js";

class ConvertAVIFCommand extends ConvertCommand {
  params = {
    outType: "avif",
  };

  static description = "Converts an image to AVIF (Note: animation not yet supported)";
  static noImage = "You need to provide an image to convert to AVIF!";
}

export default ConvertAVIFCommand;
