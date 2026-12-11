using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;

static class PreviewImage {
 static int Main(string[] args) {
  if (args.Length != 3) return 1;
  int max, quality;
  if (!Int32.TryParse(args[1], out max) || max < 1 || max > 1440 ||
      !Int32.TryParse(args[2], out quality) || quality < 1 || quality > 100) return 1;
  try {
   using (var file = File.OpenRead(args[0]))
   using (var image = Image.FromStream(file, false, true)) {
    if ((long)image.Width * image.Height > 40000000) return 1;
    ApplyOrientation(image);
    double scale = Math.Min(1, (double)max / Math.Max(image.Width, image.Height));
    int width = Math.Max(1, (int)Math.Round(image.Width * scale));
    int height = Math.Max(1, (int)Math.Round(image.Height * scale));
    using (var resized = new Bitmap(width, height, PixelFormat.Format24bppRgb)) {
     using (var graphics = Graphics.FromImage(resized)) {
      graphics.Clear(Color.FromArgb(242, 244, 240));
      graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
      graphics.DrawImage(image, 0, 0, width, height);
     }
     ImageCodecInfo codec = ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid);
     using (var parameters = new EncoderParameters(1))
     using (var output = Console.OpenStandardOutput()) {
      parameters.Param[0] = new EncoderParameter(Encoder.Quality, (long)quality);
      resized.Save(output, codec, parameters);
     }
    }
   }
   return 0;
  } catch { return 1; }
 }

 static void ApplyOrientation(Image image) {
  const int orientation = 0x112;
  if (!image.PropertyIdList.Contains(orientation)) return;
  byte[] value = image.GetPropertyItem(orientation).Value;
  if (value == null || value.Length == 0 || value[0] > 8) return;
  RotateFlipType[] transforms = { RotateFlipType.RotateNoneFlipNone, RotateFlipType.RotateNoneFlipNone,
   RotateFlipType.RotateNoneFlipX, RotateFlipType.Rotate180FlipNone, RotateFlipType.Rotate180FlipX,
   RotateFlipType.Rotate90FlipX, RotateFlipType.Rotate90FlipNone, RotateFlipType.Rotate270FlipX,
   RotateFlipType.Rotate270FlipNone };
  image.RotateFlip(transforms[value[0]]);
 }
}
