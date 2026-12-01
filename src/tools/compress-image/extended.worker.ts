import { AlphaAction, ColorSpace, ConfigurationFiles, ImageMagick, initializeImageMagick, MagickColors,
  MagickFormat, MagickImageInfo, MagickReadSettings, ResourceLimits } from "@imagemagick/magick-wasm";
import wasmUrl from "@imagemagick/magick-wasm/magick.wasm?url";
import { fitImage } from "./encode";
import { checkDimensions, MAX_PIXELS, MAX_SIDE } from "./limits";

// Only local image coders. Never run external delegates or document interpreters.
const coders = "JPEG,PNG,APNG,GIF,WEBP,BMP,ICO,CUR,ICON,HEIC,HEIF,AVIF,TIFF,TIFF64,PSD,PSB,JXL,JP2,J2K,JPC,PNM,PAM,PBM,PGM,PPM,PFM,TGA,DDS,EXR,HDR,RGBE,PCX,DCX,QOI,FARBFELD,XCF,XPM,XBM,SGI,SUN,RAS,PICT,MAC,WBMP,ORA,DNG,RAW,CR2,CR3,NEF,ARW,RAF,ORF,RW2,CRW,PEF,SRW,3FR,IIQ,ERF,MRW,NRW,SR2,SRF";
const unsupported = "This image encoding could not be read. Export a still JPG or PNG copy from the app that created it.";
const hints: Record<string, MagickFormat> = { tga: MagickFormat.Tga, wbmp: MagickFormat.Wbmp };

self.onmessage = async ({ data }: MessageEvent<{ file: File; limit: number }>) => {
  let advice = "The image decoder could not load. Reconnect and try again, or choose a JPG or PNG.";
  try {
    const config = ConfigurationFiles.default;
    config.policy.data = config.policy.data.replace("</policymap>", `
      <policy domain="delegate" rights="none" pattern="*"/>
      <policy domain="coder" rights="none" pattern="*"/>
      <policy domain="coder" rights="read" pattern="{${coders}}"/>
      <policy domain="coder" rights="read|write" pattern="JPEG"/>
    </policymap>`);
    await initializeImageMagick(new URL(wasmUrl, self.location.href), config);
    ResourceLimits.width = BigInt(MAX_SIDE);
    ResourceLimits.height = BigInt(MAX_SIDE);
    ResourceLimits.area = BigInt(MAX_PIXELS);
    ResourceLimits.memory = 192n * 1024n * 1024n;
    ResourceLimits.disk = 0n;
    ResourceLimits.listLength = 64n;
    const bytes = new Uint8Array(await data.file.arrayBuffer());
    advice = unsupported;
    const extension = data.file.name.split(".").pop()?.toLowerCase() || "";
    const settings = new MagickReadSettings({ frameIndex: 0, frameCount: 1, format: bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0 ? MagickFormat.Ico : hints[extension] });
    const info = MagickImageInfo.create(bytes, settings);
    try { checkDimensions(info.width, info.height); }
    catch (error) { advice = (error as Error).message; throw error; }
    const result = await ImageMagick.read(bytes, settings, async image => {
      image.autoOrient();
      image.colorSpace = ColorSpace.sRGB;
      image.backgroundColor = MagickColors.White;
      image.alpha(AlphaAction.Remove);
      image.strip();
      const sourceWidth = image.width;
      const sourceHeight = image.height;
      const output = await fitImage(sourceWidth, sourceHeight, data.limit, (w, h) => {
        if (image.width !== w || image.height !== h) image.resize(w, h);
        return async quality => {
          image.quality = Math.round(quality * 100);
          return image.write(MagickFormat.Jpeg, bytes => new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }));
        };
      });
      return { ...output, width: image.width, height: image.height, sourceWidth, sourceHeight };
    });
    self.postMessage({ result });
  } catch {
    self.postMessage({ advice });
  }
};
