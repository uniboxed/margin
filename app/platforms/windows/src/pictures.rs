//! A picture the person chose for a space's background, made by WIC as Margin keeps it (margin-core's
//! data::backgrounds; the Mac's BackgroundStore.swift `prepare`, ImageIO): decoded (JPEG, PNG, HEIC, WebP, TIFF),
//! turned upright by its orientation, at most its long side for each try (never made larger), and encoded again
//! (JPEG; PNG when it has transparency) with none of its metadata, each try of the core's `ATTEMPTS` in turn until it
//! fits `MAX_BYTES`. The store checks the result again by its bytes. Called on a thread of its own (COM in its own
//! apartment). Windows only. The log is the caller's: sizes, never names, paths or content.

use margin_core::data::backgrounds::{ATTEMPTS, MAX_BYTES, MAX_INPUT_BYTES, fitted, upright};
use std::mem::ManuallyDrop;
use windows::Win32::Graphics::Imaging::{
    CLSID_WICImagingFactory, GUID_ContainerFormatHeif, GUID_ContainerFormatJpeg, GUID_ContainerFormatPng,
    GUID_ContainerFormatTiff, GUID_ContainerFormatWebp, GUID_WICPixelFormat24bppBGR, GUID_WICPixelFormat32bppBGR,
    GUID_WICPixelFormat32bppBGRA, IWICBitmapFrameDecode, IWICBitmapSource, IWICImagingFactory, IWICPixelFormatInfo2,
    WICBitmapDitherTypeNone, WICBitmapEncoderNoCache, WICBitmapInterpolationModeHighQualityCubic,
    WICBitmapPaletteTypeCustom, WICBitmapTransformFlipHorizontal, WICBitmapTransformOptions,
    WICDecodeMetadataCacheOnDemand,
};
use windows::Win32::System::Com::StructuredStorage::{CreateStreamOnHGlobal, IPropertyBag2, PROPBAG2, PROPVARIANT};
use windows::Win32::System::Com::{
    CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoUninitialize, STATFLAG_NONAME,
    STATSTG, STREAM_SEEK_SET,
};
use windows::Win32::System::Variant::{VARIANT, VARIANT_0, VARIANT_0_0, VARIANT_0_0_0, VT_R4};
use windows::core::{GUID, HSTRING, Interface, PWSTR};

/// Words for the page when a picture can't be kept (the Mac's).
pub const UNREADABLE: &str = "Margin couldn\u{2019}t read that picture.";
pub const TOO_BIG: &str = "That picture is too large (over 40 MB).";

/// The picture as Margin keeps it (JPEG or PNG bytes), or words for the page.
pub fn made(input: &[u8]) -> Result<Vec<u8>, &'static str> {
    if input.len() > MAX_INPUT_BYTES {
        return Err(TOO_BIG);
    }
    // SAFETY: this thread's own apartment for WIC's objects, undone below once every one of them is gone.
    let inited = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok();
    let out = make(input);
    if inited {
        // SAFETY: pairs the CoInitializeEx above, on the same thread, after `make` let go of every COM object.
        unsafe { CoUninitialize() };
    }
    out
}

fn make(input: &[u8]) -> Result<Vec<u8>, &'static str> {
    // SAFETY (the block): WIC's objects made and used on this thread; `input` outlives the stream reading it (the
    // decoder and its frame are dropped before this returns).
    unsafe {
        let wic: IWICImagingFactory =
            CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER).map_err(|_| UNREADABLE)?;
        let stream = wic.CreateStream().map_err(|_| UNREADABLE)?;
        stream.InitializeFromMemory(input).map_err(|_| UNREADABLE)?;
        let decoder = wic
            .CreateDecoderFromStream(&stream, std::ptr::null(), WICDecodeMetadataCacheOnDemand)
            .map_err(|_| UNREADABLE)?;
        let container = decoder.GetContainerFormat().map_err(|_| UNREADABLE)?;
        let readable = [
            GUID_ContainerFormatJpeg,
            GUID_ContainerFormatPng,
            GUID_ContainerFormatHeif,
            GUID_ContainerFormatWebp,
            GUID_ContainerFormatTiff,
        ];
        if !readable.contains(&container) {
            return Err(UNREADABLE);
        }
        let frame = decoder.GetFrame(0).map_err(|_| UNREADABLE)?;
        let (mut w, mut h) = (0u32, 0u32);
        frame.GetSize(&mut w, &mut h).map_err(|_| UNREADABLE)?;
        if w == 0 || h == 0 {
            return Err(UNREADABLE);
        }
        let alpha = container != GUID_ContainerFormatJpeg && has_alpha(&wic, &frame);
        let (quarters, flip) = upright(orientation(&frame));
        let source: IWICBitmapSource = frame.cast().map_err(|_| UNREADABLE)?;
        for (side, quality) in ATTEMPTS {
            let Some(bytes) = encoded(&wic, &source, (w, h), side, quality, alpha, quarters, flip) else {
                return Err(UNREADABLE);
            };
            if bytes.len() <= MAX_BYTES {
                return Ok(bytes);
            }
        }
        Err(TOO_BIG)
    }
}

