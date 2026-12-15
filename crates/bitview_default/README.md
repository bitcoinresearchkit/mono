# bitview_default

The default typed plugin graph and compute schedule used by Bitview.

The official [`bitviewd`](https://crates.io/crates/bitviewd) daemon selects this
set by default. Custom applications can reuse or extend `DefaultPlugins` and
run the resulting composition through [`bitview`](https://crates.io/crates/bitview).

The composition runs plugins after their dependencies and publishes reads only
after the entire graph succeeds.

Inputs and Outputs finish their contributions before UTXO Set updates the
canonical origin state; Patoshi runs right after Outputs, whose spends it reads. UTXOs and Addresses run alongside each other and alongside
Outputs, UTXO Set and Age: both read only the Indexer, Mappings and Price.
One walk of the UTXO Set's history then computes everything that follows the coins
block by block: the URPD history, Age, and Profitability, which splits all,
short-term and long-term holders into percentage profit/loss bands and computes the
cost bases of the seven overlapping age filters. Holders derives those filters from
Age’s completed disjoint accounting and Profitability's cost bases; Entry then
classifies outputs by creation price against its all-chain capitalized price. Cointime and Coinflow
compute their scalar and URPD metrics before Bedrock consumes their completed
sources. These models walk the URPD history the UTXO Set stores after every block,
each with its own resumable `UrpdWalk`, and share the metric algorithms in
`bitview_urpd`.

Age keeps disjoint age, creation-year and epoch cohorts; Holders owns the
overlapping filters, including their basic profit/loss, cost-basis percentiles
and density.
