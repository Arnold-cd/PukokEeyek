//! Core Rust library for Pukok Eeyek PUA Unicode (U+E000..=U+E050).
//! Compiles to native `rlib` and zero-dependency `wasm32-unknown-unknown` `cdylib`.

pub const PUA_START: u32 = 0xE000;
pub const PUA_END: u32 = 0xE050;

/// Sorted ASCII keys corresponding deterministically to U+E000..=U+E050.
/// Matches `spec/pukok_mapping.json` generated from `PukokEeyek.otf`.
pub const ASCII_KEYS: &[u8; 81] = b"!\"#%()*+,-./0123456789:;=?ABCDEFGHIJKLMNOPQRSTUVWXY[]_abcdefghijklmnopqrstuvwxyz|";

/// Returns true if `ch` is in the Pukok PUA range (U+E000..=U+E050).
pub fn is_pukok_pua(ch: char) -> bool {
    let cp = ch as u32;
    (PUA_START..=PUA_END).contains(&cp)
}

/// Map a single ASCII QWERTY key byte to its Pukok PUA codepoint (or return byte as u32).
#[no_mangle]
pub extern "C" fn pukok_ascii_to_pua(byte: u8) -> u32 {
    if let Ok(idx) = ASCII_KEYS.binary_search(&byte) {
        PUA_START + idx as u32
    } else {
        byte as u32
    }
}

/// Map a Pukok PUA codepoint back to its ASCII QWERTY key byte (or return codepoint).
#[no_mangle]
pub extern "C" fn pukok_pua_to_ascii(cp: u32) -> u32 {
    if (PUA_START..=PUA_END).contains(&cp) {
        ASCII_KEYS[(cp - PUA_START) as usize] as u32
    } else {
        cp
    }
}

pub fn qwerty_to_pua(input: &str) -> String {
    input
        .chars()
        .map(|ch| {
            if ch.is_ascii() {
                let cp = pukok_ascii_to_pua(ch as u8);
                char::from_u32(cp).unwrap_or(ch)
            } else {
                ch
            }
        })
        .collect()
}

pub fn pua_to_qwerty(input: &str) -> String {
    input
        .chars()
        .map(|ch| {
            let cp = pukok_pua_to_ascii(ch as u32);
            char::from_u32(cp).unwrap_or(ch)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_pua_range() {
        assert!(is_pukok_pua('\u{E000}'));
        assert!(is_pukok_pua('\u{E050}'));
        assert!(!is_pukok_pua('a'));
    }

    #[test]
    fn roundtrip_qwerty_pua() {
        let sample = "wJkoKloN izlYL sJlJE";
        let pua = qwerty_to_pua(sample);
        assert_ne!(pua, sample);
        assert_eq!(pua_to_qwerty(&pua), sample);
    }
}