/// A window's pixels (top-down 32-bit BGR, the fourth byte unused: GDI's) as a JPEG at most `side` on its long side, at
/// `quality` (0 to 1): a card's picture (window_picture.rs). None: WIC couldn't. COM as `made`'s, on the caller's
/// thread.
pub fn jpeg_of(pixels: &[u8], (w, h): (u32, u32), side: u32, quality: f64) -> Option<Vec<u8>> {
    if w == 0 || h == 0 || pixels.len() != (w as usize) * (h as usize) * 4 {
        return None;
    }
    // SAFETY: this thread's own apartment for WIC's objects, undone below once every one of them is gone.
    let inited = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok();
    // SAFETY (the block): WIC's objects on this thread; the bitmap copies `pixels` (WICBitmapCacheOnLoad).
    let out = unsafe {
        (|| {
            let wic: IWICImagingFactory =
                CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER).ok()?;
            let bitmap = wic.CreateBitmapFromMemory(w, h, &GUID_WICPixelFormat32bppBGR, w * 4, pixels).ok()?;
            let source: IWICBitmapSource = bitmap.cast().ok()?;
            encoded(&wic, &source, (w, h), side, quality, false, 0, false)
        })()
    };
    if inited {
        // SAFETY: pairs the CoInitializeEx above, on the same thread, after every COM object is gone.
        unsafe { CoUninitialize() };
    }
    out
}

/// Whether the frame's pixels can be transparent (its pixel format's word).
unsafe fn has_alpha(wic: &IWICImagingFactory, frame: &IWICBitmapFrameDecode) -> bool {
    // SAFETY: plain reads of WIC's own objects on this thread.
    unsafe {
        let Ok(format) = frame.GetPixelFormat() else { return false };
        let Ok(info) = wic.CreateComponentInfo(&format) else { return false };
        info.cast::<IWICPixelFormatInfo2>().and_then(|i| i.SupportsTransparency()).is_ok_and(|b| b.as_bool())
    }
}

/// The frame's EXIF orientation (1 when none is said): JPEG's, TIFF's, HEIF's.
unsafe fn orientation(frame: &IWICBitmapFrameDecode) -> u16 {
    // SAFETY: plain reads of the frame's metadata on this thread; each PROPVARIANT cleared by its own drop.
    unsafe {
        let Ok(reader) = frame.GetMetadataQueryReader() else { return 1 };
        for name in ["/app1/ifd/{ushort=274}", "/ifd/{ushort=274}", "/heifProps/{ushort=274}"] {
            let mut v = PROPVARIANT::default();
            if reader.GetMetadataByName(&HSTRING::from(name), &mut v).is_ok()
                && let Ok(o) = u16::try_from(&v)
            {
                return o;
            }
        }
        1
    }
}

