import ConvertCommand from "../convert.js";

class ConvertPNGCommand extends ConvertCommand {
  params = {
    outType: "png",
  };

  static description = "Converts an image to PNG";
  static noImage = "You need to provide an image to convert to PNG!";
}

export default ConvertPNGCommand;
