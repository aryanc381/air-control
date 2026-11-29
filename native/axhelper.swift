// Accessibility helper: given a point (and a margin), reports the nearest clickable UI element.
// stdin : "<id> <x> <y> <margin>\n"   (screen points, top-left origin)
// stdout: {"id":N,"role":"AXButton","x":..,"y":..,"w":..,"h":..}  or  {"id":N,"none":true}
import ApplicationServices
import Foundation

setbuf(stdout, nil)

let system = AXUIElementCreateSystemWide()
AXUIElementSetMessagingTimeout(system, 0.05)

let clickable: Set<String> = [
  "AXButton", "AXLink", "AXCheckBox", "AXRadioButton", "AXPopUpButton", "AXMenuButton",
  "AXMenuItem", "AXMenuBarItem", "AXDisclosureTriangle", "AXComboBox", "AXTab",
]

func attribute(_ el: AXUIElement, _ name: String) -> CFTypeRef? {
  var value: CFTypeRef?
  return AXUIElementCopyAttributeValue(el, name as CFString, &value) == .success ? value : nil
}

func frame(of el: AXUIElement) -> CGRect? {
  guard let p = attribute(el, kAXPositionAttribute), let s = attribute(el, kAXSizeAttribute) else {
    return nil
  }
  var point = CGPoint.zero
  var size = CGSize.zero
  guard AXValueGetValue(p as! AXValue, .cgPoint, &point),
    AXValueGetValue(s as! AXValue, .cgSize, &size)
  else { return nil }
  return CGRect(origin: point, size: size)
}

/// Clickable element at the point (climbing up from e.g. a label inside a button).
func clickableElement(at pt: CGPoint) -> (String, CGRect)? {
  var ref: AXUIElement?
  guard AXUIElementCopyElementAtPosition(system, Float(pt.x), Float(pt.y), &ref) == .success,
    var el = ref
  else { return nil }
  for _ in 0..<5 {
    if let role = attribute(el, kAXRoleAttribute) as? String, clickable.contains(role),
      let f = frame(of: el), f.width > 0, f.height > 0, f.width <= 400, f.height <= 150
    {
      return (role, f)
    }
    guard let parent = attribute(el, kAXParentAttribute) else { return nil }
    el = parent as! AXUIElement
  }
  return nil
}

func reply(_ id: Int, _ hit: (String, CGRect)?) {
  if let (role, f) = hit {
    print(
      "{\"id\":\(id),\"role\":\"\(role)\",\"x\":\(f.origin.x),\"y\":\(f.origin.y),\"w\":\(f.width),\"h\":\(f.height)}"
    )
  } else {
    print("{\"id\":\(id),\"none\":true}")
  }
}

if !AXIsProcessTrusted() {
  FileHandle.standardError.write("axhelper: accessibility permission missing\n".data(using: .utf8)!)
}

while let line = readLine() {
  let p = line.split(separator: " ").compactMap { Double($0) }
  guard p.count == 4 else { continue }
  let id = Int(p[0])
  let c = CGPoint(x: p[1], y: p[2])
  let m = p[3]
  // Centre first, then up/down/left/right at the margin distance.
  let probes = [c, CGPoint(x: c.x - m, y: c.y), CGPoint(x: c.x + m, y: c.y),
                CGPoint(x: c.x, y: c.y - m), CGPoint(x: c.x, y: c.y + m)]
  var hit: (String, CGRect)?
  for probe in probes {
    if let h = clickableElement(at: probe) { hit = h; break }
  }
  reply(id, hit)
}
