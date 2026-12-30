// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

/// A source of random bytes. Tests use a fixed one, so results can be repeated.
pub trait Entropy {
    /// Fills `out` with random bytes.
    fn fill(&mut self, out: &mut [u8]);
}

/// The random numbers of the operating system or the browser.
#[derive(Clone, Copy, Debug, Default)]
pub struct SystemEntropy;

impl Entropy for SystemEntropy {
    /// # Panics
    ///
    /// Panics if the system can't give secure random numbers. Going on without them would be worse.
    fn fill(&mut self, out: &mut [u8]) {
        getrandom::fill(out).expect("the system has no secure random numbers");
    }
}

/// Fresh random bytes as an array.
pub(crate) fn random<const N: usize>(rng: &mut dyn Entropy) -> zeroize::Zeroizing<[u8; N]> {
    let mut out = zeroize::Zeroizing::new([0; N]);
    rng.fill(out.as_mut_slice());
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// If these numbers were always the same, everything else would still seem to work.
    #[test]
    fn the_system_gives_different_numbers_every_time() {
        let draws: Vec<_> = (0..100).map(|_| random::<32>(&mut SystemEntropy)).collect();
        for (at, one) in draws.iter().enumerate() {
            assert_ne!(one.as_slice(), &[0; 32]);
            assert!(draws[..at].iter().all(|other| other != one));
        }
        let ones: u32 = draws
            .iter()
            .flat_map(|draw| draw.iter())
            .map(|byte| byte.count_ones())
            .sum();
        // 12,800 of 25,600 bits on average. This is ten standard deviations wide.
        assert!((12_000..13_600).contains(&ones), "{ones}");
    }
}
