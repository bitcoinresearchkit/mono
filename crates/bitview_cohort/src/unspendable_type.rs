#[cfg(feature = "storage")]
use bitview_traversable::Traversable;

#[derive(Default, Clone, Debug)]
#[cfg_attr(feature = "storage", derive(Traversable))]
pub struct UnspendableType<T> {
    /// Uses outputs of type `op_return`: `OP_RETURN` and then only pushes, Core's nulldata.
    #[cfg_attr(feature = "storage", traversable(lead = "OP_RETURN outputs: data written on the chain, never spendable."))]
    pub op_return: T,
}
