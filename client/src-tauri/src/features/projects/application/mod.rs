//! Application use cases and ports for the Projects feature.

pub mod errors;
pub mod ports;
pub mod use_cases;

#[cfg(test)]
pub(crate) mod testing;

#[cfg(test)]
mod tests;
