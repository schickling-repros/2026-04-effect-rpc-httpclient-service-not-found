/**
 * Minimal reproduction: @effect/rpc RpcClient + layerProtocolHttp
 * "Service not found: HttpClient" on successful server response.
 *
 * Prerequisites: an @effect/rpc JSON server on localhost:3849
 *   (e.g., discord-agent daemon with discord.listThreads handler)
 *
 * The client follows the idiomatic Layer.provide chain from the @effect/rpc
 * README. The HTTP transport works (confirmed via direct HttpClient.post),
 * but RpcClient.make's Protocol.run fiber fails to find HttpClient during
 * response processing.
 */
import { FetchHttpClient, HttpClient, HttpClientRequest } from "@effect/platform"
import { Rpc, RpcClient, RpcGroup, RpcSerialization } from "@effect/rpc"
import { Context, Effect, Layer, Schema } from "effect"

const SERVER_URL = process.env.RPC_URL ?? "http://localhost:3849"

// ── RPC definition (matches the server's handler) ──
const GetChannel = Rpc.make("discord.getChannel", {
  payload: Schema.Struct({ channelId: Schema.String }),
  success: Schema.Struct({
    id: Schema.String,
    name: Schema.String,
    parentId: Schema.optional(Schema.String),
  }),
  error: Schema.Never,
})
const MyApi = RpcGroup.make(GetChannel)

// ── Client (idiomatic pattern from @effect/rpc README) ──
class MyClient extends Context.Tag("MyClient")<MyClient, RpcClient.FromGroup<typeof MyApi>>() {
  static layer = Layer.scoped(MyClient, RpcClient.make(MyApi)).pipe(
    Layer.provide(RpcClient.layerProtocolHttp({ url: SERVER_URL })),
    Layer.provide(RpcSerialization.layerJson),
    Layer.provide(FetchHttpClient.layer),
  )
}

// ── Verify HTTP transport works ──
console.log(`Testing against ${SERVER_URL}`)
console.log("\n1. Direct HTTP POST (verifies transport)...")
await Effect.gen(function* () {
  const client = yield* HttpClient.HttpClient
  const body = JSON.stringify([{
    _tag: "Request", tag: "discord.getChannel", id: "1",
    payload: { channelId: "1489196890523308223" }, headers: [],
  }])
  const resp = yield* client.post(SERVER_URL, {
    body: { _tag: "Raw", body, contentType: "application/json" } as any,
  }).pipe(Effect.flatMap(r => r.text), Effect.scoped)
  console.log("   ✅ Server responded:", resp.slice(0, 100))
}).pipe(Effect.provide(FetchHttpClient.layer), Effect.runPromise)
  .catch(e => { console.log("   ❌ Transport failed:", String(e).slice(0, 100)); process.exit(1) })

// ── RPC call (fails with Service not found) ──
console.log("\n2. RpcClient call (should fail)...")
await Effect.gen(function* () {
  const client = yield* MyClient
  const result = yield* client.discord.getChannel({ channelId: "1489196890523308223" })
  console.log("   ✅ Got channel:", result.name)
}).pipe(
  Effect.provide(MyClient.layer),
  Effect.scoped,
  Effect.timeout("5 seconds"),
  Effect.runPromise,
).catch(e => {
  const m = String(e)
  if (m.includes("Service not found")) {
    console.log("   ��� Service not found:", m.match(/Service not found: ([^\n(]+)/)?.[1])
    console.log("\n   Bug: HttpClient is properly provided in the Layer chain but")
    console.log("   Protocol.run's forked fiber cannot find it during response processing.")
  } else if (m.includes("TimeoutException")) {
    console.log("   ❌ Timeout")
  } else {
    console.log("   ❌", m.slice(0, 200))
  }
  process.exit(1)
})
