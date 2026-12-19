use super::toggle_center_in_place;
use crate::data_types::Latent;

fn first_order_encode_consecutive_in_place<L: Latent>(latents: &mut [L]) {
  if latents.is_empty() {
    return;
  }

  for i in (1..latents.len()).rev() {
    latents[i] = latents[i].wrapping_sub(latents[i - 1]);
  }
}

// Used for a single page, so we return the delta moments.
// All encode in place functions leave junk data (`order`
// latents in this case) at the front of the latents.
// Using the front instead of the back is preferable because it makes the lookback
// encode function simpler and faster.
#[inline(never)]
pub fn encode_in_place_into<L: Latent>(
  order: usize,
  mut latents: &mut [L],
  mut page_moments: Option<&mut Vec<L>>,
) {
  // TODO this function could be made faster by doing all steps on mini batches
  // of ~512 at a time
  if let Some(moments) = page_moments.as_mut() {
    moments.reserve(order);
  }
  for _ in 0..order {
    if let Some(moments) = page_moments.as_mut() {
      moments.push(latents.first().copied().unwrap_or(L::ZERO));
    }

    first_order_encode_consecutive_in_place(latents);
    let truncated_start = latents.len().min(1);
    latents = &mut latents[truncated_start..];
  }
  toggle_center_in_place(latents);
}

pub fn encode_in_place<L: Latent>(order: usize, latents: &mut [L]) -> Vec<L> {
  let mut page_moments = Vec::new();
  encode_in_place_into(order, latents, Some(&mut page_moments));
  page_moments
}

fn first_order_decode_consecutive_in_place<L: Latent>(moment: &mut L, latents: &mut [L]) {
  for delta in latents.iter_mut() {
    let tmp = *delta;
    *delta = *moment;
    *moment = moment.wrapping_add(tmp);
  }
}

// used for a single batch, so we mutate the delta moments
#[inline(never)]
pub fn decode_in_place<L: Latent>(delta_moments: &mut [L], latents: &mut [L]) {
  toggle_center_in_place(latents);
  for moment in delta_moments.iter_mut().rev() {
    first_order_decode_consecutive_in_place(moment, latents);
  }
}
