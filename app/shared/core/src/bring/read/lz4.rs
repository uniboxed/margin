//! Mozilla's packed files (`.jsonlz4`): the eight bytes `mozLz40\0`, the size unpacked (four bytes, the smallest first),
//! then one raw LZ4 block. Only reading, and only this shape.

use crate::bring::{UNPACKED_MAX, Why};

const MARK: &[u8; 8] = b"mozLz40\0";

/// The file unpacked. The size it says is checked before anything is made room for, and held to.
pub(super) fn unpack(file: &[u8]) -> Result<Vec<u8>, Why> {
    let packed = file.strip_prefix(MARK).ok_or(Why::Unknown)?;
    let (size, block) = packed.split_first_chunk::<4>().ok_or(Why::Broken)?;
    let size = usize::try_from(u32::from_le_bytes(*size)).map_err(|_| Why::Broken)?;
    // (A block's byte stands for 255 at most: a size past that is made up.)
    if size > UNPACKED_MAX || size > block.len().saturating_mul(255) {
        return Err(Why::Broken);
    }
    block_of(block, size).ok_or(Why::Broken)
}

/// One LZ4 block: pieces of a run of bytes as they are, then a copy of some that came before. None: not one, or not of
/// that size.
fn block_of(block: &[u8], size: usize) -> Option<Vec<u8>> {
    let mut out: Vec<u8> = Vec::with_capacity(size);
    let mut at = 0;
    // A length's rest: bytes added up until one isn't 255.
    let more = |at: &mut usize, n: usize| -> Option<usize> {
        let mut n = n;
        if n == 15 {
            loop {
                let b = *block.get(*at)?;
                *at += 1;
                n = n.checked_add(usize::from(b))?;
                if b != 255 {
                    break;
                }
            }
        }
        Some(n)
    };
    while at < block.len() {
        let token = usize::from(block[at]);
        at += 1;
        let run = more(&mut at, token >> 4)?;
        let bytes = block.get(at..at.checked_add(run)?)?;
        if out.len() + run > size {
            return None;
        }
        out.extend_from_slice(bytes);
        at += run;
        if at == block.len() {
            break; // (the last piece has no copy)
        }
        let back = usize::from(u16::from_le_bytes([*block.get(at)?, *block.get(at + 1)?]));
        at += 2;
        let copy = more(&mut at, token & 15)? + 4;
        let from = out.len().checked_sub(back).filter(|_| back > 0)?;
        if out.len() + copy > size {
            return None;
        }
        // (It may reach into what it's just writing: a repeat.)
        for i in from..from + copy {
            out.push(out[i]);
        }
    }
    (out.len() == size).then_some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn file(size: u32, block: &[u8]) -> Vec<u8> {
        [&MARK[..], &size.to_le_bytes(), block].concat()
    }

    #[test]
    fn a_block_by_hand() {
        // "abcd", then 4 from 4 back, then "xy": the copy, and the last piece alone.
        assert_eq!(unpack(&file(10, b"\x40abcd\x04\x00\x20xy")).as_deref(), Ok(&b"abcdabcdxy"[..]));
        // A repeat of one byte that reaches into itself, 20 long (15 and one more byte).
        assert_eq!(unpack(&file(22, b"\x1fa\x01\x00\x01\x10b")).as_deref(), Ok(&b"aaaaaaaaaaaaaaaaaaaaab"[..]));
        // A run longer than 15.
        let long: Vec<u8> = (0..40).collect();
        let block = [&[0xf0, 25][..], &long].concat();
        assert_eq!(unpack(&file(40, &block)), Ok(long));
        assert_eq!(unpack(&file(0, b"\x00")).as_deref(), Ok(&b""[..]));
    }

    #[test]
    fn a_broken_one_is_never_more_than_an_answer() {
        assert_eq!(unpack(b"PK\x03\x04"), Err(Why::Unknown));
        assert_eq!(unpack(b""), Err(Why::Unknown));
        assert_eq!(unpack(MARK), Err(Why::Broken));
        let good = file(10, b"\x40abcd\x04\x00\x20xy");
        for cut in 12..good.len() {
            assert_eq!(unpack(&good[..cut]), Err(Why::Broken), "cut at {cut}");
        }
        assert_eq!(unpack(&file(9, b"\x40abcd\x04\x00\x20xy")), Err(Why::Broken), "more than it says");
        assert_eq!(unpack(&file(10, b"\x40abcd\x05\x00\x20xy")), Err(Why::Broken), "from before the start");
        assert_eq!(unpack(&file(10, b"\x40abcd\x00\x00\x20xy")), Err(Why::Broken), "from nowhere");
        assert_eq!(unpack(&file(u32::MAX, b"\x40abcd")), Err(Why::Broken), "4 GB, it says");
        // Any byte wrong: an answer, never a stop.
        for i in 8..good.len() {
            for b in [0, 1, 0x0f, 0xf0, 0xff] {
                let mut bad = good.clone();
                bad[i] = b;
                let _ = unpack(&bad);
            }
        }
    }
}
