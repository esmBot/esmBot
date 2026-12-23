import MediaCommand from "#cmd-classes/mediaCommand.js";
import { commands } from "#utils/collections.js";

class ConvertCommand extends MediaCommand {
  async run() {
    if (this.cmdName === "convert" || !commands.has(this.cmdName)) {
      this.success = false;
      return this.getString(`commands.responses.${this.cmdName.split(" ")[0]}.invalid`);
    }
    return super.run();
  }

  static description = "Converts between different image formats";
  static aliases = ["conv"];

  static alwaysGIF = true;
  static command = "convert";
}

export default ConvertCommand;
