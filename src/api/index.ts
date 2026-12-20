import { Buffer } from "node:buffer";
import EventEmitter from "node:events";
import { createServer } from "node:http";
import process from "node:process";
import { DiscordHTTPError, DiscordRESTError, type RawMessage } from "oceanic.js";
import { serializeError } from "serialize-error";
import type WSocket from "ws";
import { WebSocketServer, type ErrorEvent } from "ws";
import logger from "#utils/logger.js";
import { media } from "#utils/mediaLib.js";
import run from "#utils/mediaRunner.js";
import { getEnv } from "#utils/runtime.js";
import { cleanAlt, cleanFilename } from "#utils/sanitize.js";
import type { JobOutput, MediaFormats, MediaParams } from "#utils/types.js";

const formats = media.init();

const cacheTimeout = 15 * 60 * 1000; // jobs are deleted 15 minutes after completion if not fetched

const Rerror = 0x01;
const Tqueue = 0x02;
const Rqueue = 0x03;
const Tcancel = 0x04;
const Rcancel = 0x05;
const Twait = 0x06;
const Rwait = 0x07;
const Rinit = 0x08;
const Rsent = 0x09;
const Rclose = 0xff;

const log = (msg: string, jobNum?: number) => {
  logger.log("main", `${jobNum != null ? `[Job ${jobNum}] ` : ""}${msg}`);
};
const error = (msg: string | Error | ErrorEvent, jobNum?: number) => {
  logger.error(`${jobNum != null ? `[Job ${jobNum}] ` : ""}${msg}`);
};

interface VerifyEvents {
  error: [err: Error];
  end: [tag: Buffer];
}

interface Job {
  num: number;
  msg: MediaParams;
  verifyEvent: EventEmitter<VerifyEvents>;
  tag?: Buffer;
  error?: Error;
  data?: Buffer;
  ext?: string;
  spoiler?: boolean;
}

interface MiniJob {
  id: bigint;
  msg: MediaParams;
  num: number;
}

class JobCache<K, V> extends Map<K, V> {
  private delListener: ((size: number) => void) | undefined;
  private timeouts: Map<K, ReturnType<typeof setTimeout>> = new Map();

  markFinished(key: K) {
    const handle = setTimeout(() => {
      this.delete(key);
    }, cacheTimeout);
    this.timeouts.set(key, handle);
  }

  delete(key: K) {
    const out = super.delete(key);
    this.delListener?.(this.size);
    const handle = this.timeouts.get(key);
    if (handle) {
      clearTimeout(handle);
      this.timeouts.delete(key);
    }
    return out;
  }

  delListen(func: (size: number) => void) {
    this.delListener = func;
  }
}

const jobs = new JobCache<bigint, Job>();
// Should look like ID : { msg: "request", num: <job number> }

const PASS = getEnv("PASS");

// Used for direct media uploads
const clientID = getEnv("CLIENT_ID");
const discordBaseURL = getEnv("REST_PROXY") || "https://discord.com/api/v10";

function errToBuf(err: unknown) {
  const serialized = serializeError(err);
  return Buffer.from(JSON.stringify(serialized));
}

/**
 * Accept a media job.
 */
async function acceptJob(id: bigint, sock: WSocket): Promise<void> {
  const job = jobs.get(id)!;
  try {
    await runJob(
      {
        id: id,
        msg: job.msg,
        num: job.num,
      },
      sock,
    );
    log(`Job ${id} has finished`);
  } catch (err) {
    if (!(err instanceof Error)) return;
    error(`Error on job ${id}: ${err}`, job.num);
    const newJob = jobs.get(id)!;
    if (!newJob.tag) {
      newJob.error = err;
      jobs.set(id, newJob);
      return;
    }
    jobs.delete(id);
    sock.send(Buffer.concat([Buffer.from([Rerror]), newJob.tag, errToBuf(err)]));
  }

  // Because malloc_trim can sometimes take longer than expected,
  // we wait until all* jobs are finished before trimming to avoid potential issues.
  // See the comment in natives/node/media.cc for more info
  if (jobs.size <= 1) {
    media.trim();
  }
}

function waitForVerify(event: EventEmitter<VerifyEvents>): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    event.once("end", (r) => resolve(r));
    event.once("error", (e) => reject(e));
  });
}

const wss = new WebSocketServer({ clientTracking: true, noServer: true });

