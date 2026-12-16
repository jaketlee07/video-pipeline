// Where each line of text sits in a picture, read by the Mac's own text recognition
// (Vision: free, and nothing leaves the computer). Used by src/subjects.mjs to lift a
// line out of a document for a Short.
//
//   swift scripts/find-text.swift <picture> "<words>" ["<more words>" ...]
//
// Prints JSON: for each phrase, { text, box } with the box as [left, top, right,
// bottom] shares of the picture, or box null when it isn't found on one line.
import AppKit
import Foundation
import Vision

let args = Array(CommandLine.arguments.dropFirst())
guard args.count >= 2, let image = NSImage(contentsOfFile: args[0]), let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
  FileHandle.standardError.write("Usage: swift scripts/find-text.swift <picture> \"<words>\"\n".data(using: .utf8)!)
  exit(1)
}
let width = cg.width, height = cg.height
func plain(_ s: String) -> String {
  s.lowercased().replacingOccurrences(of: "’", with: "'").replacingOccurrences(of: "‘", with: "'").replacingOccurrences(of: "“", with: "\"").replacingOccurrences(of: "”", with: "\"")
}
var found = [String: [Double]]()
// A long page is read in overlapping stretches: whole, its text is too small to read.
let stretch = min(height, max(1200, width))
var top = 0
while true {
  let h = min(stretch, height - top)
  if let part = cg.cropping(to: CGRect(x: 0, y: top, width: width, height: h)) {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    try? VNImageRequestHandler(cgImage: part).perform([request])
    for line in request.results ?? [] {
      guard let best = line.topCandidates(1).first else { continue }
      for phrase in args.dropFirst() where found[phrase] == nil {
        let text = plain(best.string)
        guard let range = text.range(of: plain(phrase)) else { continue }
        let from = text.distance(from: text.startIndex, to: range.lowerBound)
        let length = text.distance(from: range.lowerBound, to: range.upperBound)
        let a = best.string.index(best.string.startIndex, offsetBy: from)
        let b = best.string.index(a, offsetBy: length)
        guard let box = (try? best.boundingBox(for: a..<b))?.boundingBox else { continue }
        let y0 = Double(top) + (1 - Double(box.maxY)) * Double(h), y1 = Double(top) + (1 - Double(box.minY)) * Double(h)
        found[phrase] = [Double(box.minX), y0 / Double(height), Double(box.maxX), y1 / Double(height)]
      }
    }
  }
  if top + h >= height { break }
  top += stretch * 3 / 4
}
let out = args.dropFirst().map { ["text": $0, "box": found[$0].map { $0 as Any } ?? NSNull()] as [String: Any] }
print(String(data: try! JSONSerialization.data(withJSONObject: out), encoding: .utf8)!)
