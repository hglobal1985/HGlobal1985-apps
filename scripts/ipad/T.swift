import AVFoundation
import XCTest

/**
 用 Mac 操作接著線的 iPad：把要做的事一行一行寫在 STEPS 裡，照順序做。
 每一行一個動作，用空白分開；做法和例子在 docs/new/真機測試.md。
 */
final class T: XCTestCase {
  let t0 = Date()
  var app = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
  /** 這一次絕對不可以按的按鈕（會改到真的資料的）。 */
  var never: [String] = []
  func say(_ x: String) { print("【測】\(String(format: "%.2f", Date().timeIntervalSince(t0))) \(x)") }
  func shot(_ name: String) {
    let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot(), quality: .medium)
    a.name = name
    a.lifetime = .keepAlways
    add(a)
  }
  func at(_ x: Double, _ y: Double) -> XCUICoordinate {
    app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y))
  }
  /** 找看得到的字：先找一模一樣的，再找開頭一樣的。 */
  func find(_ label: String) -> XCUIElement? {
    for f in ["label == %@", "label BEGINSWITH %@", "label CONTAINS %@"] {
      let q = app.descendants(matching: .any).matching(NSPredicate(format: f, label))
      let hit = q.allElementsBoundByIndex.first { $0.exists && $0.isHittable }
      if let hit { return hit }
    }
    return nil
  }
  func tree(_ el: XCUIElementSnapshot, _ deep: Int, _ max: Int) {
    let f = el.frame
    if !el.label.isEmpty || el.value != nil {
      print("【樹】\(String(repeating: " ", count: min(deep, 12)))\(el.elementType.rawValue) 「\(el.label.prefix(el.label.hasPrefix("量") ? 4000 : 60))」 值=\(el.value.map { "\($0)".prefix(40) } ?? "") (\(Int(f.minX)),\(Int(f.minY)) \(Int(f.width))×\(Int(f.height)))")
    }
    if deep < max { for c in el.children { tree(c, deep + 1, max) } }
  }
  func testSteps() throws {
    continueAfterFailure = true
    for line in (ProcessInfo.processInfo.environment["STEPS"] ?? "").split(separator: "\n") {
      let p = line.split(separator: " ", maxSplits: 1).map(String.init)
      let rest = p.count > 1 ? p[1] : ""
      let n = rest.split(separator: " ").compactMap { Double($0) }
      switch p[0] {
      case "app": app = XCUIApplication(bundleIdentifier: rest); app.activate()
      case "open": XCUIDevice.shared.system.open(URL(string: rest)!)
      case "wait": Thread.sleep(forTimeInterval: n[0])
      case "shot": shot(rest)
      case "home": XCUIDevice.shared.press(.home)
      case "turn": XCUIDevice.shared.orientation = rest == "橫" ? .landscapeLeft : .portrait
      case "xy": at(n[0], n[1]).tap()
      case "drag":
        // 從哪裡、到哪裡、每秒幾點
        at(n[0], n[1]).press(forDuration: 0.01, thenDragTo: at(n[2], n[3]), withVelocity: XCUIGestureVelocity(CGFloat(n[4])), thenHoldForDuration: 0)
      case "tap":
        if let e = find(rest) {
          if never.contains(e.label) { say("不可以按「\(e.label)」，停止"); return }
          e.tap()
        } else { say("找不到 \(rest)") }
      case "never":
        // never 發布 不切：會改到真的資料的按鈕，寫在最前面；要按到就整個停下來
        never = rest.split(separator: " ").map(String.init)
      case "hear":
        // hear 10 停：十秒裡每半秒看一次 iPad 有沒有聲音在播；後面有寫字，就順便看那顆按鈕還在不在
        let q = rest.split(separator: " ", maxSplits: 1).map(String.init)
        let end = Date().addingTimeInterval(Double(q[0])!)
        while Date() < end {
          let on = AVAudioSession.sharedInstance().isOtherAudioPlaying
          let seen = q.count > 1 ? " \(q[1])\(app.buttons[q[1]].exists ? "在" : "不在")" : ""
          say("聲音\(on ? "有" : "無")\(seen)")
          Thread.sleep(forTimeInterval: 0.5)
        }
      case "slide":
        // slide 名稱 0.5：把滑桿調到幾成
        let q = rest.split(separator: " ").map(String.init)
        let e = app.sliders[q[0]].exists ? app.sliders[q[0]] : app.sliders.firstMatch
        e.adjust(toNormalizedSliderPosition: CGFloat(Double(q.last!)!))
      case "tree":
        if let s = try? app.snapshot() { tree(s, 0, Int(n.first ?? 60)) }
      default: say("看不懂 \(line)")
      }
      if p[0] != "wait" { say("做完 \(line.prefix(80))（畫面在前面：\(app.state == .runningForeground ? "是" : "不是")）") }
      if app.state != .runningForeground && !["home", "open", "wait", "app"].contains(p[0]) { say("畫面已經不是要測的 App，停止"); return }
    }
  }
}