wss.on("connection", (ws, request) => {
  logger.log("info", `WS client ${request.socket.remoteAddress}:${request.socket.remotePort} has connected`);
  ws.binaryType = "nodebuffer";
  const cur = Buffer.alloc(2);
  cur.writeUInt16LE(jobs.size);
  const cmdFormats: MediaFormats = {};
  if (media.funcs.image && formats.image) {
    cmdFormats.image = {};
    for (const cmd of media.funcs.image) {
      cmdFormats.image[cmd.name] = formats.image;
    }
  }
  const init = Buffer.concat([
    Buffer.from([Rinit]),
    Buffer.from([0x00, 0x00, 0x00, 0x00]),
    cur,
    Buffer.from(JSON.stringify(cmdFormats)),
  ]);
  ws.send(init);

  ws.addEventListener("error", (err) => {
    error(err);
  });

  ws.addEventListener("message", ({ data: msg }) => {
    if (!(msg instanceof Buffer)) return;
    const opcode = msg.readUint8(0);
    const tag = msg.subarray(1, 3);
    const req = msg.toString().slice(3);
    if (opcode === Tqueue) {
      const id = msg.readBigInt64LE(3);
      const obj = msg.subarray(11).toString();
      const parsed = JSON.parse(obj);
      const job = { msg: parsed, num: jobs.size, verifyEvent: new EventEmitter<VerifyEvents>() };
      jobs.set(id, job);

      const newBuffer = Buffer.concat([Buffer.from([Rqueue]), tag]);
      ws.send(newBuffer);

      log(
        `Got WS request for job ${JSON.stringify(parsed, (k, v) => {
          if (k === "inputs" && v && v.length > 1) return [v[0], "..."];
          if (k === "token") return null;
          return v;
        })} with id ${id}`,
        job.num,
      );
      acceptJob(id, ws);
    } else if (opcode === Tcancel) {
      jobs.delete(BigInt(req));
      const cancelResponse = Buffer.concat([Buffer.from([Rcancel]), tag]);
      ws.send(cancelResponse);
    } else if (opcode === Twait) {
      const id = msg.readBigUInt64LE(3);
      const job = jobs.get(id);
      if (!job) {
        const errorResponse = Buffer.concat([Buffer.from([Rerror]), tag, errToBuf(new Error("Invalid job ID"))]);
        ws.send(errorResponse);
        return;
      }
      if (job.error) {
        if (job.verifyEvent.listeners("error").length !== 0) {
          job.verifyEvent.emit("error", job.error);
        }
        jobs.delete(id);
        const errorResponse = Buffer.concat([Buffer.from([Rerror]), tag, errToBuf(job.error)]);
        ws.send(errorResponse);
        return;
      }
      job.verifyEvent.emit("end", tag);
      job.tag = tag;
      jobs.set(id, job);
    } else {
      logger.warn("Could not parse WS message");
    }
  });

  ws.addEventListener("close", () => {
    logger.log("info", `WS client ${request.socket.remoteAddress}:${request.socket.remotePort} has disconnected`);
  });
});

wss.on("error", (err) => {
  logger.error("A WS error occurred: ", err);
});

const httpServer = createServer();

httpServer.on("request", (req, res) => {
  if (req.method !== "GET") {
    res.statusCode = 405;
    return res.end("405 Method Not Allowed");
  }
  if (PASS && req.headers.authentication !== PASS) {
    res.statusCode = 401;
    return res.end("401 Unauthorized");
  }
  if (!req.url) {
    res.statusCode = 400;
    return res.end("400 Bad Request");
  }
  const reqUrl = new URL(req.url, `http://${req.headers.host}`);
  if (reqUrl.pathname === "/media" && req.method === "GET") {
    const param = reqUrl.searchParams.get("id");
    if (!param) {
      res.statusCode = 400;
      return res.end("400 Bad Request");
    }
    const id = BigInt(param);
    if (!jobs.has(id)) {
      res.statusCode = 404;
      return res.end("404 Not Found");
    }
    log(`Sending media data for job ${id} to ${req.socket.remoteAddress}:${req.socket.remotePort} via HTTP`);
    const job = jobs.get(id)!;
    let contentType: string | undefined;
    switch (job.ext) {
      case "gif":
        contentType = "image/gif";
        break;
      case "png":
        contentType = "image/png";
        break;
      case "jpeg":
      case "jpg":
        contentType = "image/jpeg";
        break;
      case "webp":
        contentType = "image/webp";
        break;
      case "avif":
        contentType = "image/avif";
        break;
    }
    if (contentType) res.setHeader("Content-Type", contentType);
    else res.setHeader("Content-Type", job.ext ?? "application/octet-stream");
    if (job.spoiler) res.setHeader("X-Spoiler", "true");
    jobs.delete(id);
    return res.end(job.data);
  }
  if (reqUrl.pathname === "/count" && req.method === "GET") {
    logger.debug(`Sending job count to ${req.socket.remoteAddress}:${req.socket.remotePort} via HTTP`);
    return res.end(jobs.size.toString());
  }
  res.statusCode = 404;
  return res.end("404 Not Found");
});

