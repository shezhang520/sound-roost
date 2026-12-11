"use strict";
(() => {
  // ../lib/music-quality.mjs
  var MUSIC_QUALITIES = Object.freeze({
    eco: { label: "\u6D41\u7545\u97F3\u8D28", badge: "\u6D41\u7545", bitrate: 64e3 },
    standard: { label: "\u6807\u51C6\u97F3\u8D28", badge: "\u6807\u51C6", bitrate: 128e3 },
    hq: { label: "HQ \u9AD8\u54C1\u8D28", badge: "HQ", bitrate: 256e3 },
    sq: { label: "SQ \u9AD8\u4FDD\u771F", badge: "SQ", bitrate: 32e4 }
  });
  var musicQuality = (value) => Object.hasOwn(MUSIC_QUALITIES, value) ? value : "hq";
  var musicBitrate = (value) => MUSIC_QUALITIES[musicQuality(value)].bitrate;
  function musicEncoding(bitrate) {
    return { codec: "opus", sampleRate: 48e3, numberOfChannels: 2, bitrate, bitrateMode: "variable" };
  }
  function musicQueueBytes(rate = 56e3, seconds = 0.8) {
    return Math.min(256e3, Math.max(24e3, Math.ceil(rate * seconds)));
  }
  var MusicEncoders = class {
    constructor(output, error) {
      this.output = output;
      this.error = error;
      this.encoders = /* @__PURE__ */ new Map();
      this.setProfiles(null);
    }
    setProfiles(profiles) {
      const wanted = Array.isArray(profiles) ? [...new Set(profiles.filter((v) => Object.hasOwn(MUSIC_QUALITIES, v)))].slice(0, 4) : ["legacy"];
      for (const [key, state] of this.encoders) if (!wanted.includes(key)) {
        state.encoder.close();
        this.encoders.delete(key);
      }
      for (const key of wanted) if (!this.encoders.has(key)) {
        const bitrate = key === "legacy" ? 128e3 : musicBitrate(key), config = musicEncoding(bitrate), state = { config, encoder: null };
        state.encoder = new AudioEncoder({ output: (chunk, meta) => this.output(key, chunk, meta.decoderConfig || state.config, state.config.bitrate), error: this.error });
        state.encoder.configure(config);
        this.encoders.set(key, state);
      }
      this.setBudget(this.budget);
    }
    // Only actual sender-uplink pressure limits all variants together. A slow
    // listener is handled by the host independently, without reducing other tiers.
    setBudget(total = Infinity) {
      this.budget = total;
      const streams = [...this.encoders].filter(([key]) => key !== "legacy"), nominal = streams.reduce((sum, [key]) => sum + musicBitrate(key), 0), scale = Math.min(1, total / (nominal || 1));
      for (const [key, state] of streams) {
        const bitrate = Math.max(16e3, Math.round(musicBitrate(key) * scale / 1e3) * 1e3);
        if (state.config.bitrate !== bitrate) {
          state.config = musicEncoding(bitrate);
          state.encoder.configure(state.config);
        }
      }
    }
    legacyRate(bitrate) {
      const state = this.encoders.get("legacy");
      if (state && state.config.bitrate !== bitrate) {
        state.config = musicEncoding(bitrate);
        state.encoder.configure(state.config);
      }
    }
    get wireRate() {
      return [...this.encoders.values()].reduce((sum, v) => sum + v.config.bitrate / 8 + 16e3, 0);
    }
    get queued() {
      return Math.max(0, ...[...this.encoders.values()].map((v) => v.encoder.encodeQueueSize));
    }
    encode(audio) {
      for (const state of this.encoders.values()) if (state.encoder.state === "configured") state.encoder.encode(audio);
    }
    reset() {
      for (const state of this.encoders.values()) {
        state.encoder.reset();
        state.encoder.configure(state.config);
      }
    }
    close() {
      for (const state of this.encoders.values()) if (state.encoder.state !== "closed") state.encoder.close();
      this.encoders.clear();
    }
  };

  // public/music-encoder-entry.mjs
  var media;
  var pcm;
  var pool;
  var heartbeat;
  var pumpTimer;
  var closed = false;
  var active = true;
  var initialized = false;
  var epoch;
  var frames = 0;
  var peer;
  var room;
  var ticket;
  var pumping = false;
  var variants = false;
  var credit = 3;
  var creditAt = 0;
  var lastBad = 0;
  var lastRaise = 0;
  var legacyRate = 128e3;
  var raw = [];
  var encoded = [];
  var text = new TextEncoder();
  var rawBytes = 0;
  var sent = 0;
  function stop() {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    clearTimeout(pumpTimer);
    raw.length = encoded.length = 0;
    pcm?.close();
    media?.close();
    pool?.close();
    close();
  }
  function fail(message) {
    if (closed) return;
    postMessage({ type: "error", message });
    stop();
  }
  function packet(key, chunk, config, bitrate) {
    const cfg = { codec: "opus", sampleRate: 48e3, numberOfChannels: 2 };
    if (config.description) cfg.description = Array.from(new Uint8Array(config.description));
    const header = text.encode(JSON.stringify({ peer, epoch, stream: "mic", kind: "audio", type: chunk.type, timestamp: chunk.timestamp, duration: chunk.duration || 2e4, config: cfg, ...key === "legacy" ? {} : { musicQuality: key, musicBitrate: bitrate } })), bytes = new Uint8Array(4 + header.length + chunk.byteLength);
    new DataView(bytes.buffer).setUint32(0, header.length);
    bytes.set(header, 4);
    chunk.copyTo(bytes.subarray(4 + header.length));
    return bytes;
  }
  function retry() {
    if (!pumpTimer && !closed) pumpTimer = setTimeout(() => {
      pumpTimer = null;
      pump();
    }, 10);
  }
  function pump() {
    if (closed || !active || !pool || pumping) return;
    pumping = true;
    try {
      const count = Math.max(1, pool.encoders.size), now = performance.now(), queueLimit = musicQueueBytes(pool.wireRate);
      const recovering = raw.length + encoded.length / count >= 6 && media?.readyState === 1 && media.bufferedAmount < queueLimit / 4;
      const rate = recovering ? 0.08 : 0.052, burst = recovering ? 6 : 3;
      credit = Math.min(burst * count, credit + Math.max(0, now - creditAt) * rate * count);
      creditAt = now;
      while (encoded.length && credit >= 1 && media?.readyState === 1 && media.bufferedAmount < queueLimit) {
        media.send(encoded.shift());
        credit--;
        sent++;
      }
      if (encoded.length > 100 * count || rawBytes > 3840 * 128) {
        fail("\u97F3\u4E50\u901A\u9053\u6301\u7EED\u79EF\u538B\uFF0C\u5DF2\u505C\u6B62\u64AD\u653E\uFF0C\u8BF7\u68C0\u67E5\u8FDE\u63A5\u540E\u91CD\u8BD5");
        return;
      }
      if (encoded.length > 24 * count) {
        retry();
        return;
      }
      while (raw.length && pool.queued < 8) {
        const bytes = raw.shift();
        rawBytes -= bytes.byteLength;
        const data = new AudioData({ format: "s16", sampleRate: 48e3, numberOfFrames: 960, numberOfChannels: 2, timestamp: frames++ * 2e4, data: bytes });
        try {
          pool.encode(data);
        } finally {
          data.close();
        }
      }
    } finally {
      pumping = false;
      if (!closed && (raw.length || encoded.length)) retry();
    }
  }
  function control(action, generation) {
    if (!["reset", "pause", "resume"].includes(action)) return;
    raw.length = encoded.length = 0;
    rawBytes = 0;
    frames = 0;
    epoch = typeof generation === "string" && /^[a-f0-9-]{36}$/.test(generation) ? generation : crypto.randomUUID();
    active = action !== "pause";
    credit = 3;
    creditAt = performance.now();
    pool?.reset();
  }
  function feedback(level) {
    if (variants) return;
    const now = performance.now();
    if (level > 0) {
      lastBad = now;
      legacyRate = Math.min(legacyRate, level >= 3 ? 32e3 : level === 2 ? 48e3 : 64e3);
    } else if (now - lastBad >= 2e4 && now - lastRaise >= 2e4) {
      lastRaise = now;
      legacyRate = Math.min(128e3, legacyRate + 32e3);
    }
    pool?.legacyRate(legacyRate);
  }
  function receive(bytes) {
    if (closed || !active || !(bytes instanceof ArrayBuffer) || !bytes.byteLength || bytes.byteLength % 3840 || bytes.byteLength > 15360) return;
    for (let at = 0; at < bytes.byteLength; at += 3840) {
      raw.push(bytes.slice(at, at + 3840));
      rawBytes += 3840;
    }
    pump();
  }
  async function start(value) {
    if (initialized) return;
    initialized = true;
    if (!/^[a-f0-9-]{36}$/.test(value.peer) || !/^[a-f0-9-]{36}$/.test(value.room) || !/^[a-f0-9]{64}$/.test(value.ticket)) throw Error("\u65E0\u6548\u673A\u5668\u4EBA\u901A\u9053");
    if (typeof AudioEncoder === "undefined" || typeof AudioData === "undefined" || !(await AudioEncoder.isConfigSupported(musicEncoding(32e4))).supported) {
      postMessage({ type: "unsupported" });
      close();
      return;
    }
    ({ peer, room, ticket } = value);
    epoch = crypto.randomUUID();
    pool = new MusicEncoders((key, chunk, config, rate) => {
      encoded.push(packet(key, chunk, config, rate));
      pump();
    }, () => fail("\u673A\u5668\u4EBA\u97F3\u9891\u7F16\u7801\u5931\u8D25\uFF0C\u8BF7\u91CD\u65B0\u6DFB\u52A0\u673A\u5668\u4EBA"));
    const base = location.origin.replace(/^http/, "ws");
    media = new WebSocket(base + "/robot-media?" + new URLSearchParams({ ticket, generations: "1" }));
    media.binaryType = "arraybuffer";
    media.onmessage = (e) => {
      if (typeof e.data !== "string") return;
      try {
        const v = JSON.parse(e.data);
        if (v.type === "music-network") feedback(v.level);
        if (v.type === "music-profiles" && Array.isArray(v.profiles)) {
          variants = true;
          pool.setProfiles(v.profiles);
          pump();
        }
      } catch {
      }
    };
    media.onerror = () => {
    };
    media.onclose = () => {
      if (!closed) fail("\u673A\u5668\u4EBA\u97F3\u9891\u8FDE\u63A5\u5DF2\u65AD\u5F00");
    };
    media.onopen = () => {
      media.send(JSON.stringify({ type: "music-variants", version: 1, generations: 1 }));
      pcm = new WebSocket(base + "/robot-external-pcm?" + new URLSearchParams({ ticket }));
      pcm.binaryType = "arraybuffer";
      pcm.onmessage = (e) => {
        if (e.data instanceof ArrayBuffer) receive(e.data);
        else try {
          const v = JSON.parse(e.data);
          if (v.type === "control") control(v.action, v.epoch);
        } catch {
        }
      };
      pcm.onclose = () => {
        if (!closed) fail("\u673A\u5668\u4EBA\u97F3\u6E90\u901A\u9053\u5DF2\u65AD\u5F00");
      };
      pcm.onerror = () => {
      };
      pcm.onopen = () => postMessage({ type: "ready", bitrate: legacyRate });
      heartbeat = setInterval(() => {
        if (media.readyState === 1) media.send(JSON.stringify({ type: "ping", time: performance.now() }));
        postMessage({ type: "stats", bitrate: Math.max(0, ...[...pool.encoders.values()].map((v) => v.config.bitrate)), profiles: [...pool.encoders.keys()], rawFrames: raw.length, encoderQueue: pool.queued, networkQueued: media.bufferedAmount, sent });
      }, 1e3);
    };
  }
  onmessage = (e) => {
    if (e.data?.type === "init") void start(e.data).catch(() => fail("\u673A\u5668\u4EBA\u72EC\u7ACB\u97F3\u9891\u7EBF\u7A0B\u542F\u52A8\u5931\u8D25"));
    if (e.data?.type === "close") stop();
  };
})();