/// One try: the picture at most `side` on its long side, upright, encoded (PNG with `alpha`, else JPEG at `quality`).
#[allow(clippy::too_many_arguments)]
unsafe fn encoded(
    wic: &IWICImagingFactory,
    source: &IWICBitmapSource,
    (w, h): (u32, u32),
    side: u32,
    quality: f64,
    alpha: bool,
    quarters: u8,
    flip: bool,
) -> Option<Vec<u8>> {
    // SAFETY (the block): WIC's objects on this thread, each source alive while the next reads it.
    unsafe {
        let mut source = source.clone();
        let (sw, sh) = fitted(w, h, side);
        if (sw, sh) != (w, h) {
            let scaler = wic.CreateBitmapScaler().ok()?;
            scaler.Initialize(&source, sw, sh, WICBitmapInterpolationModeHighQualityCubic).ok()?;
            source = scaler.cast().ok()?;
        }
        if quarters != 0 || flip {
            let rotator = wic.CreateBitmapFlipRotator().ok()?;
            let mut options = WICBitmapTransformOptions(i32::from(quarters));
            if flip {
                options = WICBitmapTransformOptions(options.0 | WICBitmapTransformFlipHorizontal.0);
            }
            rotator.Initialize(&source, options).ok()?;
            source = rotator.cast().ok()?;
        }
        let pixels: GUID = if alpha { GUID_WICPixelFormat32bppBGRA } else { GUID_WICPixelFormat24bppBGR };
        let converter = wic.CreateFormatConverter().ok()?;
        converter.Initialize(&source, &pixels, WICBitmapDitherTypeNone, None, 0.0, WICBitmapPaletteTypeCustom).ok()?;
        let (mut ow, mut oh) = (0u32, 0u32);
        converter.GetSize(&mut ow, &mut oh).ok()?;
        let out = CreateStreamOnHGlobal(Default::default(), true).ok()?;
        let container = if alpha { GUID_ContainerFormatPng } else { GUID_ContainerFormatJpeg };
        let encoder = wic.CreateEncoder(&container, std::ptr::null()).ok()?;
        encoder.Initialize(&out, WICBitmapEncoderNoCache).ok()?;
        let (mut target, mut props) = (None, None::<IPropertyBag2>);
        encoder.CreateNewFrame(&mut target, &mut props).ok()?;
        let target = target?;
        if !alpha && let Some(props) = &props {
            set_quality(props, quality as f32);
        }
        target.Initialize(props.as_ref()).ok()?;
        target.SetSize(ow, oh).ok()?;
        let mut format = pixels;
        target.SetPixelFormat(&mut format).ok()?;
        target.WriteSource(&converter, std::ptr::null()).ok()?;
        target.Commit().ok()?;
        encoder.Commit().ok()?;
        // The stream's bytes, read from its start.
        let mut stat = STATSTG::default();
        out.Stat(&mut stat, STATFLAG_NONAME).ok()?;
        let len = usize::try_from(stat.cbSize).ok()?;
        if len > MAX_BYTES * 2 {
            return Some(vec![0; MAX_BYTES + 1]);
        }
        out.Seek(0, STREAM_SEEK_SET, None).ok()?;
        let mut bytes = vec![0u8; len];
        let mut read = 0u32;
        out.Read(bytes.as_mut_ptr().cast(), u32::try_from(len).ok()?, Some(&mut read)).ok().ok()?;
        bytes.truncate(read as usize);
        Some(bytes)
    }
}

/// The JPEG encoder's `ImageQuality` (0 to 1).
unsafe fn set_quality(props: &IPropertyBag2, quality: f32) {
    let mut name: Vec<u16> = "ImageQuality".encode_utf16().chain(std::iter::once(0)).collect();
    let bag = PROPBAG2 { pstrName: PWSTR(name.as_mut_ptr()), ..Default::default() };
    let value = VARIANT {
        Anonymous: VARIANT_0 {
            Anonymous: ManuallyDrop::new(VARIANT_0_0 {
                vt: VT_R4,
                Anonymous: VARIANT_0_0_0 { fltVal: quality },
                ..Default::default()
            }),
        },
    };
    // SAFETY: a property bag of the encoder's, on this thread; `name` and `value` alive for the call (a VT_R4 owns
    // nothing to free).
    let _ = unsafe { props.Write(1, &bag, &value) };
}

#[cfg(test)]
mod tests {
    use margin_core::data::backgrounds::{Kind, MAX_SIDE, kind_of, size_of};

    use super::*;

    /// A picture made by WIC itself: `w` × `h`, PNG with transparency or JPEG.
    fn picture(w: u32, h: u32, png: bool) -> Vec<u8> {
        let container = if png { GUID_ContainerFormatPng } else { GUID_ContainerFormatJpeg };
        encode(w, h, container, png, None).expect("an encoder")
    }

