# Addresses

Owns address records and the address metrics, members first: every address type together
at the root, each type under `types` (P2PK one type; P2A, one fixed script, is not an
address type), each balance band under `balances`. A member holds funded, empty, total and
new counts, activity, the average balance, reuse, respending and exposure, each predicate with
its outputs, inputs and active addresses; a band holds its address count, supply, unspent
outputs, transfer volume, realized cap and profit/loss, and its exposed addresses and supply.
A member also splits its exposed supply by the calendar year its addresses last signed, from a
height each funded record keeps. The root alone holds the exposed supply's flows, where they land
included, and by first funding year its part at addresses that never spent. It also ranks the
exposed addresses by balance, in bins 1/64 of a decade wide saved with the bands' caps: what the
largest 1 to 1M hold and how few hold half, the addresses in the bin a rank falls in counting at
its average; and it splits what addresses spent between exposed ones and hidden ones, which the
spend exposes.
Each member also tracks the supply its addresses hold and the outputs and inputs they move,
its shares' and average balance's denominators. Computation reads the indexer, mappings,
input values and prices; the root's lazy shares also read UTXO Set's supply and Age's capital.
`ComputePlugin::compute_state()` resumes or rolls back the plugin's database and state.

Within a block, an address's receipts land before its spends, whatever their transactions'
order, and its spends follow input order: end-of-block balances, supplies and realized caps do
not depend on it, while a spend counts in the band of its address's balance just before it
(after all the block's receipts and its spends at earlier inputs), and an address that spends
everything and receives again in one block is never empty. Strict transaction order would make
a transaction that spends all of an address's outputs and sends change back to it an emptying
and a reactivation. Exposure on arrival is read in transaction order: what a hashed address's
first spending transaction and later ones in its block pay it arrives exposed, the change back
from that spend included. Reuse, respending and emptying are states at the block's
end, which transaction order would change only by that false emptying; the exposed flows split
each coin between inflow (paid to a shown key) and revealed (shown by a spend), and block order
would count a first spend's change, paid to the key that spend just showed, as revealed.

The genesis output, which Bitcoin Core never adds to the UTXO set, is in no supply or count here;
only the address API (`Query::addr`) adds it back to its address, as explorers do.

Where the exposed coins go is read in transaction order too, over each batch of blocks once its
receipts and spends are applied. A spend leaves an exposed address when the address was exposed
before the spending transaction, and it lands on a hidden one when the paid address is hashed and
had not spent, in that transaction included: a chain of payments within a block counts at its
first step alone.

This plugin stores its records and scalar checkpoints in `addresses`.
