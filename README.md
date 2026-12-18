# dsh-plugin-provider-usage

A usage and balance meter for the DSH Web composer. It tracks OpenCode Go,
Kenari, and InferHub in one floating widget, and lets you enable, disable, add,
and remove providers from the widget itself.

## Built-in providers

| Provider | Adapter | API shape |
| --- | --- | --- |
| OpenCode Go | `opencode-go` | `GET {endpoint}` returning 5h/weekly/monthly usage |
| Kenari | `kenari` | `GET {baseURL}/v1/account/quota` and `/v1/account/balance` |
| InferHub | `inferhub` | `GET {baseURL}/v1/me/usage` |

## Install

```sh
dsh plugin --profile web add link:/absolute/path/to/dsh-kenari-usage
# or from GitHub
dsh plugin --profile web add github:farissbayu/dsh-kenari-usage
```

The bundle patch inserts the `provider-usage` entry. Restart `dsh web` after
adding or changing the bundle, then refresh the Web GUI.

## Add a provider

Open the widget panel (bottom-right), click the gear, then **Add provider**.
Pick one of the adapter types above, fill in the provider id, display name,
API key reference (optional; derived from the id when blank), API key
(optional; stored in the credential store), and endpoint/base URL.

For example, a second InferHub-compatible endpoint:

- Provider ID: `my-inferhub`
- Type: `InferHub`
- API key reference: `MY_INFERHUB_API_KEY`
- API key: `sk-...`
- Base URL: `https://api.example.com`

The same provider can be declared in `~/.dsh/profiles/<profile>/cordis.patch.yml`:

```yaml
- id: provider-usage
  config:
    providers:
      my-inferhub:
        adapter: inferhub
        label: My InferHub
        keyRef: MY_INFERHUB_API_KEY
        baseURL: https://api.example.com
```

Custom providers are stored under `providers.<id>` and can be removed from the
same management panel. Built-in providers can only be disabled, not removed.

## Pin providers

Each provider in the management panel has a **Pin** / **Pinned** button.
Pinned providers appear as compact pills in the corner; unpinned providers
stay in the hover panel. When nothing is pinned, a generic **Usage** pill
keeps the panel reachable. Set `pinned: false` on a provider in
`cordis.patch.yml` to unpin it from config.

## New API formats

The management panel can add providers that speak one of the three built-in
API shapes. A provider with a different usage API needs a small adapter in
`index.js`: add a `readX(provider, key, fetch)` function, register it in
`ADAPTERS`, and optionally add a default entry to `BUILTIN`.

## Development

```sh
node test.mjs
```