    /// A picture made by WIC's own encoder for `container` (None: Windows has none for it): `w` × `h`, with
    /// transparency or not, its EXIF orientation written at `orientation`'s metadata name when given.
    fn encode(w: u32, h: u32, container: GUID, alpha: bool, orientation: Option<(&str, u16)>) -> Option<Vec<u8>> {
        use windows::Win32::System::Com::StructuredStorage::{PROPVARIANT_0, PROPVARIANT_0_0, PROPVARIANT_0_0_0};
        use windows::Win32::System::Variant::VT_UI2;
        // SAFETY (the block): as `make`'s, on the test's thread in its own apartment.
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let wic: IWICImagingFactory =
                CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER).unwrap();
            let (format, bpp) =
                if alpha { (GUID_WICPixelFormat32bppBGRA, 4) } else { (GUID_WICPixelFormat24bppBGR, 3) };
            let stride = w * bpp;
            let mut pixels = vec![0u8; (stride * h) as usize];
            for (i, p) in pixels.iter_mut().enumerate() {
                *p = (i % 251) as u8;
            }
            let bitmap = wic.CreateBitmapFromMemory(w, h, &format, stride, &pixels).unwrap();
            let out = CreateStreamOnHGlobal(Default::default(), true).unwrap();
            let encoder = wic.CreateEncoder(&container, std::ptr::null()).ok()?;
            encoder.Initialize(&out, WICBitmapEncoderNoCache).ok()?;
            let (mut target, mut props) = (None, None::<IPropertyBag2>);
            encoder.CreateNewFrame(&mut target, &mut props).ok()?;
            let target = target?;
            target.Initialize(props.as_ref()).ok()?;
            target.SetSize(w, h).ok()?;
            let mut f = format;
            target.SetPixelFormat(&mut f).ok()?;
            if let Some((name, value)) = orientation {
                let writer = target.GetMetadataQueryWriter().ok()?;
                let v = PROPVARIANT {
                    Anonymous: PROPVARIANT_0 {
                        Anonymous: ManuallyDrop::new(PROPVARIANT_0_0 {
                            vt: VT_UI2,
                            Anonymous: PROPVARIANT_0_0_0 { uiVal: value },
                            ..Default::default()
                        }),
                    },
                };
                writer.SetMetadataByName(&HSTRING::from(name), &v).ok()?;
            }
            target.WriteSource(&bitmap, std::ptr::null()).ok()?;
            target.Commit().ok()?;
            encoder.Commit().ok()?;
            let mut stat = STATSTG::default();
            out.Stat(&mut stat, STATFLAG_NONAME).unwrap();
            out.Seek(0, STREAM_SEEK_SET, None).unwrap();
            let mut bytes = vec![0u8; stat.cbSize as usize];
            let mut read = 0u32;
            out.Read(bytes.as_mut_ptr().cast(), bytes.len() as u32, Some(&mut read)).ok().unwrap();
            Some(bytes)
        }
    }

    #[test]
    fn a_photo_taken_turned_is_kept_upright_by_its_exif_orientation() {
        // (Orientation 6: the camera held turned, the pixels 120 × 80, the picture as it stands 80 × 120.)
        let jpeg =
            encode(120, 80, GUID_ContainerFormatJpeg, false, Some(("/app1/ifd/{ushort=274}", 6))).expect("WIC's JPEG");
        let kept = made(&jpeg).expect("made");
        assert_eq!(size_of(Kind::Jpeg, &kept), Some((80, 120)), "upright");
        let plain = made(&encode(120, 80, GUID_ContainerFormatJpeg, false, None).expect("WIC's JPEG")).expect("made");
        assert_eq!(size_of(Kind::Jpeg, &plain), Some((120, 80)), "none said: as it is");
    }

    #[test]
    fn a_heic_read_where_windows_has_its_codec() {
        // (Windows' HEIF extension, and HEVC's for its encoder: present on the PC, not on every runner.)
        let Some(heic) = encode(96, 64, GUID_ContainerFormatHeif, false, None) else {
            return eprintln!("no HEIF encoder here: not checked");
        };
        let kept = made(&heic).expect("made");
        assert_eq!(
            kind_of(&kept),
            Some(Kind::Jpeg),
            "an opaque HEIC: JPEG, as the Mac keeps one (its file's own word)"
        );
        assert_eq!(size_of(Kind::Jpeg, &kept), Some((96, 64)));
    }

    #[test]
    #[ignore]
    fn a_large_photos_time() {
        // (48 megapixels, a phone's: `cargo test -p margin-windows large_photos_time -- --ignored --nocapture`.)
        let jpeg = encode(8000, 6000, GUID_ContainerFormatJpeg, false, None).expect("WIC's JPEG");
        let t = std::time::Instant::now();
        let kept = made(&jpeg).expect("made");
        eprintln!(
            "a 8000 × 6000 JPEG ({} bytes) made in {:?}: {:?}, {} bytes",
            jpeg.len(),
            t.elapsed(),
            size_of(Kind::Jpeg, &kept),
            kept.len()
        );
    }

    #[test]
    fn a_transparent_picture_kept_as_png_an_opaque_one_as_jpeg_their_sizes_kept() {
        let png = made(&picture(64, 48, true)).expect("made");
        assert_eq!(kind_of(&png), Some(Kind::Png));
        assert_eq!(size_of(Kind::Png, &png), Some((64, 48)));
        let jpeg = made(&picture(80, 60, false)).expect("made");
        assert_eq!(kind_of(&jpeg), Some(Kind::Jpeg));
        assert_eq!(size_of(Kind::Jpeg, &jpeg), Some((80, 60)));
    }

    #[test]
    fn a_long_side_past_the_cap_brought_within_it() {
        let wide = made(&picture(MAX_SIDE + 960, 120, false)).expect("made");
        assert_eq!(size_of(Kind::Jpeg, &wide), Some((MAX_SIDE, 96)));
    }

    #[test]
    fn what_isnt_a_picture_refused_in_words() {
        assert_eq!(made(b"<html>not a picture</html>"), Err(UNREADABLE));
        assert_eq!(made(&[]), Err(UNREADABLE));
        assert_eq!(made(&vec![0u8; MAX_INPUT_BYTES + 1]), Err(TOO_BIG));
        assert!(TOO_BIG.contains(&format!("over {} MB", MAX_INPUT_BYTES / 1_048_576)), "the core's cap in its words");
    }
}
