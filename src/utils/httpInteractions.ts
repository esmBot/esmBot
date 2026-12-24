import type { webcrypto } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { pipeline, Readable } from "node:stream";
import { Client, Constants, Interaction, type File } from "oceanic.js";
import type { DatabasePlugin } from "../database.ts";
import events from "../events/index.ts";
import logger from "./logger.ts";

const INTERACTION_CALLBACK_ROUTE = "/interactions/:id/:token/callback";
const MAX_BODY_BYTES = 1024 * 1024;

const pending = new Map<string, ServerResponse>();

function respondInteraction(res: ServerResponse, json: unknown, files?: Array<File>) {
  // adapted from https://github.com/OceanicJS/Oceanic/blob/v1.16.0/lib/rest/RequestHandler.ts#L130-L151
  const stringBody = JSON.stringify(json, (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v));
  if (!files?.length) {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(stringBody);
    return;
  }
  const data = new FormData();
  data.set("payload_json", stringBody);
  let index = 0;
  for (const file of files) {
    index++;
    if (file.index !== undefined) {
      index = file.index;
    }
    if (!file.contents) {
      continue;
    }
    data.set(file.field ?? `files[${index}]`, new Blob([file.contents]), file.name);
  }
  const webRes = new Response(data);
  res.writeHead(200, { "content-type": webRes.headers.get("content-type")! });
  pipeline(Readable.fromWeb(webRes.body!), res, () => {});
}

function interceptCallbacks(client: Client) {
  const authReq = client.rest.authRequest.bind(client.rest);
  client.rest.authRequest = async (options) => {
    if (options.method === "POST" && options.route === INTERACTION_CALLBACK_ROUTE) {
      const id = options.path.split("/")[2];
      const res = pending.get(id);
      if (res && !res.headersSent && !res.destroyed) {
        respondInteraction(res, options.json, options.files);
        // getMessage() will fall back to getOriginal()
        return { interaction: { id } } as never;
      }
    }
    return authReq(options);
  };
}

export const createInteractionServer = (client: Client, key: webcrypto.CryptoKey, database?: DatabasePlugin) => {
  interceptCallbacks(client);

  async function handle(req: IncomingMessage, res: ServerResponse) {
    if (req.method !== "POST") {
      res.writeHead(405).end();
      return;
    }

    const signature = req.headers["x-signature-ed25519"];
    const timestamp = req.headers["x-signature-timestamp"];
    if (typeof signature !== "string" || typeof timestamp !== "string") {
      res.writeHead(401).end();
      return;
    }

    const timestampBuf = Buffer.from(timestamp);
    const chunks: Array<Buffer> = [timestampBuf];
    let length = 0;
    for await (const chunk of req as AsyncIterable<Buffer>) {
      length += chunk.length;
      if (length > MAX_BODY_BYTES) {
        res.writeHead(413).end();
        return;
      }
      chunks.push(chunk);
    }
    const data = Buffer.concat(chunks);

    const verified = await crypto.subtle.verify({ name: "Ed25519" }, key, Buffer.from(signature, "hex"), data);
    if (!verified) {
      res.writeHead(401).end();
      return;
    }

    const interaction = Interaction.from(JSON.parse(data.toString("utf8", timestampBuf.length)), client);
    if (interaction.isPingInteraction()) {
      respondInteraction(res, { type: Constants.InteractionResponseTypes.PONG });
      return;
    }

    pending.set(interaction.id, res);
    res.once("close", () => pending.delete(interaction.id));
    await events.interactionCreate({ client, database }, interaction);
  }

  return createServer(async (req, res) => {
    await handle(req, res).catch((e) => logger.error(`Failed to handle HTTP interaction: ${e}`));
    if (!res.headersSent && !res.destroyed) res.writeHead(500).end();
  });
};
