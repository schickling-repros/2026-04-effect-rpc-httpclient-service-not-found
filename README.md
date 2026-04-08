# @effect/rpc: Service not found HttpClient during response processing

`RpcClient.make` + `layerProtocolHttp` + `layerJson` fails with `Service not found: @effect/platform/HttpClient` when the server returns a successful response.

The HTTP transport itself works (direct `HttpClient.post` succeeds). The error occurs inside `Protocol.run`'s forked fiber during response processing — the `HttpClient` service is provided in the Layer chain but doesn't reach the forked fiber.

## Reproduction

Requires an `@effect/rpc` JSON server on `localhost:3849` (or set `RPC_URL`).

```bash
bun install
bun run repro.ts
```

Or with a custom server URL:

```bash
RPC_URL=http://localhost:3000/rpc bun run repro.ts
```

## Expected

RPC call succeeds and returns the server's response.

## Actual

```
1. Direct HTTP POST (verifies transport)...
   ✅ Server responded: [{"_tag":"Exit","exit":{"_tag":"Success",...}}]

2. RpcClient call (should fail)...
   ❌ Service not found: @effect/platform/HttpClient
```

## Analysis

- Direct `HttpClient.post` to the same server works fine
- The Layer.provide chain matches the @effect/rpc README pattern
- `Protocol.run` is `Effect.forkScoped` (RpcClient.ts:768) — the forked fiber should inherit the parent's context but HttpClient is missing during response processing
- Confirmed on both Bun 1.3.11 and Node.js 24.14.0

## Versions

- effect: 3.21.0
- @effect/rpc: 0.75.0
- @effect/platform: 0.96.0

## Related Issue

https://github.com/Effect-TS/effect/issues/6159