httpServer.on("upgrade", (req, sock, head) => {
  if (!req.url) {
    sock.write("HTTP/1.1 400 Bad Request\r\n\r\n");
    sock.destroy();
    return;
  }
  const reqUrl = new URL(req.url, `http://${req.headers.host}`);

  if (PASS && req.headers.authentication !== PASS) {
    sock.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    sock.destroy();
    return;
  }

  if (reqUrl.pathname === "/sock") {
    wss.handleUpgrade(req, sock, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  } else {
    sock.destroy();
  }
});

httpServer.on("error", (e) => {
  error("An HTTP error occurred: " + e);
});
const port = Number(getEnv("PORT")) || 3762;
httpServer.listen(port, () => {
  logger.info(`HTTP and WS listening on port ${port}`);
});

function stopHTTPServer() {
  httpServer.close((e) => {
    if (e) {
      error(e);
      process.exit(1);
    }
    logger.info("Stopped HTTP server");
    media.shutdown();
    process.exit();
  });
}

let stopping = false;

function sigHandler(signal: NodeJS.Signals) {
  if (stopping) {
    logger.info(`Another ${signal} detected, forcing shutdown...`);
    media.shutdown();
    process.exit();
  }
  stopping = true;
  logger.info(`${signal} detected, finishing jobs and shutting down...`);
  httpServer.removeAllListeners("upgrade");
  const closeResponse = Buffer.concat([Buffer.from([Rclose])]);
  for (const client of wss.clients) {
    client.send(closeResponse);
  }
  wss.close((e) => {
    if (e) {
      error(e);
      process.exit(1);
    }
    logger.info("Stopped WS server");
    if (jobs.size > 0) {
      jobs.delListen((size) => {
        if (size > 0) return;
        logger.info("All jobs finished");
        stopHTTPServer();
      });
    } else {
      stopHTTPServer();
    }
  });
}

process.on("SIGINT", (s) => sigHandler(s));
process.on("SIGTERM", (s) => sigHandler(s));

const allowedExtensions = ["gif", "png", "jpeg", "jpg", "webp", "avif"];
const defaultFileSize = 20971520;

async function finishJob(data: JobOutput, job: MiniJob, object: MediaParams, ws: WSocket) {
  log(`Sending result of job ${job.id}`, job.num);
  const jobObject = jobs.get(job.id)!;
  jobObject.data = data.buffer;
  jobObject.ext = data.type;
  jobObject.spoiler = data.spoiler;
  let tag: Buffer;
  if (!jobObject.tag) {
    tag = await waitForVerify(jobObject.verifyEvent);
  } else {
    tag = jobObject.tag;
  }

  if (!jobObject.ext || !jobObject.data) {
    throw Error("Job result not found despite finish signal");
  }

  jobs.set(job.id, jobObject);
  jobs.markFinished(job.id);
  let r: RawMessage | undefined;
  const fileSize = object.filesize && object.filesize > 0 ? object.filesize : defaultFileSize;
  if (clientID && object.token && allowedExtensions.includes(jobObject.ext) && jobObject.data.length <= fileSize) {
    const form = new FormData();
    const filename = `${jobObject.spoiler || object.spoiler ? "SPOILER_" : ""}${(object.filename && cleanFilename(object.filename)) || object.cmd}.${jobObject.ext}`;
    form.set("files[0]", new Blob([jobObject.data]), filename);
    const alt = object.alt && cleanAlt(object.alt);
    if (alt)
      form.set(
        "payload_json",
        JSON.stringify({
          attachments: [
            {
              id: 0,
              description: alt,
            },
          ],
        }),
      );
    try {
      const res = await fetch(`${discordBaseURL}/webhooks/${clientID}/${object.token}`, {
        method: "POST",
        signal: AbortSignal.timeout(Number(getEnv("REST_TIMEOUT_MS")) || 15000),
        body: form,
      });
      if (!res.ok) {
        let resObj: string | object;
        try {
          resObj = (await res.json()) as Record<string, unknown>;
        } catch {
          try {
            resObj = await res.text();
          } catch {
            throw new Error(`Request failed with response ${res.status}`);
          }
        }
        throw new (typeof resObj === "string" ? DiscordHTTPError : DiscordRESTError)(res, resObj, "POST");
      }
      r = (await res.json()) as RawMessage;
    } catch (e) {
      error(
        `Error while sending job ${job.id}, will attempt to send back to the bot: ${e instanceof Error && e.cause ? e.cause : e}`,
        job.num,
      );
    }
  }

  let response: Buffer;
  if (r) {
    jobs.delete(job.id);
    const attachment = r.attachments[0];
    response = Buffer.concat([Buffer.from([Rsent]), tag, Buffer.from(JSON.stringify(attachment ?? {}))]);
  } else {
    response = Buffer.concat([Buffer.from([Rwait]), tag]);
  }
  ws.send(response);
}

/**
 * Run a media job.
 */
async function runJob(job: MiniJob, ws: WSocket): Promise<void> {
  log(`Job ${job.id} started`, job.num);
  const data = await run(job.msg);
  await finishJob(data, job, job.msg, ws);
}
