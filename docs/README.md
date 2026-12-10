# Bitview and the Bitcoin Research Kit

[![Bitview](https://img.shields.io/crates/v/bitviewd.svg?label=bitviewd)](https://crates.io/crates/bitviewd)

Bitview is a free, open-source Bitcoin data server: on-chain metrics, blocks, mempool and mining data, with charts and an API, at [bitview.space](https://bitview.space) or beside your own Bitcoin Core node.

- **Bitcoin Research Kit (BRK):** reusable Rust primitives for reading Bitcoin
  Core data, RPC, mempool tracking, storage, domain types, and the on-chain
  price oracle.
- **Bitview:** the self-hostable application that composes BRK with a typed
  indexer and analytics plugin graph, query layer, REST server, website, and
  generated clients.

<!-- sponsors -->
**Sponsored by**

<a href="https://www.checkonchain.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/checkonchain-dark.svg" /><img src="../website/assets/used-by/checkonchain.svg" width="107" height="25" align="absmiddle" alt="Checkonchain" /></picture></a>

[Become a sponsor →](https://bitview.space/sponsors/)
<!-- /sponsors -->

<!-- used by -->
**Used by many projects, including**

<a href="https://sparrowwallet.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/sparrowwallet-dark.png" /><img src="../website/assets/used-by/sparrowwallet.png" width="24" height="24" align="absmiddle" alt="" /></picture> Sparrow Wallet</a>&emsp;
<a href="https://www.lookintobitcoin.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/lookintobitcoin-dark.png" /><img src="../website/assets/used-by/lookintobitcoin.png" width="157" height="19" align="absmiddle" alt="Look Into Bitcoin" /></picture></a>&emsp;
<a href="https://www.checkonchain.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/checkonchain-dark.svg" /><img src="../website/assets/used-by/checkonchain.svg" width="107" height="25" align="absmiddle" alt="Checkonchain" /></picture></a>&emsp;
<a href="https://thebitcoinlayer.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/thebitcoinlayer-dark.png" /><img src="../website/assets/used-by/thebitcoinlayer.png" width="69" height="29" align="absmiddle" alt="The Bitcoin Layer" /></picture></a>&emsp;
<a href="https://www.criptonoticias.com/"><img src="../website/assets/used-by/criptonoticias.png" width="153" height="22" align="absmiddle" alt="CriptoNoticias" /></a>&emsp;
<a href="https://newhedge.io/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/newhedge-dark.svg" /><img src="../website/assets/used-by/newhedge.svg" width="137" height="19" align="absmiddle" alt="Newhedge" /></picture></a>&emsp;
<a href="https://axeladlerjr.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/axeladlerjr-dark.svg" /><img src="../website/assets/used-by/axeladlerjr.svg" width="153" height="20" align="absmiddle" alt="Axel Adler Jr" /></picture></a>&emsp;
<a href="https://secretsatoshis.com/">Secret Satoshis</a>&emsp;
<a href="https://www.bitcoinaddict.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/bitcoinaddict-dark.png" /><img src="../website/assets/used-by/bitcoinaddict.png" width="113" height="30" align="absmiddle" alt="Bitcoin Addict Thailand" /></picture></a>&emsp;
<a href="https://blockunity.io/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/blockunity-dark.png" /><img src="../website/assets/used-by/blockunity.png" width="150" height="13" align="absmiddle" alt="Blockunity" /></picture></a>&emsp;
<a href="https://qfilabs.substack.com/"><img src="../website/assets/used-by/qfilabs.png" width="22" height="22" align="absmiddle" alt="" /> QFI Labs</a>&emsp;
<a href="https://www.glimpse.trading/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/glimpse-dark.svg" /><img src="../website/assets/used-by/glimpse.svg" width="92" height="25" align="absmiddle" alt="Glimpse" /></picture></a>&emsp;
<a href="https://github.com/aeonBTC/IbisWallet"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/ibiswallet-dark.png" /><img src="../website/assets/used-by/ibiswallet.png" width="42" height="26" align="absmiddle" alt="" /></picture> Ibis Wallet</a>&emsp;
<a href="https://loopxxi.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/loopxxi-dark.png" /><img src="../website/assets/used-by/loopxxi.png" width="73" height="29" align="absmiddle" alt="Loop XXI" /></picture></a>&emsp;
<a href="https://papanglabs.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/papanglabs-dark.svg" /><img src="../website/assets/used-by/papanglabs.svg" width="30" height="19" align="absmiddle" alt="" /></picture> Papang Labs</a>&emsp;
<a href="https://paradigma.education/"><img src="../website/assets/used-by/paradigma.svg" width="20" height="26" align="absmiddle" alt="" /> Paradigma Education</a>&emsp;
<a href="https://bitcoinpages.org/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/bitcoinpages-dark.png" /><img src="../website/assets/used-by/bitcoinpages.png" width="132" height="19" align="absmiddle" alt="Bitcoin Pages" /></picture></a>&emsp;
<a href="https://thesanctisletter.valuex-invest.com/">The Sanctis Letter</a>&emsp;
<a href="https://www.jameseastonuk.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/jameseaston-dark.svg" /><img src="../website/assets/used-by/jameseaston.svg" width="22" height="22" align="absmiddle" alt="" /></picture> James Easton</a>&emsp;
<a href="https://tradethecycle.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/tradethecycle-dark.svg" /><img src="../website/assets/used-by/tradethecycle.svg" width="81" height="29" align="absmiddle" alt="Trade The Cycle" /></picture></a>&emsp;
<a href="https://www.onekrypto.de/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/onekrypto-dark.svg" /><img src="../website/assets/used-by/onekrypto.svg" width="12" height="24" align="absmiddle" alt="" /></picture> OneKrypto</a>&emsp;
<a href="https://criptodata.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/criptodata-dark.svg" /><img src="../website/assets/used-by/criptodata.svg" width="25" height="19" align="absmiddle" alt="" /></picture> Criptodata</a>&emsp;
<a href="https://tradenorte.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/tradenorte-dark.png" /><img src="../website/assets/used-by/tradenorte.png" width="108" height="24" align="absmiddle" alt="TradeNorte" /></picture></a>&emsp;
<a href="https://bitcoinurpd.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/bitcoinurpd-dark.svg" /><img src="../website/assets/used-by/bitcoinurpd.svg" width="22" height="22" align="absmiddle" alt="" /></picture> Bitcoin URPD</a>&emsp;
<a href="https://bitcoinyears.com/"><img src="../website/assets/used-by/bitcoinyears.png" width="22" height="22" align="absmiddle" alt="" /> Bitcoin Years</a>&emsp;
<a href="https://frameterminal.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/frameterminal-dark.png" /><img src="../website/assets/used-by/frameterminal.png" width="147" height="19" align="absmiddle" alt="Frame Terminal" /></picture></a>&emsp;
<a href="https://daybreak.aronlab.dev/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/daybreak-dark.svg" /><img src="../website/assets/used-by/daybreak.svg" width="41" height="15" align="absmiddle" alt="" /></picture> Daybreak</a>&emsp;
<a href="https://dcacafe.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/dcacafe-dark.png" /><img src="../website/assets/used-by/dcacafe.png" width="94" height="25" align="absmiddle" alt="DCAcafé" /></picture></a>&emsp;
<a href="https://isbtccheap.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/isbtccheap-dark.png" /><img src="../website/assets/used-by/isbtccheap.png" width="29" height="29" align="absmiddle" alt="" /></picture> Is BTC Cheap?</a>&emsp;
<a href="https://atreidis.app/"><img src="../website/assets/used-by/atreidis.svg" width="19" height="22" align="absmiddle" alt="" /> Atreidis</a>&emsp;
<a href="https://bitstatedaily.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/bitstatedaily-dark.png" /><img src="../website/assets/used-by/bitstatedaily.png" width="24" height="24" align="absmiddle" alt="" /></picture> BitStateDaily</a>&emsp;
<a href="https://indigodevlab.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/indigodevlab-dark.png" /><img src="../website/assets/used-by/indigodevlab.png" width="24" height="24" align="absmiddle" alt="" /></picture> Indigo Dev Lab</a>&emsp;
<a href="https://jptsantossilva.github.io/BEC/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/bec-dark.svg" /><img src="../website/assets/used-by/bec.svg" width="35" height="13" align="absmiddle" alt="BEC" /></picture></a>&emsp;
<a href="https://entekhab.net/"><img src="../website/assets/used-by/entekhab.png" width="50" height="31" align="absmiddle" alt="" /> Entekhab</a>&emsp;
<a href="https://elektronics.dev/"><img src="../website/assets/used-by/elektron.svg" width="29" height="19" align="absmiddle" alt="" /> Elektron Energy</a>&emsp;
<a href="https://bitcoinprahoje.com.br/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/bitcoinhoje-dark.svg" /><img src="../website/assets/used-by/bitcoinhoje.svg" width="102" height="24" align="absmiddle" alt="Bitcoin Hoje" /></picture></a>&emsp;
<a href="https://btceveryday.ai/">BTCEveryDay</a>&emsp;
<a href="https://bulldata.app/"><img src="../website/assets/used-by/bulldata.svg" width="22" height="22" align="absmiddle" alt="" /> BullData</a>&emsp;
<a href="https://getmeridian.xyz/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/meridian-dark.svg" /><img src="../website/assets/used-by/meridian.svg" width="22" height="22" align="absmiddle" alt="" /></picture> Meridian</a>&emsp;
<a href="https://veltarq.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="../website/assets/used-by/veltarq-dark.png" /><img src="../website/assets/used-by/veltarq.png" width="120" height="14" align="absmiddle" alt="VELTARQ" /></picture></a>&emsp;
<a href="https://w-spot.app/">W-Spot</a>&emsp;
<a href="https://4dan.app/"><img src="../website/assets/used-by/4dan.png" width="25" height="29" align="absmiddle" alt="" /> 4dan</a>&emsp;
<a href="https://charts.allofthesewords.com/">All Of These Words</a>
<!-- /used by -->

See [Architecture](./ARCHITECTURE.md) for the component and data-flow details.

## Repository map

| Path | Purpose |
|---|---|
| `crates/brk_*` | Reusable Bitcoin primitives |
| `crates/bitview_plugin_*` | Official indexing and analytics plugins |
| `crates/bitview*` | Plugin contract, runtime, composition, query/server stack, daemon, code generation, and Rust clients |
| `crates/{vecdb,rawdb,byteview,fjall,lsm-tree}` | Storage and data infrastructure |
| [`examples/custom_plugin`](../examples/custom_plugin) | Runnable external-plugin and custom-composition example |
| [`modules/bitview-client`](../modules/bitview-client) | JavaScript/TypeScript client |
| [`packages/bitview_client`](../packages/bitview_client) | Python client |
| `website` | The site: its front page, Studio and apps, served by the server |
| `docs`, `benches`, `docker`, and `scripts` | Project documentation, measurements, packaging, and maintenance tooling |

## Use Bitview

The hosted website, API, and MCP endpoint require no account or authentication:

- [Bitview](https://bitview.space), its front page, Studio and apps
- [Interactive API](https://bitview.space/api)
- [OpenAPI](https://bitview.space/openapi.json)
- MCP client endpoint: `https://bitview.space/mcp`
- [CLI](https://crates.io/crates/bitview_cli)
- [JavaScript](https://www.npmjs.com/package/bitview-client)
- [Python](https://pypi.org/project/bitview-client)
- [Rust](https://crates.io/crates/bitview_client)

```bash
curl https://bitview.space/api/oracle/price
curl https://bitview.space/api/series/count
```

Find series identifiers with `/api/series/search?q=<concept>`.

## Self-host Bitview

```bash
rustup update && RUSTFLAGS="-C target-cpu=native" cargo install --locked bitviewd
bitviewd
```

The default composition needs Linux or macOS, a mainnet Bitcoin Core node with
RPC and complete `blk*.dat` files from genesis, about 290 GiB for Bitview plus
Bitcoin Core storage and growth headroom, and 16 GB of RAM recommended for a
full sync. The website and API are served at [localhost:3110](http://localhost:3110),
to this machine only unless `serverbind` says otherwise.

See the [`bitviewd` guide](../crates/bitviewd) for requirements, disk usage,
installation, configuration, initial sync, and custom compositions.

## Build with BRK

```toml
[dependencies]
brk_reader = "0.12"
brk_rpc = "0.12"
brk_types = "0.12"
```

For a new Bitview metric or composition, start with the
[custom plugin example](../examples/custom_plugin) and the
[`bitview_plugin` contract](../crates/bitview_plugin).

## Develop

The repository pins its Rust toolchain in `rust-toolchain.toml`.

```bash
cargo check --workspace
cargo api   # records the API snapshots
cargo bindgen   # regenerates the clients
```

## Documentation

- [Changelog](./CHANGELOG.md)
- [Professional hosting](./PROFESSIONAL_HOSTING.md)

## Support and community

BRK is supported by [OpenSats](https://opensats.org/) from December 2024 through
June 2027.

[Discord](https://discord.gg/WACpShCB7M) ·
[X](https://x.com/_nym21_) ·
[Issues](https://github.com/bitcoinresearchkit/mono/issues) ·
[Support](mailto:support@bitview.space)

### Donations

<a href="https://x.com/_Checkmatey_"><img src="./donors/checkmatey.jpg" width="50" height="50" alt="_Checkmatey_" title="_Checkmatey_" style="border-radius:50%" /></a>
<a href="https://x.com/JohanMBergman"><img src="./donors/johanmbergman.jpg" width="50" height="50" alt="Johan Bergman" title="Johan Bergman" style="border-radius:50%" /></a>
<a href="https://x.com/alonshvartsman"><img src="./donors/alonshvartsman.jpg" width="50" height="50" alt="Alon Shvartsman" title="Alon Shvartsman" style="border-radius:50%" /></a>
<a href="https://x.com/clearmined1"><img src="./donors/clearmined1.png" width="50" height="50" alt="ClearMined" title="ClearMined" style="border-radius:50%" /></a>
<a href="https://x.com/PositiveCrypto"><img src="./donors/positivecrypto.jpg" width="50" height="50" alt="Philip Swift" title="Philip Swift" style="border-radius:50%" /></a>

<img src="./qr.png" alt="Bitcoin donation QR code" width="120" />

[`bc1pkqvzn3pepug695xtvwmpm0sjd6n9j55v792cwfruzkqzrf2jn47s3hq0ts`](bitcoin:bc1pkqvzn3pepug695xtvwmpm0sjd6n9j55v792cwfruzkqzrf2jn47s3hq0ts)

## License

[MIT](../LICENSE)
