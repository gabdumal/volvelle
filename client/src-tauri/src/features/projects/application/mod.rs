//! Project use cases and their required persistence port.

pub mod errors;
pub mod ports;
pub mod use_cases;

#[cfg(test)]
pub(crate) mod testing;

#[cfg(test)]
mod tests;
