# Local Gateway Providers

MicroForge can connect to locally running OmniRoute and 9Router instances through their OpenAI-compatible `/v1` endpoints.

## Defaults

- OmniRoute: `http://127.0.0.1:20128/v1`
- 9Router: `http://127.0.0.1:20129/v1`

Both upstream projects document `20128` as their default port. MicroForge uses `20129` for 9Router so both sidecars can run together without a port collision.

## Model Discovery

MicroForge probes `/v1/models` and uses the returned catalog. Set `OMNIROUTE_DEFAULT_MODEL` or `NINEROUTER_DEFAULT_MODEL` when a specific model or gateway combo should be selected.

OmniRoute's documented combo names include `auto`, `auto/fast`, and `auto/coding`. 9Router model IDs are discovered from its live catalog rather than hardcoded.

## Safety

- Gateway URLs must resolve to `localhost`, `127.0.0.1`, or `::1`.
- Gateway providers are explicit-selection only.
- They are never automatic fallback providers.
- A gateway may route to free, paid, or subscription upstreams. MicroForge cannot verify the upstream cost tier from the local OpenAI-compatible endpoint.
- API keys are optional only when the local gateway permits unauthenticated loopback requests.
- Detection probes model metadata; it does not submit a completion.

## Configuration

```sh
OMNIROUTE_API_KEY=
OMNIROUTE_BASE_URL=http://127.0.0.1:20128/v1
OMNIROUTE_DEFAULT_MODEL=auto

NINEROUTER_API_KEY=
NINEROUTER_BASE_URL=http://127.0.0.1:20129/v1
NINEROUTER_DEFAULT_MODEL=
```

Run `npm run inspect` to refresh provider reports and `npm run gateway:check` for the offline adapter harness.
