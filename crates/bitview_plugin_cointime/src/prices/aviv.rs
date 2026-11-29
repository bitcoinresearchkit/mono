use bitview_primitives::PriceRatio;
use brk_types::{CentsSigned, Dollars};
use vecdb::BinaryTransform;

/// AVIV: active capitalization over investor capitalization, which is spot over True Market Mean, from the
/// capitalizations themselves, so True Market Mean's whole cents don't round it. Undefined unless investor
/// capitalization is positive.
pub(super) struct Aviv;

impl BinaryTransform<Dollars, CentsSigned, PriceRatio> for Aviv {
    #[inline(always)]
    fn apply(active_cap: Dollars, investor_cap: CentsSigned) -> PriceRatio {
        let investor_cents = f64::from(investor_cap);
        if investor_cents > 0.0 {
            PriceRatio::from(cents(active_cap) / investor_cents)
        } else {
            PriceRatio::NAN
        }
    }
}

/// AVIV NUPL: active capitalization above investor capitalization, as a share of active
/// capitalization (one minus one over AVIV, from the capitalizations themselves). Undefined while
/// active capitalization is zero.
pub(super) struct AvivNupl;

impl<P: From<f64>> BinaryTransform<Dollars, CentsSigned, P> for AvivNupl {
    #[inline(always)]
    fn apply(active_cap: Dollars, investor_cap: CentsSigned) -> P {
        let active_cents = cents(active_cap);
        P::from((active_cents - f64::from(investor_cap)) / active_cents)
    }
}

/// Active capitalization, in the investor capitalization's cents.
#[inline(always)]
fn cents(active_cap: Dollars) -> f64 {
    f64::from(active_cap) * 100.0
}
