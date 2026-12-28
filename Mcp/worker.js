import { DurableObject } from "cloudflare:workers";

export class McpRelay extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ws = null;
    this.pollResolver = null;
    this.pendingTasks = [];
    this.waitingClients = new Map();
  }

  async fetch(request) {
    const url = new URL(request.url);
    const secret = url.searchParams.get("secret");

    // 1. WebSocket 隧道接入（适配 a-Shell mini）
    if (request.headers.get("Upgrade") === "websocket") {
      if (secret !== this.env.TUNNEL_SECRET) {
        return new Response("Unauthorized", { status: 401 });
      }
      const [client, server] = Object.values(new WebSocketPair());
      if (this.ws) {
        try { this.ws.close(1000, "New connection"); } catch (e) {}
      }
      server.accept();
      this.ws = server;

      server.addEventListener("message", (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "response" && this.waitingClients.has(msg.id)) {
            const resolve = this.waitingClients.get(msg.id);
            this.waitingClients.delete(msg.id);
            resolve(msg);
          }
        } catch (e) {}
      });
      server.addEventListener("close", () => {
        if (this.ws === server) this.ws = null;
      });
      return new Response(null, { status: 101, webSocket: client });
    }

    // 2. HTTP 长轮询拉取任务（适配纯 Loon 插件脚本）
    if (url.pathname === "/poll") {
      if (secret !== this.env.TUNNEL_SECRET) {
        return new Response("Unauthorized", { status: 401 });
      }
      if (this.pendingTasks.length > 0) {
        return Response.json(this.pendingTasks.shift());
      }
      return await new Promise((resolve) => {
        const timer = setTimeout(() => {
          this.pollResolver = null;
          resolve(Response.json({ type: "empty" }));
        }, 25000);

        this.pollResolver = (task) => {
          clearTimeout(timer);
          this.pollResolver = null;
          resolve(Response.json(task));
        };
      });
    }

    // 3. Loon 插件回传执行结果
    if (url.pathname === "/reply" && request.method === "POST") {
      if (secret !== this.env.TUNNEL_SECRET) {
        return new Response("Unauthorized", { status: 401 });
      }
      const resData = await request.json();
      if (this.waitingClients.has(resData.id)) {
        const resolve = this.waitingClients.get(resData.id);
        this.waitingClients.delete(resData.id);
        resolve(resData);
      }
      return new Response("OK");
    }

    // 4. 接收 Grok Build / Claude / Muse 发来的标准 MCP 请求
    const reqId = crypto.randomUUID();
    const bodyText = await request.text();
    const headersObj = {};
    for (const [k, v] of request.headers.entries()) {
      if (!["host", "cf-connecting-ip", "cf-ray", "x-forwarded-for"].includes(k.toLowerCase())) {
        headersObj[k] = v;
      }
    }

    const task = {
      type: "request",
      id: reqId,
      method: request.method,
      path: url.pathname + url.search,
      headers: headersObj,
      body: bodyText,
    };

    const clientPromise = new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.waitingClients.delete(reqId);
        resolve({
          status: 504,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ error: "iOS Loon MCP Timeout or Offline" }),
        });
      }, 28000);

      this.waitingClients.set(reqId, (data) => {
        clearTimeout(timer);
        resolve(data);
      });
    });

    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify(task));
    } else if (this.pollResolver) {
      this.pollResolver(task);
    } else {
      this.pendingTasks.push(task);
    }

    const finalRes = await clientPromise;
    return new Response(finalRes.body, {
      status: finalRes.status || 200,
      headers: finalRes.headers || { "Content-Type": "application/json" },
    });
  }
}

export default {
  async fetch(request, env) {
    const id = env.MCP_RELAY.idFromName("ios-loon");
    return env.MCP_RELAY.get(id).fetch(request);
  },
};
