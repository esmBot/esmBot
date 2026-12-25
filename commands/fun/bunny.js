import Command from "#cmd-classes/command.js";

class BunnyCommand extends Command {
  async run() {
    await this.acknowledge();
    try {
      const data = await fetch("https://files.esmbot.net/bunny", {
        method: "HEAD",
        signal: AbortSignal.timeout(3000),
        redirect: "manual",
      });
      return `https://files.esmbot.net${data.headers.get("location")}`;
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        this.success = false;
        return this.getString("commands.responses.bunny.error");
      }
    }
  }

  static description = "Gets a random rabbit picture";
  static aliases = ["rabbit", "bnuuy", "bun"];
}

export default BunnyCommand;
