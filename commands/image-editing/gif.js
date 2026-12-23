import ConvertGIFCommand from "./convert/gif.js";

class GIFCommand extends ConvertGIFCommand {
  static description = "Converts an image into a GIF (deprecated, use /convert gif)";
  static aliases = ["gif", "getgif", "togif", "tgif", "gifify"];
}

export default GIFCommand;
