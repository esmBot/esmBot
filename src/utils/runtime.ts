import process from "node:process";

export function detectRuntime() {
  // todo: rely less on node:process for deno (and other runtimes) detection
  if (process.versions.deno) {
    return {
      type: "deno",
      version: process.versions.deno,
      tsLoad: true,
      platform: process.platform,
    };
  }
  if (process.versions.node) {
    return {
      type: "node",
      version: process.versions.node,
      tsLoad: true,
      platform: process.platform,
    };
  }
  return {
    type: "unknown",
    version: null,
    tsLoad: false,
    platform: "unknown",
  };
}

// abstraction for future runtime support
export function getEnv(name: string) {
  return process.env[name];
}
