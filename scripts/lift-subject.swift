// Lifts the subject out of a photo (a person, a product, a sign) with the same
// on-device model as "Lift subject from background" in Photos (Apple's Vision
// framework, macOS 14 or later): free, and nothing leaves the Mac. Writes a PNG
// of just the subject on a clear background, cropped to it.
//
//   lift-subject <in> <out.png> [x y]
//
// With x and y (shares of the photo's width and height from the top left), it
// keeps only the subject under that point, or the one nearest it; without them,
// every subject the model finds. Prints {"subjects": n, "kept": n, "width", "height"}.
import CoreImage
import Foundation
import Vision

func fail(_ message: String, _ code: Int32) -> Never {
  FileHandle.standardError.write("\(message)\n".data(using: .utf8)!)
  exit(code)
}

let args = CommandLine.arguments
if args.count < 3 { fail("usage: lift-subject <in> <out.png> [x y]", 64) }
guard let image = CIImage(contentsOf: URL(fileURLWithPath: args[1]), options: [.applyOrientationProperty: true]) else { fail("can't read \(args[1])", 66) }
let handler = VNImageRequestHandler(ciImage: image)
let request = VNGenerateForegroundInstanceMaskRequest()
do { try handler.perform([request]) } catch { fail("Vision failed: \(error)", 70) }
guard let result = request.results?.first, !result.allInstances.isEmpty else { fail("no subject found", 3) }

var keep = result.allInstances
if args.count >= 5, let fx = Double(args[3]), let fy = Double(args[4]) {
  // The instance mask holds each pixel's subject number (0 is the background).
  let mask = result.instanceMask
  CVPixelBufferLockBaseAddress(mask, .readOnly)
  let w = CVPixelBufferGetWidth(mask), h = CVPixelBufferGetHeight(mask)
  let row = CVPixelBufferGetBytesPerRow(mask)
  let base = CVPixelBufferGetBaseAddress(mask)!.assumingMemoryBound(to: UInt8.self)
  let px = min(w - 1, max(0, Int(fx * Double(w)))), py = min(h - 1, max(0, Int(fy * Double(h))))
  var picked = Int(base[py * row + px])
  if picked == 0 {
    // Nothing under the point: the subject nearest it.
    var best = Double.infinity
    for y in stride(from: 0, to: h, by: 2) {
      for x in stride(from: 0, to: w, by: 2) {
        let v = Int(base[y * row + x])
        if v == 0 { continue }
        let d = hypot(Double(x - px), Double(y - py))
        if d < best { best = d; picked = v }
      }
    }
  }
  CVPixelBufferUnlockBaseAddress(mask, .readOnly)
  if picked > 0 { keep = IndexSet(integer: picked) }
}

let cut: CVPixelBuffer
do { cut = try result.generateMaskedImage(ofInstances: keep, from: handler, croppedToInstancesExtent: true) } catch { fail("couldn't cut it out: \(error)", 70) }
let out = CIImage(cvPixelBuffer: cut)
do {
  try CIContext().writePNGRepresentation(of: out, to: URL(fileURLWithPath: args[2]), format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)
} catch { fail("couldn't write \(args[2]): \(error)", 73) }
print("{\"subjects\": \(result.allInstances.count), \"kept\": \(keep.count), \"width\": \(Int(out.extent.width)), \"height\": \(Int(out.extent.height))}")
